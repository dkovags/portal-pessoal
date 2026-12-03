<?php
// Indicação de profissionais (casos de uso). O cadastro chama vincular/aoAprovar/aoReprovar; a
// qualificação é conferida quando alguém abre as telas e o bônus sai uma vez só.

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{agoraMais, dt, elegibilidadeDaIndicada, encontra, filtra, mapeia, ms, nomeDaIndicada, normalizarCodigoDeIndicacao, ordenar, parametrosPadrao, progressoDaIndicacao, unicos};

use const App\Dominio\SITUACOES_DA_INDICACAO;

function regrasDeIndicacao(array $dep): array
{
    return [...parametrosPadrao()['indicacaoProfissional'], ...(($dep['parametros'] ?? parametrosPadrao())['indicacaoProfissional'] ?? [])];
}

function indicacaoAtiva(array $dep): bool
{
    return !empty($dep['indicacoesProfissionais']) && !empty($dep['codigosDeIndicacao']);
}

/** Quem é a dona do código (ou erro, se o código não existe). */
function donaDoCodigo(array $dep, mixed $codigo): ?array
{
    $c = normalizarCodigoDeIndicacao($codigo);
    if (!$c || !indicacaoAtiva($dep)) return null;
    $registro = $dep['codigosDeIndicacao']->porCodigo($c);
    if (!$registro) throw new RegraDeNegocioViolada('CODIGO_INDICACAO', 'Código de indicação não encontrado. Confira com quem indicou você.');
    return ['codigo' => $c, 'diaristaId' => $registro['diaristaId']];
}

/** Cria, troca ou retira a indicação de uma candidatura ainda em andamento. */
function vincularIndicacao(array $dep, array $candidatura): void
{
    if (!indicacaoAtiva($dep)) return;
    $atual = $dep['indicacoesProfissionais']->porCandidatura($candidatura['id']);
    $agora = $dep['relogio']->agora();
    if (empty($candidatura['indicadaPor'])) {
        if ($atual && $atual['situacao'] === 'pendente') {
            $dep['indicacoesProfissionais']->salvar([...$atual, 'situacao' => 'nao_elegivel', 'motivo' => 'Indicação retirada do cadastro.', 'atualizadaEm' => $agora]);
        }
        return;
    }
    $dep['indicacoesProfissionais']->salvar([
        ...($atual ?? ['id' => $dep['ids']->novo(), 'criadaEm' => $agora, 'aprovadaEm' => null, 'prazoAte' => null, 'indicadaId' => null, 'bonus' => 0, 'bonusPagoEm' => null, 'regras' => null]),
        'indicadoraId' => $candidatura['indicadaPor'], 'candidaturaId' => $candidatura['id'], 'situacao' => 'pendente', 'motivo' => '', 'atualizadaEm' => $agora,
    ]);
}

/** Última atividade de um perfil: a aprovação ou o último atendimento concluído. */
function ultimaAtividade(array $dep, array $candidatura): \DateTimeImmutable
{
    $base = ms($candidatura['aprovadaEm'] ?? $candidatura['criadaEm'] ?? 0);
    $atendimentos = !empty($candidatura['diaristaId']) ? $dep['atendimentos']->listarPorDiarista($candidatura['diaristaId']) : [];
    $ultimo = 0;
    foreach (filtra($atendimentos, fn ($a) => $a['status'] === 'concluido') as $a) $ultimo = max($ultimo, ms($a['concluidoEm'] ?? $a['inicio']));
    return dt(max($base, $ultimo));
}

/** Na aprovação: confere o CPF e abre o prazo de qualificação, com as regras em vigor travadas. */
function aoAprovar(array $dep, array $aprovada): ?array
{
    if (!indicacaoAtiva($dep)) return null;
    $ind = $dep['indicacoesProfissionais']->porCandidatura($aprovada['id']);
    if (!$ind || $ind['situacao'] !== 'pendente') return $ind;
    $agora = $dep['relogio']->agora();
    $regras = regrasDeIndicacao($dep);
    $todas = $dep['candidaturas']->listar();
    $anteriores = filtra($todas, fn ($c) => $c['id'] !== $aprovada['id'] && ($c['cpf'] ?? null) === ($aprovada['cpf'] ?? null) && $c['status'] === 'aprovada');
    $perfisAnteriores = mapeia($anteriores, fn ($c) => ['ultimaAtividade' => ultimaAtividade($dep, $c)]);
    $indicadoraCpf = encontra($todas, fn ($c) => ($c['diaristaId'] ?? null) === $ind['indicadoraId'])['cpf'] ?? null;
    $e = elegibilidadeDaIndicada(['cpf' => $aprovada['cpf'] ?? null, 'indicadoraCpf' => $indicadoraCpf, 'perfisAnteriores' => $perfisAnteriores, 'agora' => $agora,
        'inatividadeDias' => $regras['inatividadeDias']]);
    $nova = $e['elegivel']
        ? [...$ind, 'situacao' => 'em_qualificacao', 'indicadaId' => $aprovada['diaristaId'], 'aprovadaEm' => $agora, 'prazoAte' => agoraMais($agora, $regras['prazoDias'] * 864e5), 'regras' => $regras, 'atualizadaEm' => $agora]
        : [...$ind, 'situacao' => 'nao_elegivel', 'indicadaId' => $aprovada['diaristaId'], 'motivo' => $e['motivo'], 'atualizadaEm' => $agora];
    $dep['indicacoesProfissionais']->salvar($nova);
    return $nova;
}

