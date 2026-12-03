<?php
// RF17: recibo do cliente, extrato e informe anual da profissional e receita da plataforma por mês.

namespace App\Dominio;

function mesDe(mixed $d): string
{
    return dt($d)->format('Y-m');
}

/** Recibo de um atendimento para o cliente (documento de controle; não é nota fiscal). */
function reciboDoAtendimento(array $a, string $diaristaNome): array
{
    $v = $a['valores'];
    $pacote = !empty($a['pacoteId']);
    $cobrado = $a['status'] === 'cancelado' ? ($a['taxaCancelamento'] ?? 0) : ($pacote ? 0 : $v['totalCliente']);
    $itens = $a['status'] === 'cancelado'
        ? [['descricao' => 'Parte da profissional no cancelamento fora do prazo', 'valor' => $a['taxaCancelamento'] ?? 0]]
        : [['descricao' => 'Serviço de limpeza (profissional autônoma)', 'valor' => $v['servico']], ['descricao' => 'Transporte', 'valor' => $v['transporte']],
            ['descricao' => 'Taxa de intermediação DiaCerto', 'valor' => $v['taxaCliente']],
            ...(!empty($v['cupom']) ? [['descricao' => trim('Desconto (cupom ' . ($a['cupomCodigo'] ?? '') . ')'), 'valor' => -$v['cupom']]] : [])];
    return [
        'numero' => $a['id'], 'data' => $a['inicio'], 'horaInicio' => $a['horaInicio'], 'horaFim' => $a['horaFim'], 'profissional' => $diaristaNome, 'status' => $a['status'],
        'modalidade' => $a['modalidade'], 'pacoteId' => $a['pacoteId'] ?? null, 'metodo' => $a['metodo'] ?? null,
        'itens' => $itens,
        'total' => $pacote && $a['status'] !== 'cancelado' ? $v['totalCliente'] : $cobrado,
        'pagoNoPacote' => $pacote && $a['status'] !== 'cancelado',
    ];
}

function lancamentosDaDiarista(array $atendimentos, array $bonus = []): array
{
    $saida = [];
    foreach ($atendimentos as $a) {
        if (($a['repasse']['status'] ?? null) === 'liberado') {
            $saida[] = ['atendimentoId' => $a['id'], 'data' => dt($a['repasse']['decididoEm']), 'dataAtendimento' => $a['inicio'], 'tipo' => 'repasse',
                'servico' => $a['valores']['servico'], 'comissao' => $a['valores']['comissao'], 'transporte' => $a['valores']['transporte'], 'valor' => $a['valores']['recebeDiarista']];
        } elseif ($a['status'] === 'cancelado' && ($a['taxaCancelamento'] ?? 0) > 0) {
            $saida[] = ['atendimentoId' => $a['id'], 'data' => dt($a['cancelamento']['em'] ?? $a['inicio']), 'dataAtendimento' => $a['inicio'], 'tipo' => 'cancelamento',
                'servico' => 0, 'comissao' => 0, 'transporte' => 0, 'valor' => $a['taxaCancelamento']];
        }
    }
    foreach ($bonus as $b) {
        if (($b['situacao'] ?? null) === 'bonus_pago' && ($b['bonus'] ?? 0) > 0) {
            $saida[] = ['indicacaoId' => $b['id'], 'data' => dt($b['bonusPagoEm']), 'tipo' => 'bonus_indicacao', 'servico' => 0, 'comissao' => 0, 'transporte' => 0, 'valor' => $b['bonus']];
        }
    }
    return ordenar($saida, fn ($x, $y) => ms($x['data']) - ms($y['data']));
}

function extratoDoMes(array $atendimentos, mixed $mes, array $bonus = []): array
{
    $itens = filtra(lancamentosDaDiarista($atendimentos, $bonus), fn ($l) => mesDe($l['data']) === $mes);
    return ['mes' => $mes, 'itens' => $itens, 'total' => array_sum(array_column($itens, 'valor')), 'comissao' => array_sum(array_column($itens, 'comissao'))];
}

function informeAnual(array $atendimentos, mixed $ano, array $bonus = []): array
{
    $ano = (int) numero($ano);
    $itens = filtra(lancamentosDaDiarista($atendimentos, $bonus), fn ($l) => (int) $l['data']->format('Y') === $ano);
    $meses = [];
    for ($i = 0; $i < 12; $i++) {
        $doMes = filtra($itens, fn ($l) => (int) $l['data']->format('n') - 1 === $i);
        $meses[] = ['mes' => $i + 1, 'recebido' => array_sum(array_column($doMes, 'valor')), 'atendimentos' => count(filtra($doMes, fn ($l) => $l['tipo'] === 'repasse'))];
    }
    return ['ano' => $ano, 'meses' => $meses, 'total' => array_sum(array_column($itens, 'valor')), 'comissaoPaga' => array_sum(array_column($itens, 'comissao')),
        'atendimentos' => count(filtra($itens, fn ($l) => $l['tipo'] === 'repasse')),
        'bonusIndicacao' => array_sum(array_column(filtra($itens, fn ($l) => $l['tipo'] === 'bonus_indicacao'), 'valor'))];
}

/** Receita da plataforma no mês: atendimentos com repasse liberado. */
function receitaDoMes(array $atendimentos, mixed $mes): array
{
    $itens = ordenar(mapeia(filtra($atendimentos, fn ($a) => ($a['repasse']['status'] ?? null) === 'liberado' && mesDe($a['repasse']['decididoEm']) === $mes),
        fn ($a) => ['atendimentoId' => $a['id'], 'data' => dt($a['repasse']['decididoEm']), 'clienteId' => $a['clienteId'], 'comissao' => $a['valores']['comissao'],
            'taxaCliente' => $a['valores']['taxaCliente'], 'cupom' => $a['valores']['cupom'], 'receita' => $a['valores']['receitaPlataforma'], 'totalCliente' => $a['valores']['totalCliente']]),
        fn ($x, $y) => ms($x['data']) - ms($y['data']));
    return ['mes' => $mes, 'itens' => $itens, 'receita' => array_sum(array_column($itens, 'receita')), 'cupons' => array_sum(array_column($itens, 'cupom'))];
}
