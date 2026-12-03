<?php
// Casos de uso do cadastro assistido de diaristas.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{
    algum, chaveDia, corta, diaDaSemana, dt, encontra, filtra, iniciaisDe, mapeia, ms, normalizarCpf, normalizarEmail,
    normalizarPreferenciais, normalizarTransportePorRegiao, novaCandidatura, novaData, nomePublico, novoPerfil, numero, ordenar,
    parametrosPadrao, paraJson, pendenciasDaCandidatura, tam, texto
};

use const App\Dominio\{ITENS_VERIFICACAO, MESES_CURTOS, RESULTADOS};

const ORDEM_CANDIDATURA = ['contato' => 0, 'em_cadastro' => 1, 'aprovada' => 2, 'reprovada' => 3];
const CAMPOS_EDITAVEIS_CANDIDATURA = ['email', 'nome', 'celular', 'regioes', 'regioesPreferenciais', 'tarefas', 'naoFaz', 'anosExperiencia', 'precos', 'agenda'];

function criarCasosDeCadastro(array $dep): array
{
    $parametros = $dep['parametros'] ?? parametrosPadrao();
    $agora = fn () => $dep['relogio']->agora();

    $carregar = function ($id) use ($dep) {
        $c = $dep['candidaturas']->obter($id);
        if (!$c) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Candidatura não encontrada.');
        return $c;
    };
    $exigirAberta = function (array $c) {
        if (in_array($c['status'], ['aprovada', 'reprovada'], true)) throw new RegraDeNegocioViolada('ENCERRADA', 'Esta candidatura já foi encerrada.');
    };
    $comPendencias = fn (array $c) => [...$c, 'pendencias' => pendenciasDaCandidatura($c, $parametros)];

    return [
        /** Pedido de contato feito pela própria candidata no site. */
        'solicitarContato' => function (array $p = []) use ($dep, $agora) {
            $dona = donaDoCodigo($dep, $p['codigoIndicacao'] ?? null);
            $c = [...novaCandidatura(['id' => $dep['ids']->novo(), 'nome' => $p['nome'] ?? null, 'celular' => $p['celular'] ?? null, 'regiao' => $p['regiao'] ?? null]),
                'codigoIndicacao' => $dona['codigo'] ?? null, 'indicadaPor' => $dona['diaristaId'] ?? null];
            $dep['candidaturas']->salvar([...$c, 'criadaEm' => $agora()]);
            vincularIndicacao($dep, $c);
            $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Novo pedido de cadastro: {$c['nome']}."]);
            return $c;
        },

        /** Cadastro iniciado pela operação, já em andamento. */
        'iniciarCadastro' => function (array $p = []) use ($dep, $agora, $comPendencias) {
            $c = [...novaCandidatura(['id' => $dep['ids']->novo(), 'nome' => $p['nome'] ?? null, 'celular' => $p['celular'] ?? null]), 'status' => 'em_cadastro'];
            $dep['candidaturas']->salvar([...$c, 'criadaEm' => $agora()]);
            return $comPendencias($c);
        },

        'listarCandidaturas' => fn () => ordenar(mapeia($dep['candidaturas']->listar(), $comPendencias),
            fn ($a, $b) => (ORDEM_CANDIDATURA[$a['status']] - ORDEM_CANDIDATURA[$b['status']]) ?: (ms($b['criadaEm'] ?? null) - ms($a['criadaEm'] ?? null))),

        'obterCandidatura' => fn ($id) => $comPendencias($carregar($id)),

        'atualizarCandidatura' => function ($id, $alteracoes = []) use ($dep, $agora, $parametros, $carregar, $exigirAberta, $comPendencias) {
            $alteracoes = (array) $alteracoes;
            $c = $carregar($id);
            $exigirAberta($c);
            $nova = [...$c, 'status' => 'em_cadastro'];
            $tem = fn ($k) => array_key_exists($k, $alteracoes);
            foreach (CAMPOS_EDITAVEIS_CANDIDATURA as $campo) if ($tem($campo)) $nova[$campo] = $alteracoes[$campo];
            if ($tem('celular') || $tem('nome')) novaCandidatura($nova); // revalida nome e celular
            if ($tem('regioesPreferenciais') || $tem('regioes')) {
                $maximo = ($parametros['regioes'] ?? parametrosPadrao()['regioes'])['preferenciaisMaximo'];
                // região desmarcada sai das preferenciais; o limite vale para o que ela escolheu
                $escolhidas = $tem('regioesPreferenciais') ? $alteracoes['regioesPreferenciais']
                    : filtra($nova['regioesPreferenciais'] ?? [], fn ($r) => in_array($r, $nova['regioes'], true));
                $nova['regioesPreferenciais'] = normalizarPreferenciais($escolhidas, $nova['regioes'], $maximo);
            }
            if ($tem('precos') || $tem('regioes')) {
                $nova['precos'] = [...$nova['precos'], 'transportePorRegiao' => normalizarTransportePorRegiao($nova['precos']['transportePorRegiao'] ?? null, $nova['regioes'], $nova['precos']['transporte'] ?? null)];
            }
            if ($tem('cpf')) {
                $nova['cpf'] = !empty($alteracoes['cpf']) ? normalizarCpf($alteracoes['cpf']) : null;
                $outra = $nova['cpf'] ? encontra($dep['candidaturas']->listar(), fn ($x) => $x['id'] !== $c['id'] && ($x['cpf'] ?? null) === $nova['cpf']
                    && in_array($x['status'], ['contato', 'em_cadastro'], true)) : null;
                if ($outra) throw new RegraDeNegocioViolada('CPF_EM_USO', "Já existe um cadastro em andamento com este CPF ({$outra['nome']}).");
            }
            if ($tem('codigoIndicacao')) {
                $dona = donaDoCodigo($dep, $alteracoes['codigoIndicacao']);
                $nova['codigoIndicacao'] = $dona['codigo'] ?? null;
                $nova['indicadaPor'] = $dona['diaristaId'] ?? null;
            }
            if ($tem('email')) {
                $nova['email'] = !empty($alteracoes['email']) ? normalizarEmail($alteracoes['email']) : null;
                $dono = $nova['email'] && !empty($dep['perfis']) ? $dep['perfis']->porEmail($nova['email']) : null;
                if ($dono) throw new RegraDeNegocioViolada('EMAIL_EM_USO', "O e-mail {$nova['email']} já tem acesso como {$dono['papel']}.");
            }
            if (!empty($alteracoes['verificacao'])) {
                $nova['verificacao'] = $c['verificacao'];
                foreach ((array) $alteracoes['verificacao'] as $item => $resultado) {
                    if (!algum(ITENS_VERIFICACAO, fn ($i) => $i['id'] === $item) || !in_array($resultado, RESULTADOS, true)) {
                        throw new RegraDeNegocioViolada('VERIFICACAO', 'Item ou resultado de verificação inválido.');
                    }
                    $nova['verificacao'][$item] = ['resultado' => $resultado, 'data' => $resultado === 'pendente' ? null : chaveDia($agora())];
                }
            }
            $dep['candidaturas']->salvar($nova);
            if ($tem('codigoIndicacao')) vincularIndicacao($dep, $nova);
            return $comPendencias($nova);
        },

        'registrarAceiteDaConduta' => function ($id) use ($dep, $agora, $carregar, $exigirAberta, $comPendencias) {
            $c = $carregar($id);
            $exigirAberta($c);
            $nova = [...$c, 'status' => 'em_cadastro', 'aceiteConduta' => paraJson($agora())];
            $dep['candidaturas']->salvar($nova);
            return $comPendencias($nova);
        },

        /** Aprovação cria o perfil da diarista e a agenda das próximas 3 semanas. */
        'aprovarCandidatura' => function ($id) use ($dep, $agora, $parametros, $carregar, $exigirAberta) {
            $c = $carregar($id);
            $exigirAberta($c);
            $pendencias = pendenciasDaCandidatura($c, $parametros);
            if ($pendencias) throw new RegraDeNegocioViolada('PENDENCIAS', 'Ainda falta: ' . implode(' ', $pendencias));
            $agoraJa = $agora();
            $disponibilidade = [];
            for ($i = 1; $i <= 21; $i++) {
                $d = novaData((int) $agoraJa->format('Y'), (int) $agoraJa->format('n') - 1, (int) $agoraJa->format('j') + $i);
                if (in_array(diaDaSemana($d), $c['agenda']['diasDaSemana'], false)) $disponibilidade[chaveDia($d)] = ['inicio' => $c['agenda']['inicio'], 'fim' => $c['agenda']['fim']];
            }
            $anos = numero($c['anosExperiencia'] ?? 0);
            $diarista = [
                'id' => $dep['ids']->novo(), 'nome' => nomePublico($c['nome']), 'iniciais' => iniciaisDe($c['nome']),
                'anosExperiencia' => is_nan((float) $anos) ? 0 : $anos, 'regioes' => $c['regioes'], 'regioesPreferenciais' => $c['regioesPreferenciais'] ?? [], 'tarefas' => $c['tarefas'],
                'naoFaz' => $c['naoFaz'], 'precos' => [...$c['precos'], 'transportePorRegiao' => $c['precos']['transportePorRegiao'] ?? []], 'disponibilidade' => $disponibilidade,
                'verificacao' => ['data' => MESES_CURTOS[(int) $agoraJa->format('n') - 1] . '/' . $agoraJa->format('Y'),
                    'resultado' => 'Documento com foto, certidões de antecedentes da Polícia Civil do DF e da Polícia Federal e duas referências confirmadas por telefone.'],
                'avaliacoes' => [],
            ];
            $dep['diaristas']->criar($diarista);
            $acesso = null;
            if (!empty($c['email']) && !empty($dep['perfis']) && !$dep['perfis']->porEmail($c['email'])) {
                $acesso = novoPerfil(['email' => $c['email'], 'papel' => 'diarista', 'diaristaId' => $diarista['id']]);
                $dep['perfis']->salvar($acesso);
            }
            $aprovada = [...$c, 'status' => 'aprovada', 'diaristaId' => $diarista['id'], 'aprovadaEm' => $agoraJa];
            $dep['candidaturas']->salvar($aprovada);
            aoAprovar($dep, $aprovada);
            $dep['notificador']->enviar(['para' => $c['celular'], 'canal' => 'whatsapp', 'texto' => 'Seu cadastro no DiaCerto foi aprovado.']);
            return ['candidatura' => $aprovada, 'diarista' => $diarista, 'acesso' => $acesso];
        },

        'reprovarCandidatura' => function ($id, $motivo = null) use ($dep, $carregar, $exigirAberta) {
            $c = $carregar($id);
            $exigirAberta($c);
            if (tam(trim(texto($motivo))) < 5) throw new RegraDeNegocioViolada('MOTIVO', 'Registre o motivo (uso interno).');
            $nova = [...$c, 'status' => 'reprovada', 'motivoReprovacao' => corta(trim(texto($motivo)), 0, 300)];
            $dep['candidaturas']->salvar($nova);
            aoReprovar($dep, $nova);
            return $nova;
        },
    ];
}
