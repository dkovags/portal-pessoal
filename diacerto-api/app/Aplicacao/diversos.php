<?php
// Avaliações, parâmetros comerciais (RF7), cupons e indicação (RF06/RF10), regulamento (RF12),
// auditoria (RF15) e financeiro (RF17).

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{
    aplicarParametros, avaliacaoPublica, corta, decidirMedida, dt, encontra, extratoDoMes, filtra, informeAnual, manifestar, mapeia, ms,
    normalizarCodigo, novaAvaliacao, novaData, novaMedida, novoCupom, numero, ordenar, parametrosPadrao, parteEditavel, receitaDoMes,
    reciboDoAtendimento, relatorioDoCupom, tam, texto, validarParametros, validarUsoDoCupom, registroDeAuditoria
};

use const App\Dominio\{ACOES_AUDITADAS, PRAZO_AVALIACAO_DIAS, RECOMPENSA_INDICACAO, TIPOS_MEDIDA};

// ---------------------------------------------------------------- avaliações
function criarCasosDeAvaliacao(array $dep): array
{
    $avaliar = function (string $lado, array $p, $dono) use ($dep) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        if (!$a || $a[$lado === 'cliente' ? 'clienteId' : 'diaristaId'] !== $dono) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
        $existentes = $dep['avaliacoes']->doAtendimento($a['id']);
        $av = novaAvaliacao(['atendimento' => $a, 'lado' => $lado, 'nota' => $p['nota'] ?? null, 'comentario' => $p['comentario'] ?? null, 'agora' => $dep['relogio']->agora(),
            'jaAvaliado' => (bool) ($lado === 'cliente' ? $existentes['doCliente'] : $existentes['daDiarista'])]);
        $cliente = $dep['clientes']->obter($a['clienteId']);
        $dep['avaliacoes']->salvar($av, ['clienteId' => $a['clienteId'], 'diaristaId' => $a['diaristaId'], 'publica' => $lado === 'cliente' ? avaliacaoPublica($av, $cliente) : null]);
        return $av;
    };

    return [
        'pendentesDeAvaliacao' => function (array $p) use ($dep) {
            $clienteId = $p['clienteId'] ?? null;
            $lista = $clienteId ? $dep['atendimentos']->listarPorCliente($clienteId) : $dep['atendimentos']->listarPorDiarista($p['diaristaId'] ?? null);
            $limite = ms($dep['relogio']->agora()) - PRAZO_AVALIACAO_DIAS * 864e5;
            $saida = [];
            foreach (ordenar(filtra($lista, fn ($x) => $x['status'] === 'concluido' && ms($x['concluidoEm'] ?? $x['inicio']) >= $limite), fn ($x, $y) => ms($y['inicio']) - ms($x['inicio'])) as $a) {
                $ex = $dep['avaliacoes']->doAtendimento($a['id']);
                if ($clienteId ? $ex['doCliente'] : $ex['daDiarista']) continue;
                $outro = $clienteId ? $dep['diaristas']->obter($a['diaristaId']) : $dep['clientes']->obter($a['clienteId']);
                $saida[] = ['atendimentoId' => $a['id'], 'inicio' => $a['inicio'], 'com' => $outro['nome'] ?? '?'];
            }
            return $saida;
        },
        'avaliarProfissional' => fn (array $p) => $avaliar('cliente', $p, $p['clienteId'] ?? null),
        'avaliarCliente' => fn (array $p) => $avaliar('diarista', $p, $p['diaristaId'] ?? null),
        'avaliacoesDoAtendimento' => fn ($atendimentoId) => $dep['avaliacoes']->doAtendimento($atendimentoId),
    ];
}

// ---------------------------------------------------------------- parâmetros (RF7)
/** Lista legível do que mudou entre duas versões (só a parte editável). */
function diferencas(?array $antes, array $depois): array
{
    if (!$antes) return [];
    $saida = [];
    foreach ($depois as $grupo => $campos) {
        foreach ($campos as $campo => $valor) {
            $tem = is_array($antes[$grupo] ?? null) && array_key_exists($campo, $antes[$grupo]);
            $velho = $tem ? $antes[$grupo][$campo] : null;
            // comparação numérica: 1500 e 1500.0 são o mesmo valor
            if (!$tem || $velho != $valor) $saida[] = ['campo' => "{$grupo}.{$campo}", 'antes' => $velho, 'depois' => $valor];
        }
    }
    return $saida;
}

