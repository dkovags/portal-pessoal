<?php
// Indicadores de interrupção do piloto. Cada indicador traz valor, faixa (verde, amarelo, vermelho
// ou sem_dados) e a regra usada.

namespace App\Dominio;

const DIA_MS = 864e5;

/** Margem de contribuição de um atendimento concluído, com os custos variáveis hipotéticos. */
function margemDeContribuicao(array $a, ?array $custos = null): int
{
    $custos ??= parametrosPadrao()['custosVariaveis'];
    $v = $a['valores'];
    $taxa = ($a['metodo'] ?? null) === 'cartao' ? $custos['taxaCartao'] : $custos['taxaPix'];
    $pagamento = percentualDe($v['totalCliente'], $taxa) + $custos['tarifaSplit'];
    $imposto = percentualDe(max($v['receitaPlataforma'], 0), $custos['aliquotaImposto']);
    return $v['receitaPlataforma'] - $pagamento - $imposto - $custos['seguro'] - $custos['reserva'] - $custos['suporte'];
}

const SITUACOES = ['verde' => 'Seguir', 'amarelo' => 'Ajustar e reavaliar', 'vermelho' => 'Suspender expansão ou interromper', 'sem_dados' => 'Sem dados ainda'];

/** Número no formato brasileiro (toLocaleString pt-BR). */
function brNumero(float|int $v, int $casas): string
{
    return number_format($v, $casas, ',', '.');
}

function mostrarIndicador(float|int $v, string $formato): string
{
    if ($formato === 'percentual') {
        $x = arred($v * 1000) / 10;
        return str_replace('.', ',', (string) (floor($x) == $x ? (int) $x : $x)) . '%';
    }
    if ($formato === 'reais') return 'R$ ' . brNumero($v / 100, 2);
    return (string) $v;
}

function descreverFaixas(float|int $verde, float|int $vermelho, bool $maiorMelhor, string $formato): string
{
    $a = mostrarIndicador($verde, $formato);
    $b = mostrarIndicador($vermelho, $formato);
    if ($verde == $vermelho) {
        return $maiorMelhor ? "Seguir: {$a} ou mais. Suspender: abaixo de {$a}." : "Seguir: até {$a}. Suspender: acima de {$a}.";
    }
    return $maiorMelhor
        ? "Seguir: {$a} ou mais. Ajustar e reavaliar: de {$b} até menos de {$a}. Suspender: abaixo de {$b}."
        : "Seguir: até {$a}. Ajustar e reavaliar: acima de {$a} até {$b}. Suspender: acima de {$b}.";
}

function faixaIndicador(float|int|null $valor, float|int $verde, float|int $vermelho, bool $maiorMelhor): string
{
    if ($valor === null) return 'sem_dados';
    if ($maiorMelhor) return $valor >= $verde ? 'verde' : ($valor < $vermelho ? 'vermelho' : 'amarelo');
    return $valor <= $verde ? 'verde' : ($valor > $vermelho ? 'vermelho' : 'amarelo');
}

function razao(int|float $n, int|float $d): ?float
{
    return $d ? $n / $d : null;
}

function indicador(string $id, string $rotulo, mixed $valor, string $formato, $verde, $vermelho, bool $maiorMelhor, string $regra): array
{
    return ['id' => $id, 'rotulo' => $rotulo, 'valor' => $valor, 'formato' => $formato, 'faixa' => faixaIndicador($valor, $verde, $vermelho, $maiorMelhor),
        'regra' => $regra, 'faixas' => descreverFaixas($verde, $vermelho, $maiorMelhor, $formato)];
}

