<?php
// RF16: direitos do titular (art. 18 da LGPD). Exclusão anonimiza: fica o que a lei manda guardar,
// sem nome, contato e endereço.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{dt, encontra, filtra, mapeia, ms, normalizarCelular, novaSolicitacao, novoCliente, ordenar, responderSolicitacao, situacaoDoPacote, texto};

use const App\Dominio\{REMOVIDO, TIPOS_SOLICITACAO};

function criarCasosDeTitular(array $dep): array
{
    $perfilDe = fn (array $p) => encontra($dep['perfis']->listar(), fn ($x) => ($p['tipo'] === 'cliente' ? $x['clienteId'] : $x['diaristaId']) === $p['id']);
    $atendimentosDe = fn (array $p) => $p['tipo'] === 'cliente' ? $dep['atendimentos']->listarPorCliente($p['id']) : $dep['atendimentos']->listarPorDiarista($p['id']);

    $exigirSemPendencias = function (array $p) use ($dep, $atendimentosDe) {
        $abertos = filtra($atendimentosDe($p), fn ($a) => in_array($a['status'], ['solicitado', 'aceito', 'em_andamento'], true));
        if ($abertos) throw new RegraDeNegocioViolada('PENDENCIAS', 'Há ' . count($abertos) . ' atendimento(s) em aberto. Conclua ou cancele antes de excluir os dados.');
        if ($p['tipo'] === 'cliente') {
            $agora = $dep['relogio']->agora();
            $ats = $dep['atendimentos']->listarPorCliente($p['id']);
            $comSaldo = filtra(mapeia($dep['pacotes']->listarPorCliente($p['id']), fn ($x) => situacaoDoPacote($x, $ats, $agora)), fn ($x) => $x['status'] === 'ativo' && $x['saldo'] > 0);
            if ($comSaldo) throw new RegraDeNegocioViolada('PENDENCIAS', 'Há pacote com saldo. Encerre o pacote (o saldo é devolvido) antes de excluir os dados.');
        }
    };

    /** Anonimiza: some o que identifica a pessoa; fica o que a lei manda guardar. */
    $anonimizar = function (array $p) use ($dep, $exigirSemPendencias, $atendimentosDe, $perfilDe) {
        $exigirSemPendencias($p);
        if ($p['tipo'] === 'cliente') {
            $c = $dep['clientes']->obter($p['id']);
            $dep['clientes']->salvar([...$c, 'nome' => 'Cliente removido', 'endereco' => REMOVIDO, 'celular' => null, 'imovel' => null]);
            foreach ($dep['atendimentos']->listarPorCliente($p['id']) as $a) {
                if ($dep['locais']->obter($a['id'])) $dep['locais']->salvar($a['id'], ['endereco' => REMOVIDO, 'instrucoes' => '']);
            }
            foreach (!empty($dep['recorrencias']) ? $dep['recorrencias']->listarPorCliente($p['id']) : [] as $r) {
                $dep['recorrencias']->salvar([...$r, 'ativa' => false, 'instrucoes' => '', 'imovel' => null]);
            }
        } else {
            $d = $dep['diaristas']->obter($p['id']);
            $dep['diaristas']->salvar([...$d, 'nome' => 'Profissional removida', 'iniciais' => '--', 'verificacao' => null, 'disponibilidade' => [], 'agendaSemanal' => [],
                'folgas' => [], 'pausadoAte' => '2999-12-31']);
        }
        if (!empty($dep['mensagens'])) {
            $ats = $atendimentosDe($p);
            foreach ($dep['mensagens']->doAtendimentos(array_column($ats, 'id')) as $m) {
                if ($m['autor']['tipo'] === $p['tipo'] && $m['autor']['id'] === $p['id']) $dep['mensagens']->salvar([...$m, 'texto' => REMOVIDO]);
            }
        }
        $perfil = $perfilDe($p);
        if ($perfil) $dep['perfis']->remover($perfil['email']);
    };

    return [
        /** Tudo o que o DiaCerto guarda sobre a pessoa, para ver e baixar. */
        'meusDadosCompletos' => function (array $q) use ($dep, $perfilDe, $atendimentosDe) {
            $pessoa = $q['pessoa'];
            $perfil = $perfilDe($pessoa);
            $ats = $atendimentosDe($pessoa);
            $base = ['geradoEm' => $dep['relogio']->agora(), 'titular' => ['tipo' => $pessoa['tipo'], 'id' => $pessoa['id'], 'email' => $perfil['email'] ?? null],
                'aceites' => $perfil ? $dep['aceites']->listar($perfil['email']) : [],
                'medidas' => !empty($dep['medidas']) ? $dep['medidas']->daPessoa($pessoa['tipo'], $pessoa['id']) : [],
                'solicitacoes' => $dep['solicitacoes']->daPessoa($pessoa['tipo'], $pessoa['id']),
                // RF18: só as mensagens que a pessoa escreveu
                'mensagensQueEnviei' => !empty($dep['mensagens']) ? mapeia(filtra($dep['mensagens']->doAtendimentos(array_column($ats, 'id')),
                    fn ($m) => $m['autor']['tipo'] === $pessoa['tipo'] && $m['autor']['id'] === $pessoa['id']),
                    fn ($m) => ['id' => $m['id'], 'atendimentoId' => $m['atendimentoId'], 'texto' => $m['texto'], 'enviadaEm' => $m['enviadaEm']]) : []];
            if ($pessoa['tipo'] === 'cliente') {
                $ids = array_flip(array_column($ats, 'id'));
                $atendimentos = [];
                foreach ($ats as $a) {
                    $av = !empty($dep['avaliacoes']) ? $dep['avaliacoes']->doAtendimento($a['id']) : [];
                    $atendimentos[] = [...$a, 'local' => $dep['locais']->obter($a['id']), 'avaliacaoQueFiz' => $av['doCliente'] ?? null, 'avaliacaoQueRecebi' => $av['daDiarista'] ?? null];
                }
                return [...$base, 'cadastro' => $dep['clientes']->obter($pessoa['id']), 'atendimentos' => $atendimentos,
                    'pacotes' => $dep['pacotes']->listarPorCliente($pessoa['id']), 'recorrencias' => !empty($dep['recorrencias']) ? $dep['recorrencias']->listarPorCliente($pessoa['id']) : [],
                    'cupons' => filtra($dep['cupons']->listar(), fn ($c) => ($c['clienteId'] ?? null) === $pessoa['id'] || ($c['indicadorId'] ?? null) === $pessoa['id']),
                    'ocorrencias' => filtra($dep['ocorrencias']->listar(), fn ($o) => isset($ids[$o['atendimentoId']]) && $o['abertoPor'] === 'cliente')];
            }
            $cadastro = $dep['diaristas']->obter($pessoa['id']);
            $avaliacoes = $cadastro['avaliacoes'] ?? [];
            unset($cadastro['avaliacoes']);
            return [...$base, 'cadastro' => $cadastro, 'avaliacoesRecebidas' => $avaliacoes,
                // dados de clientes são de terceiros: ficam de fora, menos o que é dela
                'atendimentos' => mapeia($ats, function ($a) {
                    unset($a['clienteId'], $a['codigoConfirmacao'], $a['autorizacao']);
                    return $a;
                }),
                'bloqueios' => !empty($dep['bloqueios']) ? count($dep['bloqueios']->daDiarista($pessoa['id'])) : 0,
                'codigoDeIndicacao' => !empty($dep['codigosDeIndicacao']) ? ($dep['codigosDeIndicacao']->porDiarista($pessoa['id'])['codigo'] ?? null) : null,
                'indicacoesFeitas' => !empty($dep['indicacoesProfissionais']) ? mapeia(filtra($dep['indicacoesProfissionais']->listar(), fn ($i) => $i['indicadoraId'] === $pessoa['id']),
                    fn ($i) => ['situacao' => $i['situacao'], 'criadaEm' => $i['criadaEm'], 'bonus' => $i['bonus'], 'bonusPagoEm' => $i['bonusPagoEm']]) : []];
        },

        /** O cliente corrige o próprio cadastro; o novo endereço vale para os atendimentos que ainda não começaram. */
        'atualizarMeusDados' => function (array $p) use ($dep) {
            $clienteId = $p['clienteId'] ?? null;
            $c = $dep['clientes']->obter($clienteId);
            if (!$c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
            $novo = novoCliente(['id' => $c['id'], 'nome' => $p['nome'] ?? null, 'endereco' => $p['endereco'] ?? null, 'regiao' => $p['regiao'] ?? null,
                'celular' => !empty($p['celular']) ? normalizarCelular($p['celular']) : null]);
            $dep['clientes']->salvar([...$c, ...$novo]);
            if ($novo['endereco'] !== $c['endereco']) {
                foreach (filtra($dep['atendimentos']->listarPorCliente($clienteId), fn ($x) => in_array($x['status'], ['solicitado', 'aceito'], true)) as $a) {
                    $l = $dep['locais']->obter($a['id']);
                    $dep['locais']->salvar($a['id'], ['endereco' => $novo['endereco'], 'instrucoes' => $l['instrucoes'] ?? '']);
                }
            }
            return [...$c, ...$novo];
        },

        'solicitarDireito' => function (array $p) use ($dep) {
            $s = novaSolicitacao(['id' => $dep['ids']->novo(), 'pessoa' => $p['pessoa'] ?? null, 'tipo' => $p['tipo'] ?? null, 'detalhes' => $p['detalhes'] ?? null, 'agora' => $dep['relogio']->agora()]);
            $dep['solicitacoes']->salvar($s);
            $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => 'Pedido LGPD (' . TIPOS_SOLICITACAO[$s['tipo']] . ') com prazo até ' . dt($s['prazo'])->format('d/m/Y') . '.']);
            return $s;
        },

        'minhasSolicitacoes' => fn (array $p) => ordenar($dep['solicitacoes']->daPessoa($p['pessoa']['tipo'] ?? null, $p['pessoa']['id'] ?? null), fn ($a, $b) => ms($b['criadaEm']) - ms($a['criadaEm'])),

        'listarSolicitacoesTitular' => function (array $f = []) use ($dep) {
            $status = $f['status'] ?? 'todas';
            $lista = ordenar(filtra($dep['solicitacoes']->listar(), fn ($s) => $status === 'todas' || $s['status'] === $status), fn ($a, $b) => ms($a['prazo']) - ms($b['prazo']));
            return mapeia($lista, function ($s) use ($dep) {
                $nome = ($s['pessoa']['tipo'] === 'cliente' ? $dep['clientes']->obter($s['pessoa']['id']) : $dep['diaristas']->obter($s['pessoa']['id']))['nome'] ?? '?';
                return [...$s, 'pessoaNome' => $nome, 'tipoNome' => TIPOS_SOLICITACAO[$s['tipo']] ?? null];
            });
        },

        /** A operação responde; num pedido de exclusão atendido, pode anonimizar na hora. */
        'responderSolicitacaoTitular' => function (array $p) use ($dep, $anonimizar) {
            $s = $dep['solicitacoes']->obter($p['solicitacaoId'] ?? null);
            if (!$s) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Pedido não encontrado.');
            $status = $p['status'] ?? null;
            $respondida = responderSolicitacao($s, ['status' => $status, 'resposta' => $p['resposta'] ?? null, 'autor' => texto($p['autor'] ?? 'operacao'), 'agora' => $dep['relogio']->agora()]);
            if (!empty($p['anonimizar']) && $s['tipo'] === 'exclusao' && $status === 'atendida') $anonimizar($s['pessoa']);
            $dep['solicitacoes']->salvar($respondida);
            $dep['notificador']->enviar(['para' => $s['pessoa']['id'], 'canal' => 'whatsapp', 'texto' => "Seu pedido sobre dados pessoais foi respondido: {$respondida['resposta']}"]);
            return $respondida;
        },
    ];
}
