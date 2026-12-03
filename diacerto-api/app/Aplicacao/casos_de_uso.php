<?php
// Casos de uso do DiaCerto. Dependem só das portas (contratos em Portas/), nunca de uma
// implementação. A raiz de composição fica na apresentação.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{
    agendaEfetiva, algum, aplicarParametros, calcularAtendimento, calcularCancelamentoPeloCliente, canceladoPeloCliente, cancelarPelaDiarista,
    chaveDia, concluirPelaDiarista, confirmarChegada, confirmarConclusao, contestarConclusao, corta, datasDaRecorrencia, deChave, dt,
    encerrarPacote, escopoParaSubstituta, filtra, filtrarBusca, instrucoesEditaveis, localVisivelParaDiarista, mapeia, ms, mudarStatus,
    normalizarCodigo, normalizarInstrucoes, normalizarPreferenciais, normalizarTransportePorRegiao, novaOcorrencia, novaRecorrencia,
    novoAtendimento, novoEscopo, novoImovel, novoLocal, novoPacote, ordenar, parametrosPadrao, pausadoEm, prazoDeContestacaoAberto,
    registrarAusencia, registrarFalta, remarcarAtendimento, resolverOcorrencia, restricaoVigente, situacaoDoPacote, substituicaoAberta,
    texto, transporteParaRegiao, validarAgendaSemanal, validarPausa, validarPrecosDaDiarista, validarUsoDoCupom, verificarJanela,
    verificarLimiteSemanal, arred
};

use const App\Dominio\{CANCELADO_POR, FREQUENCIAS, STATUS_ATIVOS};

const HORAS = ['diaria' => 8, 'meiaDiaria' => 4];

function mediaDasNotas(array $avaliacoes): ?float
{
    if (!$avaliacoes) return null;
    return arred(array_sum(array_column($avaliacoes, 'nota')) / count($avaliacoes) * 10) / 10;
}

/**
 * Monta os casos de uso com as dependências injetadas. Com `configuracao`, cada chamada usa os
 * parâmetros comerciais vigentes naquele momento (RF7).
 * @return array<string, \Closure>
 */
function criarCasosDeUso(array $dep): array
{
    if (empty($dep['configuracao'])) return montarCasos($dep);
    $nomes = array_keys(montarCasos([...$dep, 'parametros' => parametrosPadrao()]));
    $saida = [];
    foreach ($nomes as $nome) {
        // um conjunto novo de casos por chamada: nenhuma chamada vê parâmetros trocados no meio do caminho
        $saida[$nome] = function (...$args) use ($dep, $nome) {
            $vigente = $dep['configuracao']->vigente();
            $parametros = aplicarParametros($dep['parametros'] ?? parametrosPadrao(), $vigente['valores'] ?? null);
            return montarCasos([...$dep, 'parametros' => $parametros])[$nome](...$args);
        };
    }
    return $saida;
}