function calcularIndicadores(array $dados, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $atendimentos = $dados['atendimentos'];
    $ocorrencias = $dados['ocorrencias'];
    $agora = dt($dados['agora']);
    $hoje = ms(novaData((int) $agora->format('Y'), (int) $agora->format('n') - 1, (int) $agora->format('j')));
    $concluidos = filtra($atendimentos, fn ($a) => $a['status'] === 'concluido');
    $pedidos = filtra($atendimentos, fn ($a) => $a['status'] !== 'recusado');
    $cancelados = filtra($atendimentos, fn ($a) => $a['status'] === 'cancelado');
    $realizados = filtra($atendimentos, fn ($a) => in_array($a['status'], ['aceito', 'em_andamento', 'concluido', 'cancelado'], true));
    $faltas = filtra($ocorrencias, fn ($o) => $o['tipo'] === 'falta_diarista');

    // recompra: 1º atendimento concluído há 30+ dias; voltou a reservar em até 30 dias?
    $porCliente = [];
    foreach ($atendimentos as $a) $porCliente[$a['clienteId']][] = $a;
    $elegiveis = $voltaram = $mesma = $aguardando = 0;
    foreach ($porCliente as $lista) {
        $ordem = ordenar(filtra($lista, fn ($a) => $a['status'] === 'concluido'), fn ($x, $y) => ms($x['inicio']) - ms($y['inicio']));
        if (!$ordem) continue;
        if ($hoje - ms($ordem[0]['inicio']) < 30 * DIA_MS) { $aguardando++; continue; }
        $elegiveis++;
        $primeiro = ms($ordem[0]['inicio']);
        $novas = filtra($lista, fn ($a) => $a['id'] !== $ordem[0]['id'] && !in_array($a['status'], ['recusado', 'cancelado'], true)
            && ms($a['inicio']) > $primeiro && ms($a['inicio']) - $primeiro <= 30 * DIA_MS);
        if ($novas) { $voltaram++; if (algum($novas, fn ($a) => $a['diaristaId'] === $ordem[0]['diaristaId'])) $mesma++; }
    }

    // duplas sem nova reserva (sinal a investigar)
    $pares = [];
    foreach ($atendimentos as $a) $pares["{$a['clienteId']}|{$a['diaristaId']}"][] = $a;
    $comReclamacao = [];
    foreach ($ocorrencias as $o) {
        $a = encontra($atendimentos, fn ($x) => $x['id'] === $o['atendimentoId']);
        if ($a) $comReclamacao["{$a['clienteId']}|{$a['diaristaId']}"] = true;
    }
    $paresFieis = $sumiram = 0;
    $semNovaReserva = [];
    foreach ($pares as $k => $lista) {
        $conc = filtra($lista, fn ($a) => $a['status'] === 'concluido');
        if (count($conc) < 2) continue;
        $paresFieis++;
        $ativoRecente = algum($lista, fn ($a) => !in_array($a['status'], ['recusado', 'cancelado'], true) && ms($a['inicio']) >= $hoje - 30 * DIA_MS);
        if (!$ativoRecente && !isset($comReclamacao[$k])) {
            $sumiram++;
            [$clienteId, $diaristaId] = explode('|', (string) $k);
            $ultimo = max(array_map(fn ($a) => ms($a['inicio']), $conc));
            $semNovaReserva[] = ['clienteId' => $clienteId, 'diaristaId' => $diaristaId, 'ultimoAtendimento' => dt($ultimo)];
        }
    }

    $margens = array_map(fn ($a) => margemDeContribuicao($a, $parametros['custosVariaveis']), $concluidos);
    $margemMedia = $margens ? arred(array_sum($margens) / count($margens)) : null;
    $horasParaAcolher = ($parametros['ocorrencias'] ?? parametrosPadrao()['ocorrencias'])['acolhimentoGraveHoras'];
    $pendencias = filtra(array_map(fn ($o) => pendenciaDoAcompanhamento($o, $agora, $horasParaAcolher), $ocorrencias), fn ($p) => (bool) $p);
    $semAcolhimento = count(filtra($pendencias, fn ($p) => $p === 'sem_acolhimento'));
    $acaoVencida = count(filtra($pendencias, fn ($p) => $p === 'acao_vencida'));

    $acompanhamento = acompanharPiloto(['atendimentos' => $atendimentos, 'ocorrencias' => $ocorrencias, 'agora' => $agora,
        'margens' => array_map(null, $concluidos, $margens)], $parametros);

    $doMes = filtra($concluidos, fn ($a) => !empty($a['concluidoEm']) && dt($a['concluidoEm'])->format('Y-m') === $agora->format('Y-m'));
    $t = $parametros['metasPiloto'];
    $ve = fn ($n, $um, $varios) => $n === 1 ? $um : $varios;

    return [
        'indicadores' => [
            [...indicador('recompra', 'Recompra em 30 dias', razao($voltaram, $elegiveis), 'percentual', $t['recompraVerde'], $t['recompraVermelho'], true,
                "{$elegiveis} " . $ve($elegiveis, 'cliente elegível', 'clientes elegíveis') . " (1º atendimento concluído há 30 dias ou mais); {$voltaram} " . $ve($voltaram, 'voltou', 'voltaram')
                . ' a reservar em até 30 dias: ' . $mesma . ' com a mesma profissional e ' . ($voltaram - $mesma) . " com outra. {$aguardando} ainda sem 30 dias de observação, fora da conta."),
                'detalhe' => ['elegiveis' => $elegiveis, 'voltaram' => $voltaram, 'mesmaProfissional' => $mesma, 'outraProfissional' => $voltaram - $mesma, 'aguardando' => $aguardando]],
            indicador('semNovaReserva', 'Duplas sem nova reserva', razao($sumiram, $paresFieis), 'percentual', $t['vazamentoVerde'], $t['vazamentoVermelho'], false,
                "{$sumiram} de {$paresFieis} duplas com 2 ou mais atendimentos concluídos estão sem reserva há 30 dias, sem reclamação. É sinal a investigar (preço, agenda, mudança de necessidade, insatisfação), não prova de contratação por fora."),
            indicador('cancelamento', 'Cancelamentos', razao(count($cancelados), count($pedidos)), 'percentual', $t['cancelamentoVerde'], $t['cancelamentoVermelho'], false,
                count($cancelados) . ' de ' . count($pedidos) . ' pedidos não recusados.'),
            indicador('falta', 'Faltas da profissional', razao(count($faltas), count($realizados)), 'percentual', $t['faltaVerde'], $t['faltaVermelho'], false,
                count($faltas) . ' ocorrências de falta em ' . count($realizados) . ' atendimentos aceitos.'),
            indicador('margem', 'Margem de contribuição média', $margemMedia, 'reais', $t['margemVerde'], 0, true,
                'Média de ' . count($concluidos) . ' atendimentos concluídos, já descontados pagamento, imposto, seguro, reserva e suporte.'),
            indicador('graves', 'Ocorrências graves sem resposta ou com ação vencida', $ocorrencias || $atendimentos ? $semAcolhimento + $acaoVencida : null, 'numero', 0, 0, false,
                "{$semAcolhimento} sem acolhimento em até {$horasParaAcolher}h e {$acaoVencida} com a próxima ação vencida. Mede a resposta e o acompanhamento, não a duração do caso. Trate na hora, sem esperar a reunião."),
            $acompanhamento['perda'], $acompanhamento['cac'], $acompanhamento['duplasNoLimite'],
        ],
        'pares' => $acompanhamento['pares'],
        'semNovaReserva' => $semNovaReserva,
        'resultado' => $acompanhamento['resultado'],
        'mes' => [
            'atendimentos' => count($doMes),
            'transacionado' => array_sum(array_map(fn ($a) => $a['valores']['totalCliente'], $doMes)),
            'receita' => array_sum(array_map(fn ($a) => $a['valores']['receitaPlataforma'], $doMes)),
            'reembolsos' => array_sum(array_map(fn ($o) => $o['reembolso'],
                filtra($ocorrencias, fn ($o) => !empty($o['resolvidaEm']) && dt($o['resolvidaEm'])->format('n') === $agora->format('n')))),
        ],
    ];
}