function criarCasosDeParametros(array $dep): array
{
    $parametros = $dep['parametros'] ?? parametrosPadrao();
    return [
        /** Regras comerciais em vigor (público: sem quem alterou nem o motivo; sem o orçamento do piloto). */
        'parametrosVigentes' => function () use ($dep, $parametros) {
            $v = $dep['configuracao']->vigente();
            $valores = parteEditavel($parametros);
            unset($valores['piloto']);
            return ['valores' => $valores, 'janela' => $parametros['janela'], 'limiteSemanal' => $parametros['limiteSemanalMesmoCliente'],
                'vigenteDesde' => $v['vigenteDesde'] ?? null];
        },

        'parametrosInternos' => fn () => ['valores' => parteEditavel($parametros)],

        'historicoParametros' => function () use ($dep) {
            $lista = $dep['configuracao']->historico();
            $saida = [];
            foreach ($lista as $i => $v) {
                $anterior = isset($lista[$i + 1]) ? aplicarParametros(parametrosPadrao(), $lista[$i + 1]['valores']) : null;
                $saida[] = [...$v, 'mudancas' => diferencas($anterior, $v['valores'])];
            }
            return $saida;
        },

        'alterarParametros' => function (array $p) use ($dep, $parametros) {
            // versões antigas da tela não mandam o orçamento do piloto: fica o que está em vigor
            $novos = validarParametros([...parteEditavel($parametros), ...((array) ($p['valores'] ?? []))]);
            $m = trim(texto($p['motivo'] ?? ''));
            if (tam($m) < 10) throw new RegraDeNegocioViolada('MOTIVO', 'Explique o motivo da mudança (ao menos 10 caracteres). Ele fica no histórico.');
            if (!diferencas(parteEditavel($parametros), $novos)) throw new RegraDeNegocioViolada('SEM_MUDANCA', 'Nenhum valor foi alterado.');
            $versao = ['valores' => $novos, 'motivo' => corta($m, 0, 500), 'alteradoPor' => texto($p['alteradoPor'] ?? 'operacao'), 'vigenteDesde' => $dep['relogio']->agora()];
            $dep['configuracao']->salvar($versao);
            $completos = aplicarParametros($parametros, $novos);
            $abaixoDoPiso = mapeia(filtra($dep['diaristas']->listar(), fn ($d) => $d['precos']['diaria'] < $completos['piso']['diaria'] || $d['precos']['meiaDiaria'] < $completos['piso']['meiaDiaria']),
                fn ($d) => ['id' => $d['id'], 'nome' => $d['nome']]);
            return [...$versao, 'abaixoDoPiso' => $abaixoDoPiso];
        },
    ];
}