function montarCasos(array $dep): array
{
    $parametros = $dep['parametros'] ?? parametrosPadrao();
    $horasParaContestar = ($parametros['conclusao'] ?? parametrosPadrao()['conclusao'])['horasParaContestar'];
    $agora = fn () => $dep['relogio']->agora();
    $casos = [];
    $nomeDe = fn ($repo, $id) => ($dep[$repo]->obter($id))['nome'] ?? '?';

    /** Devolve ao cliente e paga a parte da profissional, quando houver. */
    $acertarCancelamento = function (array $a, int $reembolso, int $devido, string $motivo) use ($dep) {
        if (!empty($a['autorizacao']) && $reembolso > 0) $dep['pagamento']->estornar(['autorizacao' => $a['autorizacao'], 'valor' => $reembolso, 'motivo' => "{$motivo}:{$a['id']}"]);
        if (!empty($a['autorizacao']) && $devido > 0) {
            $dep['pagamento']->capturarComSplit(['autorizacao' => $a['autorizacao'], 'repasseDiarista' => $devido, 'motivo' => "{$motivo}-devido:{$a['id']}", 'idempotencia' => "{$motivo}:{$a['id']}"]);
        }
    };

    $daDiarista = function ($atendimentoId, $diaristaId) use ($dep) {
        $a = $dep['atendimentos']->obter($atendimentoId);
        if (!$a || $a['diaristaId'] !== $diaristaId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
        return $a;
    };

    $doCliente = function ($atendimentoId, $clienteId) use ($dep) {
        $a = $dep['atendimentos']->obter($atendimentoId);
        if (!$a || $a['clienteId'] !== $clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
        return $a;
    };

    /** RF12: restrição em vigor de quem tem medida aplicada. */
    $restricaoDe = fn ($tipo, $id) => !empty($dep['medidas']) ? restricaoVigente($dep['medidas']->daPessoa($tipo, $id), $agora()) : null;
    /** RF13: a profissional bloqueou este cliente? */
    $bloqueou = fn ($diaristaId, $clienteId) => !empty($dep['bloqueios']) && $clienteId && $dep['bloqueios']->existe($diaristaId, $clienteId);
    /** Profissional pode receber pedido deste cliente? (sem revelar bloqueio nem medida) */
    $atendivel = fn ($diaristaId, $clienteId) => !$restricaoDe('diarista', $diaristaId) && !$bloqueou($diaristaId, $clienteId);

    /** RF09: dias abertos de verdade. */
    $agendaDe = fn (array $d) => agendaEfetiva($d, $agora());

    /** Região do endereço: a do cadastro do cliente, se houver, senão a informada. */
    $regiaoDe = function (array $onde = []) use ($dep) {
        $c = !empty($onde['clienteId']) ? $dep['clientes']->obter($onde['clienteId']) : null;
        return $c['regiao'] ?? ($onde['regiao'] ?? null);
    };

    $precoDe = fn (array $diarista, string $duracao, string $modalidade, int $cupom = 0, ?string $regiao = null) => calcularAtendimento([
        'servico' => $diarista['precos'][$duracao], 'transporte' => transporteParaRegiao($diarista['precos'], $regiao),
        'modalidade' => $modalidade, 'descontoPacote' => $diarista['precos']['descontoPacote'] ?? 0, 'cupom' => $cupom,
    ], $parametros);

    $diasOcupados = function ($diaristaId) use ($dep) {
        $dias = [];
        foreach ($dep['atendimentos']->listarPorDiarista($diaristaId) as $a) {
            if (in_array($a['status'], ['solicitado', 'aceito'], true)) $dias[chaveDia($a['inicio'])] = true;
        }
        return $dias;
    };

    /** Dias com agenda aberta, a partir de amanhã, sem pedido ou atendimento marcado. */
    $horariosLivres = function (array $d, int $limite) use ($diasOcupados, $agendaDe, $agora) {
        $ocupados = $diasOcupados($d['id']);
        $hoje = chaveDia($agora());
        $dias = $agendaDe($d);
        ksort($dias, SORT_STRING);
        $saida = [];
        foreach ($dias as $k => $j) {
            if ((string) $k <= $hoje || isset($ocupados[$k])) continue;
            $saida[] = ['data' => (string) $k, ...$j];
            if (count($saida) >= $limite) break;
        }
        return $saida;
    };

    $pacotesDoCliente = function ($clienteId) use ($dep, $agora) {
        $pacotes = $dep['pacotes']->listarPorCliente($clienteId);
        $atendimentos = $dep['atendimentos']->listarPorCliente($clienteId);
        return mapeia($pacotes, fn ($p) => situacaoDoPacote($p, $atendimentos, $agora()));
    };

    $pacoteDisponivel = function ($clienteId, $diaristaId, $duracao = null) use ($pacotesDoCliente) {
        if (!$clienteId) return null;
        $lista = filtra($pacotesDoCliente($clienteId), fn ($p) => $p['disponivel'] && $p['diaristaId'] === $diaristaId && (!$duracao || $p['duracao'] === $duracao));
        return ordenar($lista, fn ($a, $b) => ms($a['validade']) - ms($b['validade']))[0] ?? null;
    };

    $concluidosCom = fn ($diaristaId) => count(filtra($dep['atendimentos']->listarPorDiarista($diaristaId), fn ($a) => $a['status'] === 'concluido'));

    $resumo = function (array $d, int $concluidos, string $duracao, ?string $regiao = null, ?string $regiaoBuscada = null) use ($precoDe) {
        $regiaoBuscada ??= $regiao;
        $pref = $d['regioesPreferenciais'] ?? [];
        return [
            'id' => $d['id'], 'nome' => $d['nome'], 'iniciais' => $d['iniciais'],
            'nota' => mediaDasNotas($d['avaliacoes'] ?? []), 'atendimentos' => $concluidos,
            'anosExperiencia' => $d['anosExperiencia'], 'tarefas' => $d['tarefas'], 'regioes' => $d['regioes'],
            'regioesPreferenciais' => $pref, 'preferencial' => (bool) ($regiaoBuscada && in_array($regiaoBuscada, $pref, true)),
            'verificada' => !empty($d['verificacao']), 'duracao' => $duracao, 'horas' => HORAS[$duracao] ?? null,
            'totalAvulso' => $precoDe($d, $duracao, 'avulso', 0, $regiao)['totalCliente'], 'levaMateriais' => !empty($d['levaMateriais']),
        ];
    };

    /** Sugestões de substituta para um atendimento cancelado pela profissional ou com falta (RF05). */
    $sugestoesPara = function (array $a) use ($dep, $agora, $parametros, $agendaDe, $atendivel, $diasOcupados, &$casos, $resumo, $concluidosCom) {
        $c = $dep['clientes']->obter($a['clienteId']);
        $data = chaveDia($a['inicio']);
        // se o horário original já passou (falta), a substituta começa na próxima hora cheia
        $horaInicio = ms($a['inicio']) > ms($agora()) ? $a['horaInicio'] : (int) $agora()->format('G') + 1;
        $horaFim = $horaInicio + HORAS[$a['duracao']] + ($a['duracao'] === 'diaria' ? 1 : 0);
        if ($horaInicio < $parametros['janela']['inicio'] || $horaFim > $parametros['janela']['fim']) return [];
        $saida = [];
        foreach ($dep['diaristas']->listar(['regiao' => $c['regiao']]) as $d) {
            $janela = $agendaDe($d)[$data] ?? null;
            if ($d['id'] === $a['diaristaId'] || !$janela || $horaInicio < $janela['inicio'] || $horaFim > $janela['fim']) continue;
            if (!$atendivel($d['id'], $a['clienteId'])) continue;
            if (isset($diasOcupados($d['id'])[$data])) continue;
            $sim = $casos['simularReserva'](['diaristaId' => $d['id'], 'clienteId' => $c['id'], 'duracao' => $a['duracao']]);
            $escopo = escopoParaSubstituta($a, $d);
            $saida[] = [...$resumo($d, $concluidosCom($d['id']), $a['duracao']), 'horaInicio' => $horaInicio, 'horaFim' => $horaFim, 'modalidade' => $sim['modalidade'],
                'totalCliente' => $sim['modalidade'] === 'pacote' ? 0 : $sim['valores']['totalCliente'], 'faltam' => $escopo['faltam']];
        }
        return ordenar($saida, fn ($x, $y) => ($y['nota'] ?? 0) <=> ($x['nota'] ?? 0));
    };

    /** Grava a agenda e avisa quem pediu aviso se dias novos abriram (RF10). */
    $salvarAgenda = function (array $antes, array $depois) use ($dep, $agendaDe, $agora) {
        $dep['diaristas']->salvar($depois);
        if (empty($dep['interesses'])) return;
        $eraAberto = $agendaDe($antes);
        $hoje = chaveDia($agora());
        $abriu = algum(array_keys($agendaDe($depois)), fn ($k) => !isset($eraAberto[$k]) && (string) $k > $hoje);
        if (!$abriu) return;
        foreach ($dep['interesses']->listarPorDiarista($depois['id']) as $i) {
            $dep['notificador']->enviar(['para' => $i['clienteId'], 'canal' => 'whatsapp', 'texto' => "{$depois['nome']} abriu horários na agenda. Reserve pelo app."]);
            $dep['interesses']->remover($i['clienteId'], $depois['id']);
        }
    };

    /** RF08: cria os pedidos da série até o horizonte; data que não dá certo vira "pulo" com o motivo. */
    $manterRecorrencia = function (array $r) use ($dep, $agora, &$casos) {
        if (empty($r['ativa']) || empty($dep['recorrencias'])) return [];
        $hoje = chaveDia($agora());
        $existentes = [];
        foreach ($dep['atendimentos']->listarPorCliente($r['clienteId']) as $a) if (($a['recorrenciaId'] ?? null) === $r['id']) $existentes[chaveDia($a['inicio'])] = true;
        $pulados = array_flip(array_column($r['pulos'], 'data'));
        $novos = [];
        $pulos = $r['pulos'];
        foreach (datasDaRecorrencia($r, $agora()) as $data) {
            if ($data <= $hoje || isset($existentes[$data]) || isset($pulados[$data])) continue;
            try {
                $pedido = ['clienteId' => $r['clienteId'], 'diaristaId' => $r['diaristaId'], 'data' => $data, 'horaInicio' => $r['horaInicio'], 'duracao' => $r['duracao'],
                    'modalidade' => 'avulso', 'metodo' => $r['metodo'], 'observacoes' => $r['observacoes'], 'tarefas' => $r['tarefas'], 'materiais' => $r['materiais'],
                    'instrucoes' => $r['instrucoes'], 'recorrenciaId' => $r['id']];
                if (!empty($r['imovel'])) $pedido['imovel'] = $r['imovel'];
                $novos[] = $casos['solicitarReserva']($pedido);
            } catch (\Throwable $falha) {
                $pulos[] = ['data' => $data, 'motivo' => $falha->getMessage()];
                $dep['notificador']->enviar(['para' => $r['clienteId'], 'canal' => 'whatsapp',
                    'texto' => 'O atendimento recorrente de ' . implode('/', array_reverse(explode('-', $data))) . " não pôde ser marcado: {$falha->getMessage()}"]);
            }
        }
        if (count($pulos) !== count($r['pulos'])) $dep['recorrencias']->salvar([...$r, 'pulos' => $pulos]);
        return $novos;
    };

    $casos = [
        ...(!empty($dep['candidaturas']) ? criarCasosDeCadastro($dep) : []),
        ...(!empty($dep['ocorrencias']) ? criarCasosDeOperacao($dep) : []),
        ...(!empty($dep['perfis']) ? criarCasosDeAcesso($dep) : []),
        ...(!empty($dep['avaliacoes']) ? criarCasosDeAvaliacao($dep) : []),
        ...(!empty($dep['configuracao']) ? criarCasosDeParametros($dep) : []),
        ...criarCasosDeCupons($dep),
        ...(!empty($dep['medidas']) ? criarCasosDeRegulamento($dep) : []),
        ...(!empty($dep['auditoria']) ? criarCasosDeAuditoria($dep) : []),
        ...(!empty($dep['solicitacoes']) && !empty($dep['perfis']) ? criarCasosDeTitular($dep) : []),
        ...criarCasosDeFinanceiro($dep),
        ...(!empty($dep['mensagens']) ? criarCasosDeMensagens($dep) : []),
        ...(!empty($dep['respostasDeAjuda']) && !empty($dep['duvidas']) ? criarCasosDeAjuda($dep) : []),
        ...(!empty($dep['indicacoesProfissionais']) && !empty($dep['codigosDeIndicacao']) ? criarCasosDeIndicacaoProfissional($dep) : []),
    ];

    $casos['buscarProfissionais'] = function (array $f = []) use ($dep, $agora, $regiaoDe, $atendivel, $agendaDe, $diasOcupados, $resumo, $concluidosCom) {
        $lista = $dep['diaristas']->listar(['regiao' => $f['regiao'] ?? null]);
        $regiaoDoPreco = $regiaoDe(['clienteId' => $f['clienteId'] ?? null, 'regiao' => $f['regiao'] ?? null]);
        $duracoes = !empty($f['duracao']) && $f['duracao'] !== 'todas' ? [$f['duracao']] : ['diaria', 'meiaDiaria'];
        $saida = [];
        foreach ($lista as $d) {
            $duracao = $duracoes[0];
            if (pausadoEm($d, chaveDia($agora()))) continue; // perfil pausado não aparece na busca
            if (!$atendivel($d['id'], $f['clienteId'] ?? null)) continue;
            if (!empty($f['data'])) {
                $janela = $agendaDe($d)[$f['data']] ?? null;
                if (!$janela || isset($diasOcupados($d['id'])[$f['data']])) continue;
                $duracao = null;
                foreach ($duracoes as $du) {
                    if ($janela['fim'] - $janela['inicio'] >= (HORAS[$du] ?? INF) + ($du === 'diaria' ? 1 : 0)) { $duracao = $du; break; }
                }
                if (!$duracao) continue;
            }
            $saida[] = $resumo($d, $concluidosCom($d['id']), $duracao, $regiaoDoPreco, $f['regiao'] ?? null);
        }
        return filtrarBusca($saida, $f);
    };

    $casos['obterPerfil'] = function ($diaristaId, $duracao = 'diaria', $onde = []) use ($dep, $regiaoDe, $resumo, $concluidosCom, $precoDe, $parametros, $horariosLivres) {
        $duracao ??= 'diaria';
        $d = $dep['diaristas']->obter($diaristaId);
        if (!$d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
        $regiao = $regiaoDe((array) ($onde ?? []));
        return [
            ...$resumo($d, $concluidosCom($d['id']), $duracao, $regiao), 'regiaoDoPreco' => $regiao,
            'naoFaz' => $d['naoFaz'], 'verificacao' => $d['verificacao'], 'avaliacoes' => $d['avaliacoes'], 'levaMateriais' => !empty($d['levaMateriais']),
            'avulso' => $precoDe($d, $duracao, 'avulso', 0, $regiao),
            'pacote' => [...$precoDe($d, $duracao, 'pacote', 0, $regiao), 'quantidade' => $parametros['pacote']['quantidade'],
                'validadeMeses' => $parametros['pacote']['validadeMeses'], 'desconto' => $d['precos']['descontoPacote'] ?? 0],
            'proximosHorarios' => $horariosLivres($d, 6),
        ];
    };

    $casos['simularReserva'] = function (array $p) use ($dep, $agora, $pacoteDisponivel, $parametros, $regiaoDe, $precoDe) {
        $diaristaId = $p['diaristaId'] ?? null;
        $clienteId = $p['clienteId'] ?? null;
        $duracao = $p['duracao'] ?? 'diaria';
        $d = $dep['diaristas']->obter($diaristaId);
        if (!$d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
        $pacote = $pacoteDisponivel($clienteId, $diaristaId, $duracao);
        if ($pacote) {
            // atendimento pelo pacote: preço e política travados na compra, já pago; cupom não se aplica
            return ['modalidade' => 'pacote', 'pacoteAtivo' => $pacote, 'valores' => $pacote['unitario'],
                'politicaCancelamento' => $pacote['politicaCancelamento'] ?? $parametros['cancelamento']];
        }
        $desconto = 0;
        $cupomCodigo = !empty($p['codigoCupom']) ? normalizarCodigo($p['codigoCupom']) : null;
        if ($cupomCodigo) {
            $desconto = validarUsoDoCupom($dep['cupons']->obter($cupomCodigo), ['clienteId' => $clienteId, 'agora' => $agora(),
                'doCliente' => $clienteId ? $dep['atendimentos']->listarPorCliente($clienteId) : [], 'todos' => $dep['atendimentos']->listarTodos()]);
        }
        $regiao = $regiaoDe(['clienteId' => $clienteId]);
        return ['modalidade' => 'avulso', 'pacoteAtivo' => null, 'valores' => $precoDe($d, $duracao, 'avulso', $desconto, $regiao),
            'politicaCancelamento' => $parametros['cancelamento'], 'cupomCodigo' => $desconto ? $cupomCodigo : null];
    };

    $casos['solicitarReserva'] = function (array $p) use ($dep, $agora, $parametros, $restricaoDe, $atendivel, $agendaDe, &$casos) {
        $d = $dep['diaristas']->obter($p['diaristaId'] ?? null);
        $c = $dep['clientes']->obter($p['clienteId'] ?? null);
        if (!$d || !$c) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Cadastro não encontrado.');
        if ($restricaoDe('cliente', $c['id'])) throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Sua conta está com uma medida em vigor e não pode fazer pedidos agora. Veja os detalhes no app.');
        if (!$atendivel($d['id'], $c['id'])) throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
        $duracao = $p['duracao'] ?? null;
        $horaInicio = $p['horaInicio'] ?? null;
        $horaFim = (is_numeric($horaInicio) ? $horaInicio : 0) + (HORAS[$duracao] ?? NAN) + ($duracao === 'diaria' ? 1 : 0); // 1h de intervalo na diária
        verificarJanela($horaInicio, is_nan((float) $horaFim) ? null : $horaFim, $parametros);
        $janela = $agendaDe($d)[$p['data'] ?? ''] ?? null;
        if (!$janela || $horaInicio < $janela['inicio'] || $horaFim > $janela['fim']) {
            throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
        }
        $daDupla = filtra($dep['atendimentos']->listarPorCliente($c['id']), fn ($a) => $a['diaristaId'] === $d['id'] && in_array($a['status'], STATUS_ATIVOS, true));
        $inicio = deChave($p['data'], (int) $horaInicio);
        verificarLimiteSemanal($inicio, array_column($daDupla, 'inicio'), $parametros);
        $ocupado = algum($dep['atendimentos']->listarPorDiarista($d['id']), fn ($a) => chaveDia($a['inicio']) === $p['data'] && in_array($a['status'], ['solicitado', 'aceito'], true));
        if ($ocupado) throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional já tem um pedido nesse dia.');

        // RF02: como é o imóvel (lembrado do último pedido) e o que precisa ser feito; RF01: onde, à parte
        $imovel = novoImovel($p['imovel'] ?? $c['imovel'] ?? []);
        $escopo = novoEscopo(['tarefas' => $p['tarefas'] ?? $d['tarefas'], 'materiais' => $p['materiais'] ?? null], $d);
        $local = novoLocal(['endereco' => $c['endereco'], 'instrucoes' => $p['instrucoes'] ?? '']);
        $sim = $casos['simularReserva'](['diaristaId' => $d['id'], 'clienteId' => $c['id'], 'duracao' => $duracao, 'codigoCupom' => $p['codigoCupom'] ?? null]);
        if (($p['modalidade'] ?? null) === 'pacote' && $sim['modalidade'] !== 'pacote') {
            throw new RegraDeNegocioViolada('SEM_PACOTE', 'Você não tem pacote com saldo com esta profissional para esta duração. Compre o pacote antes de agendar por ele.');
        }
        $dados = [
            'id' => $dep['ids']->novo(), 'clienteId' => $c['id'], 'diaristaId' => $d['id'], 'inicio' => $inicio, 'horaInicio' => $horaInicio, 'horaFim' => $horaFim,
            'duracao' => $duracao, 'modalidade' => $sim['modalidade'], 'valores' => $sim['valores'], 'metodo' => $sim['pacoteAtivo']['metodo'] ?? ($p['metodo'] ?? null),
            'observacoes' => corta(texto($p['observacoes'] ?? ''), 0, 500), 'codigoConfirmacao' => $dep['ids']->codigo(),
            'pacoteId' => $sim['pacoteAtivo']['id'] ?? null,
            'politicaCancelamento' => $sim['politicaCancelamento'], 'taxaCancelamento' => 0,
            'imovel' => $imovel, 'tarefas' => $escopo['tarefas'], 'materiais' => $escopo['materiais'], 'repasse' => null,
            'cupomCodigo' => $sim['cupomCodigo'] ?? null, 'criadoEm' => $agora(), 'recorrenciaId' => $p['recorrenciaId'] ?? null,
        ];
        if (isset($sim['pacoteAtivo']['autorizacao'])) $dados['autorizacao'] = $sim['pacoteAtivo']['autorizacao'];
        $atendimento = novoAtendimento($dados);
        $dep['atendimentos']->salvar($atendimento);
        $dep['locais']->salvar($atendimento['id'], $local);
        if (!empty($p['imovel'])) $dep['clientes']->salvar([...$c, 'imovel' => $imovel]);
        $dep['notificador']->enviar(['para' => $d['id'], 'canal' => 'whatsapp', 'texto' => "Novo pedido de {$c['nome']} para {$p['data']}."]);
        return $atendimento;
    };

    /** A cobrança só acontece depois do aceite da diarista. */
    $casos['responderPedido'] = function (array $p) use ($dep, $restricaoDe) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        if (!$a || $a['diaristaId'] !== ($p['diaristaId'] ?? null)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pedido não encontrado.');
        $aceitar = !empty($p['aceitar']);
        if ($aceitar && $restricaoDe('diarista', $p['diaristaId'])) {
            throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Seu cadastro está com uma medida em vigor e não pode aceitar pedidos agora.');
        }
        if (!$aceitar) {
            $recusado = mudarStatus($a, 'recusado');
            // remarcação recusada: a cobrança já autorizada volta inteira (no pacote, volta ao saldo)
            if (!empty($a['autorizacao']) && empty($a['pacoteId'])) $dep['pagamento']->estornar(['autorizacao' => $a['autorizacao'], 'valor' => $a['valores']['totalCliente'], 'motivo' => "recusa:{$a['id']}"]);
            $dep['atendimentos']->salvar($recusado);
            $dep['notificador']->enviar(['para' => $a['clienteId'], 'canal' => 'whatsapp', 'texto' => 'A profissional não pode atender nessa data.']);
            return $recusado;
        }
        // pacote (já pago) ou remarcação (já autorizada): não cobra de novo
        $autorizacao = $a['autorizacao'] ?? $dep['pagamento']->autorizar(['atendimentoId' => $a['id'], 'valor' => $a['valores']['totalCliente'], 'metodo' => $a['metodo'] ?? null])['autorizacao'];
        $aceito = [...mudarStatus($a, 'aceito'), 'autorizacao' => $autorizacao];
        $dep['atendimentos']->salvar($aceito);
        $dep['notificador']->enviar(['para' => $a['clienteId'], 'canal' => 'whatsapp', 'texto' => 'Pedido aceito.']);
        return $aceito;
    };

    $casos['confirmarChegada'] = function (array $p) use ($dep) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        $atualizado = confirmarChegada($a, $p['codigo'] ?? null);
        $dep['atendimentos']->salvar($atualizado);
        return $atualizado;
    };

    /** A profissional marca a conclusão; o cliente tem o prazo para confirmar ou contestar (RF03). */
    $casos['concluirAtendimento'] = function (array $p) use ($dep, $agora, $horasParaContestar) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        if (!$a) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
        $concluido = concluirPelaDiarista($a, $agora(), $horasParaContestar);
        $dep['atendimentos']->salvar($concluido);
        $dep['notificador']->enviar(['para' => $a['clienteId'], 'canal' => 'whatsapp',
            'texto' => "A profissional marcou o atendimento como concluído. Confirme ou conte o que aconteceu em até {$horasParaContestar} horas."]);
        return $concluido;
    };

    $casos['conclusoesParaConfirmar'] = function (array $p) use ($dep, $agora, $nomeDe) {
        $lista = comRepassesEmDia($dep, $dep['atendimentos']->listarPorCliente($p['clienteId'] ?? null));
        $saida = [];
        foreach (ordenar(filtra($lista, fn ($x) => prazoDeContestacaoAberto($x, $agora())), fn ($x, $y) => ms($x['inicio']) - ms($y['inicio'])) as $a) {
            $saida[] = ['id' => $a['id'], 'inicio' => $a['inicio'], 'horaInicio' => $a['horaInicio'], 'horaFim' => $a['horaFim'], 'concluidoEm' => $a['concluidoEm'] ?? null,
                'liberarEm' => $a['repasse']['liberarEm'], 'com' => $nomeDe('diaristas', $a['diaristaId']), 'tarefas' => $a['tarefas'] ?? []];
        }
        return $saida;
    };

    $casos['confirmarConclusao'] = function (array $p) use ($dep, $agora, $doCliente) {
        $a = $doCliente($p['atendimentoId'] ?? null, $p['clienteId'] ?? null);
        $confirmado = confirmarConclusao($a, $agora());
        pagarRepasse($dep, $a);
        $dep['atendimentos']->salvar($confirmado);
        return $confirmado;
    };

    /** Contestação: vira ocorrência e segura o repasse até a operação decidir. */
    $casos['contestarConclusao'] = function (array $p) use ($dep, $agora, $doCliente) {
        if (empty($dep['ocorrencias'])) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Contestação indisponível.');
        $a = $doCliente($p['atendimentoId'] ?? null, $p['clienteId'] ?? null);
        $agoraJa = $agora();
        $contestado = contestarConclusao($a, $agoraJa);
        $tipo = $p['tipo'] ?? 'qualidade';
        if ($tipo === 'falta_diarista') throw new RegraDeNegocioViolada('TIPO', 'A chegada da profissional foi confirmada com o seu código. Escolha outro motivo.');
        $o = novaOcorrencia(['id' => $dep['ids']->novo(), 'atendimentoId' => $a['id'], 'tipo' => $tipo, 'gravidade' => 'moderada', 'abertoPor' => 'cliente',
            'descricao' => $p['descricao'] ?? '', 'abertaEm' => $agoraJa, 'contestacao' => true]);
        $dep['ocorrencias']->salvar($o);
        $dep['atendimentos']->salvar($contestado);
        $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Conclusão contestada no atendimento {$a['id']}: repasse em análise."]);
        $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'O cliente relatou um problema no atendimento. O repasse fica em análise até a operação ouvir vocês.']);
        return ['atendimento' => $contestado, 'ocorrencia' => $o];
    };

    /** Libera os repasses com prazo vencido. */
    $casos['liberarRepassesVencidos'] = function () use ($dep) {
        $antes = $dep['atendimentos']->listarTodos();
        $depois = comRepassesEmDia($dep, $antes);
        $ids = [];
        foreach ($depois as $i => $a) if ($a !== $antes[$i]) $ids[] = $a['id'];
        return $ids;
    };

    /** O que acontece se o cliente cancelar agora (sem cancelar). */
    $casos['simularCancelamento'] = function (array $p) use ($dep, $agora, $parametros) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        if (!$a || $a['clienteId'] !== ($p['clienteId'] ?? null)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Reserva não encontrada.');
        if (!in_array($a['status'], ['solicitado', 'aceito'], true)) throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'Esta reserva não pode mais ser cancelada.');
        $calc = $a['status'] === 'solicitado'
            ? ['gratuito' => true, 'reembolsoCliente' => $a['valores']['totalCliente'], 'devidoDiarista' => 0]
            : calcularCancelamentoPeloCliente(['inicio' => $a['inicio'], 'totalCliente' => $a['valores']['totalCliente'], 'recebeDiarista' => $a['valores']['recebeDiarista'],
                'politicaCancelamento' => $a['politicaCancelamento'] ?? null], $agora(), $parametros);
        // pelo pacote, o cancelamento sem custo devolve o atendimento ao saldo, não dinheiro
        return !empty($a['pacoteId']) && $calc['gratuito'] ? [...$calc, 'reembolsoCliente' => 0, 'voltaAoPacote' => true] : [...$calc, 'voltaAoPacote' => false];
    };

    $casos['remarcarAtendimento'] = function (array $p) use ($dep, $agora, $parametros, $agendaDe, $diasOcupados) {
        $a = $dep['atendimentos']->obter($p['atendimentoId'] ?? null);
        $clienteId = $p['clienteId'] ?? null;
        if (!$a || $a['clienteId'] !== $clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Reserva não encontrada.');
        $d = $dep['diaristas']->obter($a['diaristaId']);
        $data = $p['data'] ?? '';
        $horaInicio = $p['horaInicio'] ?? null;
        $horaFim = (is_numeric($horaInicio) ? $horaInicio : 0) + HORAS[$a['duracao']] + ($a['duracao'] === 'diaria' ? 1 : 0);
        verificarJanela($horaInicio, $horaFim, $parametros);
        $janela = $agendaDe($d)[$data] ?? null;
        if (!$janela || $horaInicio < $janela['inicio'] || $horaFim > $janela['fim']) {
            throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
        }
        if (isset($diasOcupados($d['id'])[$data]) && chaveDia($a['inicio']) !== $data) {
            throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional já tem um pedido nesse dia.');
        }
        $novoInicio = deChave($data, (int) $horaInicio);
        $daDupla = filtra($dep['atendimentos']->listarPorCliente($clienteId), fn ($x) => $x['id'] !== $a['id'] && $x['diaristaId'] === $d['id'] && in_array($x['status'], STATUS_ATIVOS, true));
        verificarLimiteSemanal($novoInicio, array_column($daDupla, 'inicio'), $parametros);
        $remarcado = remarcarAtendimento($a, ['inicio' => $novoInicio, 'horaInicio' => $horaInicio, 'horaFim' => $horaFim, 'agora' => $agora()]);
        $dep['atendimentos']->salvar($remarcado);
        $dep['notificador']->enviar(['para' => $d['id'], 'canal' => 'whatsapp', 'texto' => "Pedido remarcado para {$data}. Confirme se pode atender."]);
        return $remarcado;
    };

    /** Atendimentos recentes e próximos de quem pede ajuda (cliente ou diarista). */
    $casos['meusAtendimentos'] = function (array $p) use ($dep, $agora, $nomeDe) {
        $clienteId = $p['clienteId'] ?? null;
        $lista = $clienteId ? $dep['atendimentos']->listarPorCliente($clienteId) : $dep['atendimentos']->listarPorDiarista($p['diaristaId'] ?? null);
        $limite = ms(deChave(chaveDia($agora()))) - 30 * 864e5;
        $saida = [];
        foreach (ordenar(filtra($lista, fn ($x) => ms($x['inicio']) >= $limite && $x['status'] !== 'recusado'), fn ($x, $y) => ms($y['inicio']) - ms($x['inicio'])) as $a) {
            $com = $clienteId ? $nomeDe('diaristas', $a['diaristaId']) : $nomeDe('clientes', $a['clienteId']);
            $saida[] = ['id' => $a['id'], 'inicio' => $a['inicio'], 'horaInicio' => $a['horaInicio'], 'horaFim' => $a['horaFim'], 'status' => $a['status'], 'com' => $com];
        }
        return $saida;
    };

    $casos['cancelarPeloCliente'] = function (array $p) use ($dep, $agora, $acertarCancelamento, &$casos) {
        $calc = $casos['simularCancelamento'](['atendimentoId' => $p['atendimentoId'] ?? null, 'clienteId' => $p['clienteId'] ?? null]);
        $a = $dep['atendimentos']->obter($p['atendimentoId']);
        $cancelado = [...canceladoPeloCliente($a, $agora(), !$calc['gratuito']), 'taxaCancelamento' => $calc['devidoDiarista']];
        $acertarCancelamento($a, $calc['reembolsoCliente'], $calc['devidoDiarista'], 'cancelamento');
        $dep['atendimentos']->salvar($cancelado);
        $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'Um atendimento foi cancelado pelo cliente.']);
        return [...$cancelado, ...$calc];
    };

    /** A profissional desiste de um atendimento aceito: o cliente recebe tudo de volta (RF04). */
    $casos['cancelarPelaDiarista'] = function (array $p) use ($dep, $agora, $parametros, $daDiarista, $acertarCancelamento) {
        $a = $daDiarista($p['atendimentoId'] ?? null, $p['diaristaId'] ?? null);
        $cancelado = cancelarPelaDiarista($a, $agora(), $p['motivo'] ?? null, $parametros);
        $acertarCancelamento($a, !empty($a['pacoteId']) ? 0 : $a['valores']['totalCliente'], 0, 'cancelamento-profissional');
        $dep['atendimentos']->salvar($cancelado);
        $nome = ($dep['diaristas']->obter($a['diaristaId']))['nome'] ?? 'A profissional';
        $data = implode('/', array_reverse(explode('-', chaveDia($a['inicio']))));
        $dep['notificador']->enviar(['para' => $a['clienteId'], 'canal' => 'whatsapp',
            'texto' => "{$nome} cancelou o atendimento de {$data}. " . (!empty($a['pacoteId']) ? 'O atendimento volta para o saldo do seu pacote.' : 'Você recebe tudo de volta.') . ' No app, veja quem está livre no mesmo dia.']);
        if ($cancelado['cancelamento']['tardio']) {
            $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Cancelamento da profissional com menos de {$parametros['cancelamento']['horasGratuitas']}h: atendimento {$a['id']}."]);
        }
        return $cancelado;
    };

    /** O cliente registra que a profissional não veio: reembolso integral e falta registrada (RF04). */
    $casos['registrarFaltaDaDiarista'] = function (array $p) use ($dep, $agora, $doCliente, $acertarCancelamento) {
        $a = $doCliente($p['atendimentoId'] ?? null, $p['clienteId'] ?? null);
        $agoraJa = $agora();
        $cancelado = registrarFalta($a, $agoraJa);
        $reembolso = !empty($a['pacoteId']) ? 0 : $a['valores']['totalCliente'];
        $acertarCancelamento($a, $reembolso, 0, 'falta-profissional');
        $dep['atendimentos']->salvar($cancelado);
        if (!empty($dep['ocorrencias'])) {
            $o = novaOcorrencia(['id' => $dep['ids']->novo(), 'atendimentoId' => $a['id'], 'tipo' => 'falta_diarista', 'gravidade' => 'moderada', 'abertoPor' => 'cliente',
                'descricao' => 'A profissional não compareceu (registrado pelo cliente no app).', 'abertaEm' => $agoraJa]);
            $dep['ocorrencias']->salvar(resolverOcorrencia($o, ['agora' => $agoraJa, 'totalPago' => $a['valores']['totalCliente'], 'reembolso' => $reembolso,
                'resolucao' => !empty($a['pacoteId']) ? 'Automático: o atendimento voltou ao saldo do pacote.' : 'Automático: reembolso integral ao cliente.']));
        }
        $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'O cliente registrou que você não compareceu ao atendimento de hoje. Se não foi isso, fale com a operação.']);
        $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Falta da profissional registrada no atendimento {$a['id']}."]);
        return $cancelado;
    };

    /** A profissional registra que ninguém abriu: ela recebe a parte da política; o resto volta ao cliente (RF04). */
    $casos['registrarAusenciaDoCliente'] = function (array $p) use ($dep, $agora, $parametros, $daDiarista, $acertarCancelamento) {
        $a = $daDiarista($p['atendimentoId'] ?? null, $p['diaristaId'] ?? null);
        $cancelado = registrarAusencia($a, $agora(), $parametros);
        $acertarCancelamento($a, $a['valores']['totalCliente'] - $cancelado['taxaCancelamento'], $cancelado['taxaCancelamento'], 'ausencia-cliente');
        $dep['atendimentos']->salvar($cancelado);
        $dep['notificador']->enviar(['para' => $a['clienteId'], 'canal' => 'whatsapp',
            'texto' => 'A profissional chegou e registrou que não havia ninguém no local. Ela recebe parte do valor; o resto volta para você. Se não foi isso, peça ajuda no app.']);
        $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Ausência do cliente registrada no atendimento {$a['id']}."]);
        return $cancelado;
    };

    /** Atendimentos cancelados pela profissional (ou com falta) com sugestões de substituta (RF05). */
    $casos['substituicoesPendentes'] = function (array $p) use ($dep, $agora, $nomeDe, $sugestoesPara) {
        $saida = [];
        foreach (filtra($dep['atendimentos']->listarPorCliente($p['clienteId'] ?? null), fn ($x) => substituicaoAberta($x, $agora())) as $a) {
            $saida[] = ['id' => $a['id'], 'inicio' => $a['inicio'], 'horaInicio' => $a['horaInicio'], 'horaFim' => $a['horaFim'], 'duracao' => $a['duracao'],
                'motivo' => CANCELADO_POR[$a['cancelamento']['por']] ?? null, 'com' => $nomeDe('diaristas', $a['diaristaId']),
                'pacote' => !empty($a['pacoteId']), 'sugestoes' => $sugestoesPara($a)];
        }
        return $saida;
    };

    /** O cliente escolhe a substituta: vira um pedido novo, que ela precisa aceitar (RF05). */
    $casos['pedirSubstituta'] = function (array $p) use ($dep, $agora, $doCliente, $sugestoesPara, &$casos) {
        $clienteId = $p['clienteId'] ?? null;
        $diaristaId = $p['diaristaId'] ?? null;
        $a = $doCliente($p['atendimentoId'] ?? null, $clienteId);
        if (!substituicaoAberta($a, $agora())) throw new RegraDeNegocioViolada('SEM_SUBSTITUICAO', 'Não há substituição pendente para este atendimento.');
        $sugestao = \App\Dominio\encontra($sugestoesPara($a), fn ($x) => $x['id'] === $diaristaId);
        if (!$sugestao) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Esta profissional não está mais livre nesse horário.');
        $d = $dep['diaristas']->obter($diaristaId);
        $escopo = escopoParaSubstituta($a, $d);
        $local = $dep['locais']->obter($a['id']);
        $pedido = ['clienteId' => $clienteId, 'diaristaId' => $diaristaId, 'data' => chaveDia($a['inicio']), 'horaInicio' => $sugestao['horaInicio'], 'duracao' => $a['duracao'],
            'modalidade' => 'avulso', 'metodo' => $a['metodo'] ?? null, 'observacoes' => $a['observacoes'] ?? '', 'tarefas' => $escopo['tarefas'], 'materiais' => $escopo['materiais'],
            'instrucoes' => $local['instrucoes'] ?? ''];
        if (!empty($a['imovel'])) $pedido['imovel'] = $a['imovel'];
        $novo = $casos['solicitarReserva']($pedido);
        $dep['atendimentos']->salvar([...$a, 'substitutoId' => $novo['id']]);
        return $novo;
    };

    $casos['recusarSubstituicao'] = function (array $p) use ($dep, $agora, $doCliente) {
        $a = $doCliente($p['atendimentoId'] ?? null, $p['clienteId'] ?? null);
        if (!substituicaoAberta($a, $agora())) throw new RegraDeNegocioViolada('SEM_SUBSTITUICAO', 'Não há substituição pendente para este atendimento.');
        $dep['atendimentos']->salvar([...$a, 'substituicaoRecusada' => true]);
        return ['ok' => true];
    };

    /** Compra explícita do pacote: paga de uma vez, preço travado, validade a partir de hoje. */
    $casos['comprarPacote'] = function (array $p) use ($dep, $agora, $parametros, $restricaoDe, $atendivel, $pacoteDisponivel) {
        $clienteId = $p['clienteId'] ?? null;
        $diaristaId = $p['diaristaId'] ?? null;
        $duracao = $p['duracao'] ?? 'diaria';
        $c = $dep['clientes']->obter($clienteId);
        $d = $dep['diaristas']->obter($diaristaId);
        if (!$c || !$d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Cadastro não encontrado.');
        if ($restricaoDe('cliente', $clienteId)) throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Sua conta está com uma medida em vigor e não pode fazer compras agora.');
        if (!$atendivel($diaristaId, $clienteId)) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Esta profissional não está disponível para pacotes agora.');
        if ($pacoteDisponivel($clienteId, $diaristaId, $duracao)) {
            throw new RegraDeNegocioViolada('PACOTE_ATIVO', 'Você já tem um pacote com saldo com esta profissional. Use esse antes de comprar outro.');
        }
        $pacote = novoPacote(['id' => $dep['ids']->novo(), 'clienteId' => $clienteId, 'diaristaId' => $diaristaId, 'duracao' => $duracao, 'precos' => $d['precos'],
            'regiao' => $c['regiao'] ?? null, 'metodo' => $p['metodo'] ?? 'pix', 'agora' => $agora()], $parametros);
        $autorizacao = $dep['pagamento']->autorizar(['pacoteId' => $pacote['id'], 'valor' => $pacote['totalPago'], 'metodo' => $pacote['metodo']])['autorizacao'];
        $comprado = [...$pacote, 'autorizacao' => $autorizacao];
        $dep['pacotes']->salvar($comprado);
        $dep['notificador']->enviar(['para' => $d['id'], 'canal' => 'whatsapp', 'texto' => "{$c['nome']} comprou um pacote de {$pacote['total']} atendimentos com você."]);
        return situacaoDoPacote($comprado, [], $agora());
    };

    $casos['meusPacotes'] = function (array $p) use ($pacotesDoCliente, $nomeDe) {
        $saida = mapeia($pacotesDoCliente($p['clienteId'] ?? null), fn ($x) => [...$x, 'diaristaNome' => $nomeDe('diaristas', $x['diaristaId'])]);
        $peso = fn ($x) => $x['status'] === 'ativo' && !$x['vencido'] ? 0 : ($x['status'] === 'ativo' ? 1 : 2);
        return ordenar($saida, fn ($a, $b) => ($peso($a) - $peso($b)) ?: (ms($b['compradoEm']) - ms($a['compradoEm'])));
    };

    /** Encerra e devolve o saldo; em até 7 dias sem uso, é a desistência (tudo volta). */
    $casos['encerrarPacote'] = function (array $p) use ($dep, $agora, $pacotesDoCliente) {
        $pac = \App\Dominio\encontra($pacotesDoCliente($p['clienteId'] ?? null), fn ($x) => $x['id'] === ($p['pacoteId'] ?? null));
        if (!$pac) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pacote não encontrado.');
        $encerrado = encerrarPacote($pac, $agora());
        $dep['pagamento']->estornar(['autorizacao' => $pac['autorizacao'], 'valor' => $encerrado['reembolso'], 'motivo' => ($pac['desistencia'] ? 'desistencia' : 'saldo') . "-pacote:{$pac['id']}"]);
        $dep['pacotes']->salvar($encerrado);
        return [...$encerrado, 'desistencia' => $pac['desistencia']];
    };

    $casos['minhasDiaristas'] = function ($clienteId) use ($dep, $agora, $pacoteDisponivel, $horariosLivres) {
        $lista = $dep['atendimentos']->listarPorCliente($clienteId);
        $hoje = ms(deChave(chaveDia($agora())));
        $porDiarista = [];
        foreach ($lista as $a) $porDiarista[$a['diaristaId']][] = $a;
        $avisos = !empty($dep['interesses']) ? array_flip(array_column($dep['interesses']->doCliente($clienteId), 'diaristaId')) : [];
        $saida = [];
        foreach ($porDiarista as $id => $ats) {
            $id = (string) $id;
            $d = $dep['diaristas']->obter($id);
            $concluidos = ordenar(filtra($ats, fn ($a) => $a['status'] === 'concluido'), fn ($x, $y) => ms($y['inicio']) - ms($x['inicio']));
            $seguinte = ordenar(filtra($ats, fn ($a) => in_array($a['status'], ['solicitado', 'aceito'], true) && ms($a['inicio']) >= $hoje), fn ($x, $y) => ms($x['inicio']) - ms($y['inicio']))[0] ?? null;
            $proximo = $seguinte ? [...$seguinte, 'local' => $dep['locais']->obter($seguinte['id']), 'instrucoesEditaveis' => instrucoesEditaveis($seguinte)] : null;
            $saida[] = ['diarista' => ['id' => $d['id'], 'nome' => $d['nome'], 'iniciais' => $d['iniciais']], 'vezes' => count($concluidos),
                'ultima' => $concluidos[0]['inicio'] ?? null, 'proximo' => $proximo, 'pacote' => $pacoteDisponivel($clienteId, $id),
                'proximosLivres' => $horariosLivres($d, 2), 'avisoDeAgenda' => isset($avisos[$id])];
        }
        return ordenar($saida, fn ($x, $y) => $y['vezes'] - $x['vezes']);
    };

    $casos['painelDiarista'] = function ($diaristaId) use ($dep, $agora, $parametros, $manterRecorrencia, $agendaDe, $precoDe, $horasParaContestar) {
        $d = $dep['diaristas']->obter($diaristaId);
        $series = !empty($dep['recorrencias']) ? filtra($dep['recorrencias']->listarAtivas(), fn ($r) => $r['diaristaId'] === $diaristaId) : [];
        foreach ($series as $r) $manterRecorrencia($r);
        $frequenciaDa = [];
        foreach ($series as $r) $frequenciaDa[$r['id']] = FREQUENCIAS[$r['frequencia']] ?? null;
        $ats = comRepassesEmDia($dep, $dep['atendimentos']->listarPorDiarista($diaristaId));
        $agoraJa = $agora();
        $clientes = [];
        foreach ($ats as $a) if (!array_key_exists($a['clienteId'], $clientes)) $clientes[$a['clienteId']] = $dep['clientes']->obter($a['clienteId']);
        // RF13: antes de aceitar, a profissional vê a média das avaliações e quantos atendimentos o cliente já teve
        $reputacao = [];
        foreach (array_keys($clientes) as $id) {
            $id = (string) $id;
            $notas = !empty($dep['avaliacoes']) ? $dep['avaliacoes']->notasDoCliente($id) : [];
            $feitos = count(filtra($dep['atendimentos']->listarPorCliente($id), fn ($a) => $a['status'] === 'concluido'));
            $reputacao[$id] = ['media' => $notas ? arred(array_sum($notas) / count($notas) * 10) / 10 : null, 'avaliacoes' => count($notas), 'atendimentos' => $feitos];
        }
        $comNome = fn ($a) => [...$a, 'clienteNome' => $clientes[$a['clienteId']]['nome'] ?? 'Cliente', 'clienteRegiao' => $clientes[$a['clienteId']]['regiao'] ?? '',
            'clienteReputacao' => $reputacao[$a['clienteId']] ?? null];
        // RF01: endereço e instruções só depois do aceite e até o fim do dia do atendimento
        $locais = [];
        foreach (filtra($ats, fn ($x) => localVisivelParaDiarista($x, $agoraJa)) as $a) $locais[$a['id']] = $dep['locais']->obter($a['id']);
        $comLocal = fn ($a) => [...$comNome($a), 'local' => $locais[$a['id']] ?? null];
        $doMes = fn ($data) => $data && dt($data)->format('Y-m') === $agoraJa->format('Y-m');
        $liberados = ordenar(filtra($ats, fn ($a) => ($a['repasse']['status'] ?? null) === 'liberado'), fn ($x, $y) => ms($y['repasse']['decididoEm']) - ms($x['repasse']['decididoEm']));
        $noMes = filtra($liberados, fn ($a) => $doMes($a['repasse']['decididoEm']));
        $porInicio = fn ($x, $y) => ms($x['inicio']) - ms($y['inicio']);
        return [
            'diarista' => $d,
            'preferenciaisMaximo' => ($parametros['regioes'] ?? parametrosPadrao()['regioes'])['preferenciaisMaximo'],
            'pendentes' => mapeia(ordenar(filtra($ats, fn ($a) => $a['status'] === 'solicitado'), $porInicio),
                fn ($a) => [...$comNome($a), 'serie' => !empty($a['recorrenciaId']) ? ($frequenciaDa[$a['recorrenciaId']] ?? 'Recorrente') : null]),
            'agenda' => \App\Dominio\objeto($agendaDe($d)),
            'agendados' => mapeia(ordenar(filtra($ats, fn ($a) => $a['status'] === 'aceito'), $porInicio), $comLocal),
            'emAndamento' => mapeia(ordenar(filtra($ats, fn ($a) => $a['status'] === 'em_andamento'), $porInicio), $comLocal),
            'recebidoNoMes' => array_sum(array_map(fn ($a) => $a['valores']['recebeDiarista'], $noMes)),
            'atendimentosNoMes' => count($noMes),
            'ultimosRecebimentos' => mapeia(array_slice($liberados, 0, 5), $comNome),
            'aLiberar' => mapeia(ordenar(filtra($ats, fn ($a) => ($a['repasse']['status'] ?? null) === 'aguardando'), fn ($x, $y) => ms($x['repasse']['liberarEm']) - ms($y['repasse']['liberarEm'])), $comNome),
            'emAnalise' => mapeia(filtra($ats, fn ($a) => ($a['repasse']['status'] ?? null) === 'contestado'), $comNome),
            'simulacao' => ['avulso' => $precoDe($d, 'diaria', 'avulso'), 'pacote' => $precoDe($d, 'diaria', 'pacote')],
            'piso' => $parametros['piso'], 'janela' => $parametros['janela'], 'comissao' => $parametros['comissao'],
            'pacote' => ['quantidade' => $parametros['pacote']['quantidade'], 'descontoMaximo' => $parametros['pacote']['descontoMaximo']],
            'horasParaContestar' => $horasParaContestar,
        ];
    };

    /** RF13: a profissional bloqueia um cliente com quem já teve pedido, sem justificar. */
    $casos['bloquearCliente'] = function (array $p) use ($dep, $agora, &$casos) {
        $diaristaId = $p['diaristaId'] ?? null;
        $clienteId = $p['clienteId'] ?? null;
        $doCliente = filtra($dep['atendimentos']->listarPorDiarista($diaristaId), fn ($a) => $a['clienteId'] === $clienteId);
        if (!$doCliente) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cliente não encontrado nos seus pedidos.');
        $dep['bloqueios']->salvar(['diaristaId' => $diaristaId, 'clienteId' => $clienteId, 'criadoEm' => $agora()]);
        foreach (filtra($doCliente, fn ($x) => $x['status'] === 'solicitado') as $a) $casos['responderPedido'](['atendimentoId' => $a['id'], 'diaristaId' => $diaristaId, 'aceitar' => false]);
        return ['bloqueado' => true, 'mantidos' => count(filtra($doCliente, fn ($x) => $x['status'] === 'aceito'))];
    };

    $casos['desbloquearCliente'] = function (array $p) use ($dep) {
        $dep['bloqueios']->remover($p['diaristaId'] ?? null, $p['clienteId'] ?? null);
        return ['bloqueado' => false];
    };

    $casos['meusBloqueios'] = fn ($diaristaId) => mapeia($dep['bloqueios']->daDiarista($diaristaId),
        fn ($b) => ['clienteId' => $b['clienteId'], 'nome' => $nomeDe('clientes', $b['clienteId']), 'criadoEm' => $b['criadoEm']]);

    /** RF12: medida em vigor para mostrar no painel de quem está restrito. */
    $casos['minhaRestricao'] = fn (array $p) => $restricaoDe($p['pessoa']['tipo'] ?? null, $p['pessoa']['id'] ?? null);

    $casos['atualizarPreferencias'] = function ($diaristaId, $prefs = []) use ($dep) {
        $d = $dep['diaristas']->obter($diaristaId);
        if (!$d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
        $leva = !empty($prefs['levaMateriais']);
        $dep['diaristas']->salvar([...$d, 'levaMateriais' => $leva]);
        return ['levaMateriais' => $leva];
    };

    $casos['meusDados'] = function (array $p) use ($dep) {
        $c = $dep['clientes']->obter($p['clienteId'] ?? null);
        if (!$c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
        return ['id' => $c['id'], 'nome' => $c['nome'], 'endereco' => $c['endereco'], 'regiao' => $c['regiao'], 'celular' => $c['celular'] ?? null, 'imovel' => $c['imovel'] ?? null];
    };

    /** O cliente muda as instruções de acesso até o atendimento começar (RF01). */
    $casos['atualizarInstrucoesDeAcesso'] = function (array $p) use ($dep, $doCliente) {
        $clienteId = $p['clienteId'] ?? null;
        $a = $doCliente($p['atendimentoId'] ?? null, $clienteId);
        if (!instrucoesEditaveis($a)) throw new RegraDeNegocioViolada('NAO_EDITAVEL', 'As instruções só podem mudar antes do atendimento começar.');
        $atual = $dep['locais']->obter($a['id']) ?? novoLocal(['endereco' => ($dep['clientes']->obter($clienteId))['endereco'] ?? '']);
        $local = [...$atual, 'instrucoes' => normalizarInstrucoes($p['instrucoes'] ?? '')];
        $dep['locais']->salvar($a['id'], $local);
        if ($a['status'] === 'aceito') {
            $dep['notificador']->enviar(['para' => $a['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'O cliente atualizou as instruções de acesso de um atendimento.']);
        }
        return $local;
    };

    $casos['definirRegioesPreferenciais'] = function ($diaristaId, $preferenciais = []) use ($dep, $parametros) {
        $d = $dep['diaristas']->obter($diaristaId);
        if (!$d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
        $lista = normalizarPreferenciais($preferenciais, $d['regioes'], ($parametros['regioes'] ?? parametrosPadrao()['regioes'])['preferenciaisMaximo']);
        $dep['diaristas']->salvar([...$d, 'regioesPreferenciais' => $lista]);
        return $lista;
    };

    $casos['atualizarPrecos'] = function ($diaristaId, $entrada = []) use ($dep, $parametros, $precoDe) {
        $d = $dep['diaristas']->obter($diaristaId);
        $entrada = (array) $entrada;
        $precos = [...$entrada, 'transportePorRegiao' => normalizarTransportePorRegiao($entrada['transportePorRegiao'] ?? null, $d['regioes'], $entrada['transporte'] ?? null)];
        validarPrecosDaDiarista($precos, $parametros);
        $dep['diaristas']->salvar([...$d, 'precos' => $precos]);
        $novo = [...$d, 'precos' => $precos];
        return ['avulso' => $precoDe($novo, 'diaria', 'avulso'), 'pacote' => $precoDe($novo, 'diaria', 'pacote')];
    };

    $casos['definirDisponibilidade'] = function ($diaristaId, $data, $janela = null) use ($dep, $parametros, $salvarAgenda, $agendaDe) {
        $d = $dep['diaristas']->obter($diaristaId);
        $disp = $d['disponibilidade'] ?? [];
        if ($janela) { verificarJanela($janela['inicio'] ?? null, $janela['fim'] ?? null, $parametros); $disp[$data] = $janela; } else unset($disp[$data]);
        $folgas = $janela ? filtra($d['folgas'] ?? [], fn ($k) => $k !== $data) : ($d['folgas'] ?? []);
        $salvarAgenda($d, [...$d, 'disponibilidade' => $disp, 'folgas' => $folgas]);
        return \App\Dominio\objeto($agendaDe([...$d, 'disponibilidade' => $disp, 'folgas' => $folgas]));
    };

    /** RF09: horário de cada dia da semana (dia sem horário fica fechado). */
    $casos['definirAgendaSemanal'] = function ($diaristaId, $semana = null) use ($dep, $parametros, $salvarAgenda) {
        $d = $dep['diaristas']->obter($diaristaId);
        $agendaSemanal = validarAgendaSemanal($semana, $parametros);
        $salvarAgenda($d, [...$d, 'agendaSemanal' => $agendaSemanal]);
        return \App\Dominio\objeto($agendaSemanal);
    };

    /** RF09: folga num dia (fecha mesmo que a semana padrão abra) ou desfaz a folga. */
    $casos['marcarFolga'] = function ($diaristaId, $data, $folga = true) use ($dep, $diasOcupados, $salvarAgenda) {
        $folga ??= true;
        $d = $dep['diaristas']->obter($diaristaId);
        if ($folga && isset($diasOcupados($diaristaId)[$data])) {
            throw new RegraDeNegocioViolada('OCUPADO', 'Há pedido ou atendimento marcado nesse dia. Responda ou cancele antes de marcar folga.');
        }
        $folgas = array_flip($d['folgas'] ?? []);
        if ($folga) $folgas[$data] = true; else unset($folgas[$data]);
        $lista = array_map('strval', array_keys($folgas));
        sort($lista, SORT_STRING);
        $salvarAgenda($d, [...$d, 'folgas' => $lista]);
        return ['data' => $data, 'folga' => $folga];
    };

    /** RF09: pausa o perfil até a data, ou retoma com null. */
    $casos['pausarPerfil'] = function ($diaristaId, $ate = null) use ($dep, $agora, $salvarAgenda) {
        $d = $dep['diaristas']->obter($diaristaId);
        $pausadoAte = validarPausa($ate, $agora());
        $salvarAgenda($d, [...$d, 'pausadoAte' => $pausadoAte]);
        $marcados = count(filtra($dep['atendimentos']->listarPorDiarista($diaristaId),
            fn ($a) => in_array($a['status'], ['solicitado', 'aceito'], true) && $pausadoAte && chaveDia($a['inicio']) <= $pausadoAte));
        return ['pausadoAte' => $pausadoAte, 'marcados' => $marcados];
    };

    /** RF08: série com a mesma profissional; o primeiro pedido valida horário, limite semanal e escopo. */
    $casos['criarRecorrencia'] = function (array $p) use ($dep, $agora, $manterRecorrencia, &$casos) {
        if (!isset(FREQUENCIAS[$p['frequencia'] ?? ''])) throw new RegraDeNegocioViolada('FREQUENCIA', 'Escolha toda semana ou a cada 15 dias.');
        if (empty($dep['recorrencias'])) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Recorrência indisponível.');
        $r = novaRecorrencia([...$p, 'id' => $dep['ids']->novo(), 'inicio' => $p['data'] ?? null, 'agora' => $agora()]);
        // a série é gravada antes do primeiro pedido: o atendimento aponta para ela (chave estrangeira).
        // No original o pedido vinha primeiro e o banco recusava; se o pedido falhar, a série fica encerrada.
        $dep['recorrencias']->salvar($r);
        try {
            $primeiro = $casos['solicitarReserva']([...$p, 'modalidade' => $p['modalidade'] ?? 'avulso', 'recorrenciaId' => $r['id']]);
        } catch (\Throwable $falha) {
            $dep['recorrencias']->salvar([...$r, 'ativa' => false, 'encerradaEm' => $agora()]);
            throw $falha;
        }
        $c = $dep['clientes']->obter($p['clienteId'] ?? null);
        $comEscopo = [...$r, 'imovel' => $primeiro['imovel'] ?? $c['imovel'] ?? null, 'tarefas' => $primeiro['tarefas'], 'materiais' => $primeiro['materiais']];
        $dep['recorrencias']->salvar($comEscopo);
        $gerados = $manterRecorrencia($comEscopo);
        return ['recorrencia' => $dep['recorrencias']->obter($r['id']), 'primeiro' => $primeiro, 'gerados' => $gerados];
    };

    $casos['minhasRecorrencias'] = function (array $p) use ($dep, $manterRecorrencia, $nomeDe) {
        if (empty($dep['recorrencias'])) return [];
        $clienteId = $p['clienteId'] ?? null;
        $saida = [];
        foreach (filtra($dep['recorrencias']->listarPorCliente($clienteId), fn ($x) => !empty($x['ativa'])) as $r) {
            $manterRecorrencia($r);
            $atual = $dep['recorrencias']->obter($r['id']);
            $proximos = mapeia(ordenar(filtra($dep['atendimentos']->listarPorCliente($clienteId),
                fn ($a) => ($a['recorrenciaId'] ?? null) === $r['id'] && in_array($a['status'], ['solicitado', 'aceito'], true)), fn ($x, $y) => ms($x['inicio']) - ms($y['inicio'])),
                fn ($a) => ['id' => $a['id'], 'inicio' => $a['inicio'], 'status' => $a['status']]);
            $saida[] = [...$atual, 'diaristaNome' => $nomeDe('diaristas', $r['diaristaId']), 'proximos' => $proximos];
        }
        return $saida;
    };

    /** Encerra a série: pedidos ainda não aceitos são cancelados sem custo; os aceitos continuam. */
    $casos['encerrarRecorrencia'] = function (array $p) use ($dep, $agora, &$casos) {
        $clienteId = $p['clienteId'] ?? null;
        $r = $dep['recorrencias']->obter($p['recorrenciaId'] ?? null);
        if (!$r || $r['clienteId'] !== $clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Recorrência não encontrada.');
        $dep['recorrencias']->salvar([...$r, 'ativa' => false, 'encerradaEm' => $agora()]);
        $pendentes = filtra($dep['atendimentos']->listarPorCliente($clienteId), fn ($a) => ($a['recorrenciaId'] ?? null) === $r['id'] && $a['status'] === 'solicitado');
        foreach ($pendentes as $a) $casos['cancelarPeloCliente'](['atendimentoId' => $a['id'], 'clienteId' => $clienteId]);
        $dep['notificador']->enviar(['para' => $r['diaristaId'], 'canal' => 'whatsapp', 'texto' => 'Um cliente encerrou um agendamento recorrente com você. Os atendimentos já aceitos continuam marcados.']);
        return ['cancelados' => count($pendentes)];
    };

    /** A profissional responde de uma vez todos os pedidos pendentes de uma série. */
    $casos['responderSerie'] = function (array $p) use ($dep, &$casos) {
        $diaristaId = $p['diaristaId'] ?? null;
        $pendentes = filtra($dep['atendimentos']->listarPorDiarista($diaristaId), fn ($a) => ($a['recorrenciaId'] ?? null) === ($p['recorrenciaId'] ?? null) && $a['status'] === 'solicitado');
        if (!$pendentes) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Não há pedidos pendentes desta série.');
        foreach ($pendentes as $a) $casos['responderPedido'](['atendimentoId' => $a['id'], 'diaristaId' => $diaristaId, 'aceitar' => $p['aceitar'] ?? false]);
        return ['respondidos' => count($pendentes)];
    };

    return $casos;
}