/** Segunda-feira 00h da semana da data, em ms. */
function inicioDaSemanaMs(mixed $d): int
{
    return ms(inicioDaSemana($d));
}

/** RF21: resultado acumulado x teto de perda, custo por cliente conquistado e frequência por dupla. */
function acompanharPiloto(array $dados, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $atendimentos = $dados['atendimentos'];
    $ocorrencias = $dados['ocorrencias'];
    $agora = dt($dados['agora']);
    $margens = $dados['margens'];
    $p = $parametros['piloto'] ?? parametrosPadrao()['piloto'];
    $t = [...parametrosPadrao()['metasPiloto'], ...($parametros['metasPiloto'] ?? [])];
    $brl = fn ($c) => 'R$ ' . brNumero($c / 100, 2);

    $datas = array_map(fn ($a) => ms($a['inicio']), filtra($atendimentos, fn ($a) => $a['status'] !== 'recusado'));
    $inicio = $datas ? min($datas) : null;
    $meses = $inicio === null ? 0 : max(1, (int) ceil((ms($agora) - $inicio) / (30 * DIA_MS)));
    $margemTotal = array_sum(array_map(fn ($x) => $x[1], $margens));
    $reembolsos = array_sum(array_map(fn ($o) => $o['reembolso'] ?? 0, $ocorrencias));
    $fixos = ($p['custoFixoMensal'] + $p['divulgacaoMensal']) * $meses;
    $resultado = $margemTotal - $reembolsos - $fixos;
    $perda = max(0, -$resultado);
    $perdaIndicador = indicador('perda', 'Perda acumulada / teto', $inicio === null || !$p['tetoPerda'] ? null : $perda / $p['tetoPerda'], 'percentual',
        $t['perdaVerde'], $t['perdaVermelho'], false,
        $brl($perda) . ' de ' . $brl($p['tetoPerda']) . ". Em {$meses} " . ($meses === 1 ? 'mês' : 'meses') . ': margem ' . $brl($margemTotal) . ', reembolsos ' . $brl($reembolsos) . ', custo fixo e divulgação ' . $brl($fixos) . '.');

    $primeiro = [];
    $margemPorCliente = [];
    foreach ($margens as [$a, $m]) {
        $atual = $primeiro[$a['clienteId']] ?? null;
        if (!$atual || ms($a['inicio']) < ms($atual['inicio'])) $primeiro[$a['clienteId']] = $a;
        $margemPorCliente[$a['clienteId']] = ($margemPorCliente[$a['clienteId']] ?? 0) + $m;
    }
    $clientes = count($primeiro);
    $cupons = array_sum(array_map(fn ($a) => $a['valores']['cupom'] ?? 0, $primeiro));
    $custoAquisicao = $p['divulgacaoMensal'] * $meses + $cupons;
    $cac = $clientes ? arred($custoAquisicao / $clientes) : null;
    $margemMedia = $clientes ? arred(array_sum($margemPorCliente) / $clientes) : 0;
    $cacIndicador = indicador('cac', 'Custo por cliente conquistado', $cac, 'reais', $margemMedia, 2 * $margemMedia, false,
        "{$clientes} clientes com atendimento concluído; divulgação " . $brl($p['divulgacaoMensal'] * $meses) . ' e cupons do 1º atendimento ' . $brl($cupons)
        . '. Verde quando a margem média por cliente (' . $brl($margemMedia) . ') já cobre o custo.');

    // frequência por dupla nas 5 últimas semanas (as 4 fechadas e a atual)
    $hojeSemana = inicioDaSemanaMs($agora);
    $janela = $hojeSemana - 4 * 7 * DIA_MS;
    $limite = $parametros['limiteSemanalMesmoCliente'] ?? 2;
    $porDupla = [];
    foreach ($atendimentos as $a) {
        if (!in_array($a['status'], ['solicitado', 'aceito', 'em_andamento', 'concluido'], true)) continue;
        $k = "{$a['clienteId']}|{$a['diaristaId']}";
        $porDupla[$k] ??= ['clienteId' => $a['clienteId'], 'diaristaId' => $a['diaristaId'], 'concluidos' => 0, 'semanas' => []];
        if ($a['status'] === 'concluido') $porDupla[$k]['concluidos']++;
        $s = inicioDaSemanaMs($a['inicio']);
        if ($s >= $janela && $s <= $hojeSemana) $porDupla[$k]['semanas'][$s] = ($porDupla[$k]['semanas'][$s] ?? 0) + 1;
    }
    $paresLista = [];
    foreach ($porDupla as $d) {
        $total = array_sum($d['semanas']);
        $paresLista[] = ['clienteId' => $d['clienteId'], 'diaristaId' => $d['diaristaId'], 'concluidos' => $d['concluidos'], 'ultimas4Semanas' => $total,
            'mediaSemanal' => arred($total / 5 * 10) / 10, 'semanasNoLimite' => count(array_filter($d['semanas'], fn ($n) => $n >= $limite))];
    }
    $paresLista = ordenar(filtra($paresLista, fn ($d) => $d['concluidos'] > 0 || $d['ultimas4Semanas'] > 0),
        fn ($a, $b) => ($b['semanasNoLimite'] - $a['semanasNoLimite']) ?: ($b['ultimas4Semanas'] - $a['ultimas4Semanas']) ?: ($b['concluidos'] - $a['concluidos']));
    $noLimite = count(filtra($paresLista, fn ($d) => $d['semanasNoLimite'] >= 3));
    $duplas = indicador('duplasNoLimite', 'Duplas no limite semanal', $atendimentos ? $noLimite : null, 'numero', 0, 2, false,
        "Duplas com {$limite} atendimentos por semana em 3 ou mais das últimas 5 semanas. O sistema já impede o " . ($limite + 1) . 'º; acompanhe com a revisão jurídica (LC 150).');

    return ['perda' => $perdaIndicador, 'cac' => $cacIndicador, 'duplasNoLimite' => $duplas, 'pares' => $paresLista,
        'resultado' => ['meses' => $meses, 'margem' => $margemTotal, 'reembolsos' => $reembolsos, 'fixos' => $fixos, 'resultado' => $resultado,
            'teto' => $p['tetoPerda'], 'clientes' => $clientes, 'custoAquisicao' => $custoAquisicao]];
}