function aoReprovar(array $dep, array $reprovada): void
{
    if (!indicacaoAtiva($dep)) return;
    $ind = $dep['indicacoesProfissionais']->porCandidatura($reprovada['id']);
    if (($ind['situacao'] ?? null) === 'pendente') {
        $dep['indicacoesProfissionais']->salvar([...$ind, 'situacao' => 'nao_aprovada', 'atualizadaEm' => $dep['relogio']->agora()]);
    }
}

function criarCasosDeIndicacaoProfissional(array $dep): array
{
    $contexto = function () use ($dep) {
        $candidaturas = $dep['candidaturas']->listar();
        $porDiarista = [];
        foreach ($candidaturas as $c) if (!empty($c['diaristaId'])) $porDiarista[$c['diaristaId']] = $c;
        return ['candidaturas' => $candidaturas, 'porDiarista' => $porDiarista];
    };

    $progresso = function (array $ind, array $ctx) use ($dep) {
        if (empty($ind['indicadaId']) || empty($ind['aprovadaEm'])) return null;
        $atendimentos = $dep['atendimentos']->listarPorDiarista($ind['indicadaId']);
        $notas = [];
        foreach (filtra($atendimentos, fn ($x) => $x['status'] === 'concluido') as $a) $notas[$a['id']] = $dep['avaliacoes']->doAtendimento($a['id'])['doCliente']['nota'] ?? null;
        $clientes = [];
        foreach (unicos(array_column($atendimentos, 'clienteId')) as $id) $clientes[$id] = $dep['clientes']->obter($id) ?? [];
        $excluidos = [];
        foreach ([$ctx['porDiarista'][$ind['indicadoraId']]['celular'] ?? null, $ctx['porDiarista'][$ind['indicadaId']]['celular'] ?? null] as $cel) if ($cel) $excluidos[$cel] = true;
        return progressoDaIndicacao(['indicacao' => $ind, 'atendimentos' => $atendimentos, 'notas' => $notas, 'ocorrencias' => $dep['ocorrencias']->listar(),
            'celularesExcluidos' => $excluidos, 'clientes' => $clientes, 'regras' => $ind['regras'] ?? regrasDeIndicacao($dep)]);
    };

    /** Paga o bônus de quem cumpriu e encerra o que passou do prazo. Idempotente. */
    $processar = function (array $lista, array $ctx) use ($dep, $progresso) {
        $agora = $dep['relogio']->agora();
        $saida = [];
        foreach ($lista as $ind) {
            if ($ind['situacao'] !== 'em_qualificacao') { $saida[] = ['ind' => $ind, 'prog' => $progresso($ind, $ctx)]; continue; }
            $prog = $progresso($ind, $ctx);
            $nova = $ind;
            if ($prog['cumpre']) {
                $valor = ($ind['regras'] ?? regrasDeIndicacao($dep))['bonus'];
                $dep['pagamento']->transferirBonus(['diaristaId' => $ind['indicadoraId'], 'valor' => $valor, 'motivo' => "bonus-indicacao:{$ind['id']}", 'idempotencia' => "bonus-indicacao:{$ind['id']}"]);
                $nova = [...$ind, 'situacao' => 'bonus_pago', 'bonus' => $valor, 'bonusPagoEm' => $agora, 'atualizadaEm' => $agora];
                $dep['indicacoesProfissionais']->salvar($nova);
                $dep['notificador']->enviar(['para' => $ind['indicadoraId'], 'canal' => 'whatsapp', 'texto' => 'A profissional que você indicou cumpriu a qualificação. Seu bônus de indicação foi pago.']);
            } elseif (ms($agora) > ms($ind['prazoAte'])) {
                $nova = [...$ind, 'situacao' => 'expirada', 'atualizadaEm' => $agora];
                $dep['indicacoesProfissionais']->salvar($nova);
            }
            $saida[] = ['ind' => $nova, 'prog' => $prog];
        }
        return $saida;
    };

    $codigoDe = function ($diaristaId) use ($dep) {
        $existente = $dep['codigosDeIndicacao']->porDiarista($diaristaId);
        if ($existente) return $existente['codigo'];
        do {
            $codigo = substr(preg_replace('/[^A-Z0-9]/', '', strtoupper('P' . $dep['ids']->codigo() . $dep['ids']->codigo())), 0, 10);
        } while ($dep['codigosDeIndicacao']->porCodigo($codigo));
        $dep['codigosDeIndicacao']->salvar(['codigo' => $codigo, 'diaristaId' => $diaristaId, 'criadoEm' => $dep['relogio']->agora()]);
        return $codigo;
    };

    $visao = function (array $x, array $ctx) use ($dep) {
        $ind = $x['ind'];
        $prog = $x['prog'];
        $r = $ind['regras'] ?? regrasDeIndicacao($dep);
        $c = encontra($ctx['candidaturas'], fn ($y) => $y['id'] === $ind['candidaturaId']);
        return [
            'id' => $ind['id'], 'nome' => nomeDaIndicada($c['nome'] ?? null), 'situacao' => $ind['situacao'], 'rotulo' => SITUACOES_DA_INDICACAO[$ind['situacao']] ?? null,
            'motivo' => $ind['motivo'] ?? '', 'criadaEm' => $ind['criadaEm'], 'aprovadaEm' => $ind['aprovadaEm'], 'prazoAte' => $ind['prazoAte'], 'bonus' => $ind['bonus'],
            'bonusPagoEm' => $ind['bonusPagoEm'], 'servicosPrestados' => $prog['servicosPrestados'] ?? 0,
            'progresso' => $prog ? ['atendimentos' => min($prog['atendimentos'], $r['atendimentos']), 'metaAtendimentos' => $r['atendimentos'],
                'clientes' => min($prog['clientesDistintos'], $r['clientesDistintos']), 'metaClientes' => $r['clientesDistintos'],
                'avaliacaoOk' => $prog['itens']['avaliacoes'], 'semGraves' => $prog['itens']['semGraves']] : null,
        ];
    };

    $porCriacao = fn ($a, $b) => ms($b['criadaEm']) - ms($a['criadaEm']);

    return [
        'meuCodigoDeIndicacaoProfissional' => fn (array $p) => ['codigo' => $codigoDe($p['diaristaId'] ?? null), 'regras' => regrasDeIndicacao($dep)],

        'minhasIndicacoes' => function (array $p) use ($dep, $contexto, $processar, $visao, $codigoDe, $porCriacao) {
            $diaristaId = $p['diaristaId'] ?? null;
            $ctx = $contexto();
            $minhas = filtra($dep['indicacoesProfissionais']->listar(), fn ($i) => $i['indicadoraId'] === $diaristaId);
            $itens = ordenar(mapeia($processar($minhas, $ctx), fn ($x) => $visao($x, $ctx)), $porCriacao);
            $pagos = filtra($itens, fn ($i) => $i['situacao'] === 'bonus_pago');
            return [
                'codigo' => $codigoDe($diaristaId), 'regras' => regrasDeIndicacao($dep), 'itens' => $itens,
                'resumo' => ['indicacoes' => count($itens), 'aprovadas' => count(filtra($itens, fn ($i) => !empty($i['aprovadaEm']))),
                    'emQualificacao' => count(filtra($itens, fn ($i) => $i['situacao'] === 'em_qualificacao')), 'bonusPagos' => count($pagos),
                    'totalBonus' => array_sum(array_column($pagos, 'bonus')), 'servicosPrestados' => array_sum(array_column($itens, 'servicosPrestados'))],
            ];
        },

        'indicacoesDeProfissionais' => function () use ($dep, $contexto, $processar, $visao, $porCriacao) {
            $ctx = $contexto();
            $lista = $processar($dep['indicacoesProfissionais']->listar(), $ctx);
            return ordenar(mapeia($lista, fn ($x) => [...$visao($x, $ctx), 'indicadora' => nomeDaIndicada($ctx['porDiarista'][$x['ind']['indicadoraId']]['nome'] ?? null) ?: $x['ind']['indicadoraId'],
                'indicadoraId' => $x['ind']['indicadoraId'], 'candidaturaId' => $x['ind']['candidaturaId'], 'media' => $x['prog']['media'] ?? null]), $porCriacao);
        },
    ];
}