// ---------------------------------------------------------------- cupons e indicação (RF06, RF10)
function criarCasosDeCupons(array $dep): array
{
    $visaoPublica = fn (array $c) => ['codigo' => $c['codigo'], 'descricao' => $c['descricao'], 'valor' => $c['valor'], 'validoAte' => $c['validoAte'],
        'limitePorCliente' => $c['limitePorCliente'], 'apenasNovosClientes' => $c['apenasNovosClientes']];

    return [
        'listarCupons' => function () use ($dep) {
            $todos = $dep['atendimentos']->listarTodos();
            $agora = $dep['relogio']->agora();
            return ordenar(mapeia($dep['cupons']->listar(), fn ($c) => [...$c, 'relatorio' => relatorioDoCupom($c, $todos, $agora)]),
                fn ($a, $b) => (($a['tipo'] === 'campanha' ? 0 : 1) - ($b['tipo'] === 'campanha' ? 0 : 1)) ?: (ms($b['validoAte']) - ms($a['validoAte'])));
        },

        /** A operação cria ou altera uma campanha (indicação e crédito são criados pelo sistema). */
        'salvarCupom' => function (array $dados) use ($dep) {
            $existente = $dep['cupons']->obter(normalizarCodigo($dados['codigo'] ?? ''));
            if ($existente && $existente['tipo'] !== 'campanha') throw new RegraDeNegocioViolada('CUPOM', 'Cupons de indicação e crédito não são editados aqui.');
            if (!$existente && ($dados['novo'] ?? null) === false) throw new RegraDeNegocioViolada('CUPOM', 'Cupom não encontrado.');
            if ($existente && !empty($dados['novo'])) throw new RegraDeNegocioViolada('CUPOM', 'Já existe um cupom com esse código.');
            $cupom = novoCupom([...($existente ?? []), ...$dados, 'tipo' => 'campanha', 'clienteId' => null, 'indicadorId' => null]);
            $dep['cupons']->salvar($cupom);
            return $cupom;
        },

        'cuponsVigentes' => function () use ($dep, $visaoPublica) {
            $agora = ms($dep['relogio']->agora());
            return mapeia(filtra($dep['cupons']->listar(), fn ($c) => $c['tipo'] === 'campanha' && $c['ativo'] && ms($c['validoDe']) <= $agora && ms($c['validoAte']) >= $agora), $visaoPublica);
        },

        'meusCupons' => function (array $p) use ($dep, $visaoPublica) {
            $clienteId = $p['clienteId'] ?? null;
            $agora = $dep['relogio']->agora();
            $cupons = $dep['cupons']->listar();
            $doCliente = $dep['atendimentos']->listarPorCliente($clienteId);
            $todos = $dep['atendimentos']->listarTodos();
            $usaveis = [];
            foreach (filtra($cupons, fn ($x) => $x['tipo'] !== 'indicacao') as $c) {
                try {
                    validarUsoDoCupom($c, ['clienteId' => $clienteId, 'agora' => $agora, 'doCliente' => $doCliente, 'todos' => $todos]);
                    $usaveis[] = $visaoPublica($c);
                } catch (RegraDeNegocioViolada) {
                    // não serve agora
                }
            }
            $indicacao = encontra($cupons, fn ($c) => $c['tipo'] === 'indicacao' && ($c['indicadorId'] ?? null) === $clienteId);
            return ['usaveis' => ordenar($usaveis, fn ($a, $b) => $b['valor'] - $a['valor']), 'indicacao' => $indicacao ? $visaoPublica($indicacao) : null,
                'creditosRecebidos' => count(filtra($cupons, fn ($c) => $c['tipo'] === 'credito' && ($c['clienteId'] ?? null) === $clienteId)), 'recompensa' => RECOMPENSA_INDICACAO];
        },

        /** Código de indicação do cliente (criado na primeira vez que ele pede). */
        'minhaIndicacao' => function (array $p) use ($dep, $visaoPublica) {
            $clienteId = $p['clienteId'] ?? null;
            $existente = encontra($dep['cupons']->listar(), fn ($c) => $c['tipo'] === 'indicacao' && ($c['indicadorId'] ?? null) === $clienteId);
            if ($existente) return $visaoPublica($existente);
            $c = $dep['clientes']->obter($clienteId);
            if (!$c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
            $primeiro = explode(' ', $c['nome'])[0];
            $semAcento = preg_replace('/[^A-Za-z]/', '', \Normalizer::normalize($primeiro, \Normalizer::FORM_D));
            $base = substr(strtoupper($semAcento), 0, 6) ?: 'AMIGO';
            do {
                $codigo = $base . $dep['ids']->codigo();
            } while ($dep['cupons']->obter($codigo));
            $agora = $dep['relogio']->agora();
            $ate = novaData((int) $agora->format('Y') + 2, (int) $agora->format('n') - 1, (int) $agora->format('j'))
                ->setTime((int) $agora->format('G'), (int) $agora->format('i'), (int) $agora->format('s'), (int) $agora->format('u'));
            $cupom = novoCupom(['codigo' => $codigo, 'descricao' => "Indicação de {$c['nome']}", 'tipo' => 'indicacao', 'valor' => RECOMPENSA_INDICACAO,
                'validoDe' => $agora, 'validoAte' => $ate, 'limitePorCliente' => 1, 'apenasNovosClientes' => true, 'indicadorId' => $clienteId]);
            $dep['cupons']->salvar($cupom);
            return $visaoPublica($cupom);
        },

        'avisarQuandoAbrir' => function (array $p) use ($dep) {
            if (!$dep['diaristas']->obter($p['diaristaId'] ?? null)) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
            $dep['interesses']->salvar(['clienteId' => $p['clienteId'] ?? null, 'diaristaId' => $p['diaristaId'], 'criadoEm' => $dep['relogio']->agora()]);
            return ['ok' => true];
        },

        'cancelarAvisoDeAgenda' => function (array $p) use ($dep) {
            $dep['interesses']->remover($p['clienteId'] ?? null, $p['diaristaId'] ?? null);
            return ['ok' => true];
        },
    ];
}

// ---------------------------------------------------------------- regulamento (RF12)
function criarCasosDeRegulamento(array $dep): array
{
    $nomeDe = fn ($p) => (($p['tipo'] ?? null) === 'diarista' ? $dep['diaristas']->obter($p['id'] ?? null) : $dep['clientes']->obter($p['id'] ?? null))['nome'] ?? '?';
    $comNome = fn (array $m) => [...$m, 'pessoaNome' => $nomeDe($m['pessoa']), 'tipoNome' => TIPOS_MEDIDA[$m['tipo']] ?? null];
    $porData = fn ($a, $b) => ms($b['abertaEm']) - ms($a['abertaEm']);
    $data = fn ($d) => dt($d)->format('d/m/Y');

    return [
        'abrirMedida' => function (array $p) use ($dep, $nomeDe, $comNome, $data) {
            $pessoa = $p['pessoa'] ?? null;
            if (!is_array($pessoa) || $nomeDe($pessoa) === '?') throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pessoa não encontrada.');
            $m = novaMedida(['id' => $dep['ids']->novo(), 'pessoa' => $pessoa, 'tipo' => $p['tipo'] ?? null, 'motivo' => $p['motivo'] ?? null,
                'suspensaoDias' => $p['suspensaoDias'] ?? null, 'ocorrenciaId' => $p['ocorrenciaId'] ?? null, 'autor' => texto($p['autor'] ?? 'operacao'), 'agora' => $dep['relogio']->agora()]);
            $dep['medidas']->salvar($m);
            $dep['notificador']->enviar(['para' => $pessoa['id'], 'canal' => 'whatsapp',
                'texto' => 'O DiaCerto abriu um procedimento (' . mb_strtolower(TIPOS_MEDIDA[$m['tipo']]) . ') sobre a sua conta. Você tem até ' . $data($m['prazoManifestacao']) . ' para contar a sua versão no app.']);
            return $comNome($m);
        },

        'pessoasParaMedida' => fn () => [
            ...mapeia($dep['diaristas']->listar([]), fn ($d) => ['tipo' => 'diarista', 'id' => $d['id'], 'nome' => $d['nome']]),
            ...mapeia($dep['clientes']->listar(), fn ($c) => ['tipo' => 'cliente', 'id' => $c['id'], 'nome' => $c['nome']]),
        ],

        'listarMedidas' => function (array $f = []) use ($dep, $comNome, $porData) {
            $status = $f['status'] ?? 'todas';
            return mapeia(ordenar(filtra($dep['medidas']->listar(), fn ($m) => $status === 'todas' || $m['status'] === $status), $porData), $comNome);
        },

        'minhasMedidas' => fn (array $p) => mapeia(ordenar($dep['medidas']->daPessoa($p['pessoa']['tipo'] ?? null, $p['pessoa']['id'] ?? null), $porData), $comNome),

        'manifestarMedida' => function (array $p) use ($dep, $comNome) {
            $m = $dep['medidas']->obter($p['medidaId'] ?? null);
            $pessoa = $p['pessoa'] ?? [];
            if (!$m || $m['pessoa']['tipo'] !== ($pessoa['tipo'] ?? null) || $m['pessoa']['id'] !== ($pessoa['id'] ?? null)) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Medida não encontrada.');
            $atualizada = manifestar($m, $p['texto'] ?? null, $dep['relogio']->agora());
            $dep['medidas']->salvar($atualizada);
            $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Manifestação recebida na medida {$m['id']}."]);
            return $comNome($atualizada);
        },

        'decidirMedida' => function (array $p) use ($dep, $comNome, $data) {
            $m = $dep['medidas']->obter($p['medidaId'] ?? null);
            if (!$m) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Medida não encontrada.');
            $decidida = decidirMedida($m, ['decisao' => $p['decisao'] ?? null, 'fundamentacao' => $p['fundamentacao'] ?? null, 'autor' => texto($p['autor'] ?? 'operacao'), 'agora' => $dep['relogio']->agora()]);
            $dep['medidas']->salvar($decidida);
            $efeito = $decidida['status'] === 'arquivada' ? 'foi arquivado, sem efeito sobre a sua conta'
                : ($m['tipo'] === 'advertencia' ? 'terminou com advertência registrada'
                    : ($m['tipo'] === 'suspensao' ? 'terminou com suspensão até ' . $data($decidida['vigenteAte']) : 'terminou com descredenciamento'));
            $dep['notificador']->enviar(['para' => $m['pessoa']['id'], 'canal' => 'whatsapp', 'texto' => "O procedimento sobre a sua conta {$efeito}. A fundamentação está no app."]);
            return $comNome($decidida);
        },
    ];
}

// ---------------------------------------------------------------- auditoria (RF15)
/** Devolve os casos com as ações da operação registradas na trilha, em nome de quem está logado. */
function comAuditoria(array $casos, array $dep, string $autor): array
{
    if (empty($dep['auditoria'])) return $casos;
    foreach (array_keys(ACOES_AUDITADAS) as $nome) {
        if (!isset($casos[$nome])) continue;
        $original = $casos[$nome];
        $casos[$nome] = function (...$args) use ($original, $dep, $autor, $nome) {
            $resultado = $original(...$args);
            $dep['auditoria']->registrar(registroDeAuditoria(['acao' => $nome, 'autor' => $autor, 'args' => $args, 'resultado' => $resultado, 'agora' => $dep['relogio']->agora()]));
            return $resultado;
        };
    }
    return $casos;
}

function criarCasosDeAuditoria(array $dep): array
{
    return [
        'listarAuditoria' => function (array $f = []) use ($dep) {
            $n = numero($f['limite'] ?? 100);
            $limite = min(is_nan((float) $n) || !$n ? 100 : (int) $n, 500);
            $acao = $f['acao'] ?? null;
            return mapeia(filtra($dep['auditoria']->listar($limite), fn ($r) => !$acao || $r['acao'] === $acao),
                fn ($r) => [...$r, 'acaoNome' => ACOES_AUDITADAS[$r['acao']] ?? $r['acao']]);
        },
    ];
}

// ---------------------------------------------------------------- financeiro (RF17)
function criarCasosDeFinanceiro(array $dep): array
{
    $bonusPagos = fn ($diaristaId) => !empty($dep['indicacoesProfissionais'])
        ? filtra($dep['indicacoesProfissionais']->listar(), fn ($i) => ($i['indicadoraId'] ?? null) === $diaristaId && $i['situacao'] === 'bonus_pago') : [];
    $temRecibo = fn ($a) => $a['status'] === 'concluido' || ($a['status'] === 'cancelado' && ($a['taxaCancelamento'] ?? 0) > 0);
    $mesValido = function ($mes) {
        if (!preg_match('/^\d{4}-\d{2}$/', texto($mes))) throw new RegraDeNegocioViolada('MES', 'Mês inválido.');
    };

    return [
        'reciboDoAtendimento' => function (array $p) use ($dep, $temRecibo) {
            $clienteId = $p['clienteId'] ?? null;
            $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
            if (!$a || $a['clienteId'] !== $clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
            if (!$temRecibo($a)) throw new RegraDeNegocioViolada('SEM_RECIBO', 'O recibo fica disponível depois do atendimento concluído.');
            $c = $dep['clientes']->obter($clienteId);
            return [...reciboDoAtendimento($a, ($dep['diaristas']->obter($a['diaristaId']))['nome'] ?? '?'), 'cliente' => $c['nome'] ?? ''];
        },

        'meusRecibos' => fn (array $p) => mapeia(ordenar(filtra($dep['atendimentos']->listarPorCliente($p['clienteId'] ?? null), $temRecibo),
            fn ($x, $y) => ms($y['inicio']) - ms($x['inicio'])), fn ($a) => ['id' => $a['id'], 'inicio' => $a['inicio'], 'status' => $a['status']]),

        'extratoDeRepasses' => function (array $p) use ($dep, $bonusPagos, $mesValido) {
            $mesValido($p['mes'] ?? null);
            return extratoDoMes($dep['atendimentos']->listarPorDiarista($p['diaristaId'] ?? null), $p['mes'], $bonusPagos($p['diaristaId'] ?? null));
        },

        'informeAnualDaDiarista' => function (array $p) use ($dep, $bonusPagos) {
            $d = $dep['diaristas']->obter($p['diaristaId'] ?? null);
            return [...informeAnual($dep['atendimentos']->listarPorDiarista($p['diaristaId'] ?? null), $p['ano'] ?? null, $bonusPagos($p['diaristaId'] ?? null)), 'profissional' => $d['nome'] ?? ''];
        },

        'receitaDaPlataforma' => function (array $p) use ($dep, $mesValido) {
            $mesValido($p['mes'] ?? null);
            return receitaDoMes($dep['atendimentos']->listarTodos(), $p['mes']);
        },
    ];
}
