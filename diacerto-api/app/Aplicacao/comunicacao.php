<?php
// Mensagens no atendimento (RF18) e perguntas frequentes, base de respostas e dúvidas.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{
    aposentarResposta, aprovarResposta, conversaAberta, corta, dt, filtra, mapeia, ms, novaDuvida, novaMensagem, numero, objeto, ordenar,
    participa, perguntasPublicadas, resumoDasDuvidas, salvarResposta, texto
};

// ---------------------------------------------------------------- mensagens (RF18)
function criarCasosDeMensagens(array $dep): array
{
    $doParticipante = function ($atendimentoId, $pessoa) use ($dep) {
        $a = $dep['atendimentos']->obter($atendimentoId);
        if (!$a || !is_array($pessoa) || !participa($a, $pessoa)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
        return $a;
    };
    // "3 de dez." como no toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
    $quando = fn (array $a) => (new \IntlDateFormatter('pt_BR', \IntlDateFormatter::NONE, \IntlDateFormatter::NONE, date_default_timezone_get(), null, "d 'de' MMM"))->format(dt($a['inicio']));
    $porEnvio = fn ($x, $y) => ms($x['enviadaEm']) - ms($y['enviadaEm']);

    return [
        /** Conversa de um atendimento; marca como lidas as mensagens da outra parte. */
        'mensagensDoAtendimento' => function (array $p) use ($dep, $doParticipante, $porEnvio) {
            $pessoa = $p['pessoa'] ?? null;
            $a = $doParticipante($p['atendimentoId'] ?? null, $pessoa);
            $agora = $dep['relogio']->agora();
            $lista = ordenar($dep['mensagens']->doAtendimento($a['id']), $porEnvio);
            foreach ($lista as $i => $m) {
                if ($m['autor']['tipo'] !== $pessoa['tipo'] && empty($m['lidaEm'])) {
                    $lista[$i]['lidaEm'] = $agora;
                    $dep['mensagens']->salvar($lista[$i]);
                }
            }
            $outro = $pessoa['tipo'] === 'cliente' ? $dep['diaristas']->obter($a['diaristaId']) : $dep['clientes']->obter($a['clienteId']);
            return [
                'atendimento' => ['id' => $a['id'], 'inicio' => $a['inicio'], 'horaInicio' => $a['horaInicio'], 'horaFim' => $a['horaFim'], 'status' => $a['status']],
                'com' => $outro['nome'] ?? '', 'aberta' => conversaAberta($a, $agora),
                'mensagens' => mapeia($lista, fn ($m) => ['id' => $m['id'], 'minha' => $m['autor']['tipo'] === $pessoa['tipo'], 'texto' => $m['texto'], 'enviadaEm' => $m['enviadaEm'],
                    'lida' => !empty($m['lidaEm']), 'contatoOculto' => $m['contatoOculto']]),
            ];
        },

        'enviarMensagem' => function (array $p) use ($dep, $doParticipante, $quando) {
            $pessoa = $p['pessoa'] ?? null;
            $a = $doParticipante($p['atendimentoId'] ?? null, $pessoa);
            $m = novaMensagem(['id' => $dep['ids']->novo(), 'atendimento' => $a, 'autor' => $pessoa, 'texto' => $p['texto'] ?? null, 'agora' => $dep['relogio']->agora()]);
            $dep['mensagens']->salvar($m);
            $para = $pessoa['tipo'] === 'cliente' ? $a['diaristaId'] : $a['clienteId'];
            // o aviso não leva o conteúdo: quem recebe lê no app
            $dep['notificador']->enviar(['para' => $para, 'canal' => 'whatsapp', 'texto' => "Nova mensagem no DiaCerto sobre o atendimento de {$quando($a)}. Abra o app para ler."]);
            return ['id' => $m['id'], 'minha' => true, 'texto' => $m['texto'], 'enviadaEm' => $m['enviadaEm'], 'lida' => false, 'contatoOculto' => $m['contatoOculto']];
        },

        /** Quantas mensagens não lidas há em cada atendimento da pessoa. */
        'mensagensNaoLidas' => function (array $p) use ($dep) {
            $pessoa = $p['pessoa'] ?? [];
            $ats = ($pessoa['tipo'] ?? null) === 'cliente' ? $dep['atendimentos']->listarPorCliente($pessoa['id'] ?? null) : $dep['atendimentos']->listarPorDiarista($pessoa['id'] ?? null);
            $saida = [];
            foreach ($dep['mensagens']->doAtendimentos(array_column($ats, 'id')) as $m) {
                if ($m['autor']['tipo'] !== ($pessoa['tipo'] ?? null) && empty($m['lidaEm'])) $saida[$m['atendimentoId']] = ($saida[$m['atendimentoId']] ?? 0) + 1;
            }
            return objeto($saida);
        },

        /** A operação lê a conversa inteira numa disputa, sem marcar como lida. */
        'mensagensParaOperacao' => function (array $p) use ($dep, $porEnvio) {
            $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
            if (!$a) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
            return mapeia(ordenar($dep['mensagens']->doAtendimento($a['id']), $porEnvio), fn ($m) => ['id' => $m['id'], 'autor' => $m['autor']['tipo'], 'texto' => $m['texto'],
                'enviadaEm' => $m['enviadaEm'], 'lidaEm' => $m['lidaEm'] ?? null, 'contatoOculto' => $m['contatoOculto']]);
        },
    ];
}

// ---------------------------------------------------------------- ajuda
function criarCasosDeAjuda(array $dep): array
{
    $respostaExistente = function ($id) use ($dep) {
        $r = $dep['respostasDeAjuda']->obter($id);
        if (!$r) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Resposta não encontrada.');
        return $r;
    };
    $sem = function (array $p, array $chaves) {
        foreach ($chaves as $k) unset($p[$k]);
        return $p;
    };

    return [
        /** Página pública: só respostas aprovadas, com busca. */
        'perguntasFrequentes' => function (array $f = []) use ($dep) {
            $lista = perguntasPublicadas($dep['respostasDeAjuda']->listar(), ['termo' => corta(texto($f['termo'] ?? ''), 0, 100), 'publico' => $f['publico'] ?? null]);
            return mapeia($lista, fn ($r) => ['id' => $r['id'], 'categoria' => $r['categoria'], 'publico' => $r['publico'], 'pergunta' => $r['pergunta'],
                'resposta' => $r['resposta'], 'fonte' => $r['fonte'], 'atualizadaEm' => $r['atualizadaEm']]);
        },

        /** Operação: a base inteira e quantas dúvidas cada resposta já atendeu. */
        'respostasDaBase' => function () use ($dep) {
            $usos = [];
            foreach ($dep['duvidas']->listar() as $d) if (!empty($d['respostaId'])) $usos[$d['respostaId']] = ($usos[$d['respostaId']] ?? 0) + 1;
            $ordem = ['rascunho' => 0, 'aprovada' => 1, 'aposentada' => 2];
            return ordenar(mapeia($dep['respostasDeAjuda']->listar(), fn ($r) => [...$r, 'duvidasAtendidas' => $usos[$r['id']] ?? 0]),
                fn ($a, $b) => ($ordem[$a['situacao']] - $ordem[$b['situacao']]) ?: strcmp($a['categoria'], $b['categoria']) ?: ($a['ordem'] - $b['ordem']));
        },

        'salvarRespostaDeAjuda' => function (array $p) use ($dep, $respostaExistente, $sem) {
            $id = $p['id'] ?? null;
            $anterior = $id ? $respostaExistente($id) : null;
            $r = salvarResposta($anterior, [...$sem($p, ['id', 'por']), 'id' => $id ?? $dep['ids']->novo(), 'autor' => $p['por'] ?? 'operacao', 'agora' => $dep['relogio']->agora()]);
            $dep['respostasDeAjuda']->salvar($r);
            return $r;
        },

        'aprovarRespostaDeAjuda' => function (array $p) use ($dep, $respostaExistente) {
            $r = aprovarResposta($respostaExistente($p['id'] ?? null), ['autor' => $p['por'] ?? 'operacao', 'agora' => $dep['relogio']->agora()]);
            $dep['respostasDeAjuda']->salvar($r);
            return $r;
        },

        'aposentarRespostaDeAjuda' => function (array $p) use ($dep, $respostaExistente) {
            $r = aposentarResposta($respostaExistente($p['id'] ?? null), ['autor' => $p['por'] ?? 'operacao', 'agora' => $dep['relogio']->agora()]);
            $dep['respostasDeAjuda']->salvar($r);
            return $r;
        },

        /** Registra uma dúvida recebida fora do sistema (WhatsApp, e-mail, telefone). */
        'registrarDuvida' => function (array $p) use ($dep, $respostaExistente, $sem) {
            $respostaId = $p['respostaId'] ?? null;
            if ($respostaId) $respostaExistente($respostaId);
            $d = novaDuvida([...$sem($p, ['por', 'respostaId']), 'respostaId' => $respostaId, 'id' => $dep['ids']->novo(), 'atendente' => $p['por'] ?? 'operacao', 'agora' => $dep['relogio']->agora()]);
            $dep['duvidas']->salvar($d);
            return $d;
        },

        'duvidasRegistradas' => function (array $f = []) use ($dep) {
            $n = numero($f['dias'] ?? 30);
            $dias = min(max(is_nan((float) $n) || !$n ? 30 : $n, 1), 366);
            $desde = ms($dep['relogio']->agora()) - $dias * 864e5;
            $duvidas = ordenar(filtra($dep['duvidas']->listar(), fn ($d) => ms($d['recebidaEm']) >= $desde), fn ($a, $b) => ms($b['recebidaEm']) - ms($a['recebidaEm']));
            return ['duvidas' => $duvidas, 'resumo' => resumoDasDuvidas($duvidas)];
        },
    ];
}
