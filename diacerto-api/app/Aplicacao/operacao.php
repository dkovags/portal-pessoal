<?php
// Casos de uso do painel da operação: atendimentos, ocorrências, reembolsos e indicadores.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{
    acolherOcorrencia, acompanharOcorrencia, calcularIndicadores, chaveDia, contestarConclusao, coberturaPorRegiao, decidirRepasse,
    encontra, filtra, mapeia, ms, novaOcorrencia, ordenar, parametrosPadrao, pausadoEm, pendenciaDoAcompanhamento, prazoDeContestacaoAberto,
    resolverOcorrencia, restricaoVigente
};

function criarCasosDeOperacao(array $dep): array
{
    $parametros = $dep['parametros'] ?? parametrosPadrao();
    $agora = fn () => $dep['relogio']->agora();
    $horasAcolher = fn () => ($parametros['ocorrencias'] ?? parametrosPadrao()['ocorrencias'])['acolhimentoGraveHoras'];

    $nomes = function (array $lista) use ($dep) {
        $cache = [];
        $nome = function ($repo, $id) use (&$cache, $dep) {
            $k = "{$repo}:{$id}";
            if (!array_key_exists($k, $cache)) $cache[$k] = ($dep[$repo]->obter($id))['nome'] ?? '?';
            return $cache[$k];
        };
        return mapeia($lista, fn ($a) => [...$a, 'clienteNome' => $nome('clientes', $a['clienteId']), 'diaristaNome' => $nome('diaristas', $a['diaristaId'])]);
    };

    $acharOcorrencia = function ($id) use ($dep) {
        $o = encontra($dep['ocorrencias']->listar(), fn ($x) => $x['id'] === $id);
        if (!$o) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Ocorrência não encontrada.');
        return $o;
    };

    return [
        'listarAtendimentosOperacao' => function (array $f = []) use ($dep, $nomes) {
            $status = $f['status'] ?? null;
            $todos = comRepassesEmDia($dep, $dep['atendimentos']->listarTodos());
            $ocorrencias = $dep['ocorrencias']->listar();
            $filtrados = ordenar(filtra($todos, fn ($a) => !$status || $status === 'todos' || $a['status'] === $status), fn ($x, $y) => ms($y['inicio']) - ms($x['inicio']));
            return mapeia($nomes($filtrados), fn ($a) => [...$a, 'ocorrencias' => count(filtra($ocorrencias, fn ($o) => $o['atendimentoId'] === $a['id']))]);
        },

        'obterAtendimentoOperacao' => function ($id) use ($dep, $nomes) {
            $encontrado = $dep['atendimentos']->obter($id);
            if (!$encontrado) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
            [$a] = comRepassesEmDia($dep, [$encontrado]);
            [$comNomes] = $nomes([$a]);
            $ocorrencias = ordenar(filtra($dep['ocorrencias']->listar(), fn ($o) => $o['atendimentoId'] === $id), fn ($x, $y) => ms($y['abertaEm']) - ms($x['abertaEm']));
            // a operação vê o local para atender ocorrências (RF01)
            return [...$comNomes, 'ocorrencias' => $ocorrencias, 'local' => !empty($dep['locais']) ? $dep['locais']->obter($id) : null];
        },

        'registrarOcorrencia' => function (array $d) use ($dep, $agora, $horasAcolher) {
            $a = $dep['atendimentos']->obter($d['atendimentoId'] ?? null);
            if (!$a) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
            $agoraJa = $agora();
            // relato do cliente dentro do prazo de confirmar a conclusão vale como contestação (RF03)
            $contesta = ($d['abertoPor'] ?? null) === 'cliente' && prazoDeContestacaoAberto($a, $agoraJa);
            $o = novaOcorrencia([...$d, 'id' => $dep['ids']->novo(), 'abertaEm' => $agoraJa, 'contestacao' => $contesta]);
            $dep['ocorrencias']->salvar($o);
            if ($contesta) {
                $dep['atendimentos']->salvar(contestarConclusao($a, $agoraJa));
                $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'O cliente relatou um problema no atendimento. O repasse fica em análise até a operação ouvir vocês.']);
            }
            if ($o['gravidade'] === 'grave') {
                $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email',
                    'texto' => "Ocorrência grave aberta no atendimento {$a['id']}. Acolha agora: responsável, medidas iniciais e próxima ação em até {$horasAcolher()}h."]);
            }
            return $o;
        },

        'listarOcorrencias' => function (array $f = []) use ($dep, $agora, $nomes, $horasAcolher) {
            $status = $f['status'] ?? null;
            $lista = filtra($dep['ocorrencias']->listar(), fn ($o) => !$status || $status === 'todas' || $o['status'] === $status);
            $agoraJa = $agora();
            $peso = ['grave' => 0, 'moderada' => 1, 'leve' => 2];
            $ordenada = ordenar($lista, fn ($x, $y) => ($x['status'] === $y['status'] ? 0 : ($x['status'] === 'aberta' ? -1 : 1))
                ?: ($peso[$x['gravidade']] - $peso[$y['gravidade']]) ?: (ms($x['abertaEm']) - ms($y['abertaEm'])));
            $saida = [];
            foreach ($ordenada as $o) {
                $a = $dep['atendimentos']->obter($o['atendimentoId']);
                $comNomes = $a ? $nomes([$a])[0] : null;
                $saida[] = [...$o, 'horasAberta' => (int) floor((ms($agoraJa) - ms($o['abertaEm'])) / 36e5), 'atendimento' => $comNomes,
                    'pendencia' => pendenciaDoAcompanhamento($o, $agoraJa, $horasAcolher())];
            }
            return $saida;
        },

        /** Resposta inicial a uma ocorrência: responsável, medidas iniciais e próxima ação com prazo. */
        'acolherOcorrencia' => function (array $p) use ($dep, $agora, $acharOcorrencia) {
            $o = $acharOcorrencia($p['ocorrenciaId'] ?? null);
            $acolhida = acolherOcorrencia($o, ['responsavel' => $p['responsavel'] ?? null, 'medidas' => $p['medidas'] ?? null, 'proximaAcao' => $p['proximaAcao'] ?? null,
                'prazo' => $p['prazo'] ?? null, 'por' => $p['por'] ?? null, 'agora' => $agora()]);
            $dep['ocorrencias']->salvar($acolhida);
            return $acolhida;
        },

        'acompanharOcorrencia' => function (array $p) use ($dep, $agora, $acharOcorrencia) {
            $o = $acharOcorrencia($p['ocorrenciaId'] ?? null);
            $atualizada = acompanharOcorrencia($o, ['texto' => $p['texto'] ?? null, 'proximaAcao' => $p['proximaAcao'] ?? null, 'prazo' => $p['prazo'] ?? null,
                'por' => $p['por'] ?? null, 'agora' => $agora()]);
            $dep['ocorrencias']->salvar($atualizada);
            return $atualizada;
        },

        /** Cobertura por região, só com profissionais disponíveis. */
        'coberturaDasRegioes' => function () use ($dep, $agora) {
            $agoraJa = $agora();
            $hoje = chaveDia($agoraJa);
            $ativas = [];
            foreach ($dep['diaristas']->listar() as $d) {
                if (pausadoEm($d, $hoje)) continue;
                if (!empty($dep['medidas']) && restricaoVigente($dep['medidas']->daPessoa('diarista', $d['id']), $agoraJa)) continue;
                $ativas[] = $d;
            }
            return coberturaPorRegiao($ativas);
        },

        /** Reembolso aprovado volta ao cliente pelo provedor; na contestação, a operação decide o repasse. */
        'resolverOcorrencia' => function (array $p) use ($dep, $agora, $acharOcorrencia) {
            $o = $acharOcorrencia($p['ocorrenciaId'] ?? null);
            $a = $dep['atendimentos']->obter($o['atendimentoId']);
            $agoraJa = $agora();
            $resolvida = resolverOcorrencia($o, ['resolucao' => $p['resolucao'] ?? null, 'reembolso' => $p['reembolso'] ?? 0, 'totalPago' => $a['valores']['totalCliente'] ?? 0, 'agora' => $agoraJa]);
            $decide = !empty($o['contestacao']) && ($a['repasse']['status'] ?? null) === 'contestado';
            $decidido = $decide ? decidirRepasse($a, $p['repasse'] ?? null, $agoraJa) : null;
            $situacao = $decidido['repasse']['status'] ?? null;
            if ($situacao === 'retido' && $resolvida['reembolso'] > 0) {
                throw new RegraDeNegocioViolada('REEMBOLSO', 'Ao reter o repasse, o cliente já recebe de volta o valor do atendimento. Não some outro reembolso.');
            }
            if ($resolvida['reembolso'] > 0) {
                $dep['pagamento']->estornar(['autorizacao' => $a['autorizacao'] ?? null, 'valor' => $resolvida['reembolso'], 'motivo' => "ocorrencia:{$o['id']}"]);
            }
            if ($situacao === 'liberado') pagarRepasse($dep, $a);
            if ($situacao === 'retido') {
                $dep['pagamento']->estornar(['autorizacao' => $a['autorizacao'] ?? null, 'valor' => $a['valores']['totalCliente'], 'motivo' => "repasse-retido:{$a['id']}"]);
            }
            if ($decidido) $dep['atendimentos']->salvar($decidido);
            $dep['ocorrencias']->salvar($resolvida);
            $dep['notificador']->enviar(['para' => $a['clienteId'] ?? 'cliente', 'canal' => 'whatsapp', 'texto' => 'Sua ocorrência foi resolvida.']);
            if ($decidido) {
                $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp',
                    'texto' => $situacao === 'liberado' ? 'A análise terminou e o seu repasse foi liberado.' : 'A análise terminou e o repasse deste atendimento não será feito. Fale com a operação se quiser entender a decisão.']);
            }
            return [...$resolvida, 'repasse' => $situacao];
        },

        'indicadoresDoPiloto' => function () use ($dep, $agora, $parametros) {
            $r = calcularIndicadores([
                'atendimentos' => comRepassesEmDia($dep, $dep['atendimentos']->listarTodos()),
                'ocorrencias' => $dep['ocorrencias']->listar(),
                'agora' => $agora(),
            ], $parametros);
            // RF21: nomes nas duplas
            $cache = [];
            $nome = function ($tipo, $id) use (&$cache, $dep) {
                $k = "{$tipo}:{$id}";
                if (!array_key_exists($k, $cache)) $cache[$k] = ($tipo === 'c' ? $dep['clientes']->obter($id) : $dep['diaristas']->obter($id))['nome'] ?? $id;
                return $cache[$k];
            };
            $pares = mapeia(array_slice($r['pares'], 0, 15), fn ($d) => [...$d, 'cliente' => $nome('c', $d['clienteId']), 'diarista' => $nome('d', $d['diaristaId'])]);
            $semNovaReserva = mapeia($r['semNovaReserva'], fn ($d) => [...$d, 'cliente' => $nome('c', $d['clienteId']), 'diarista' => $nome('d', $d['diaristaId'])]);
            return [...$r, 'pares' => $pares, 'totalDePares' => count($r['pares']), 'semNovaReserva' => $semNovaReserva];
        },
    ];
}
