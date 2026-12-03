<?php

namespace App\Dominio;

/** Valida os preços definidos pela diarista contra o piso e o desconto máximo do pacote. */
function validarPrecosDaDiarista(array $precos, ?array $parametros = null): bool
{
    $parametros ??= parametrosPadrao();
    if (($precos['diaria'] ?? 0) < $parametros['piso']['diaria']) {
        throw new RegraDeNegocioViolada('PISO_DIARIA', 'A diária está abaixo da remuneração mínima (' . formatarReais($parametros['piso']['diaria']) . ').');
    }
    if (($precos['meiaDiaria'] ?? 0) < $parametros['piso']['meiaDiaria']) {
        throw new RegraDeNegocioViolada('PISO_MEIA_DIARIA', 'A meia diária está abaixo da remuneração mínima (' . formatarReais($parametros['piso']['meiaDiaria']) . ').');
    }
    if (($precos['transporte'] ?? 0) < 0) {
        throw new RegraDeNegocioViolada('TRANSPORTE_NEGATIVO', 'O transporte não pode ser negativo.');
    }
    foreach ($precos['transportePorRegiao'] ?? [] as $regiao => $valor) {
        if (!in_array($regiao, REGIOES_PILOTO, true)) throw new RegraDeNegocioViolada('TRANSPORTE_REGIAO', "Região desconhecida no transporte: {$regiao}.");
        if (!inteiro($valor) || $valor < 0) throw new RegraDeNegocioViolada('TRANSPORTE_NEGATIVO', "O transporte para {$regiao} não pode ser negativo.");
    }
    $d = $precos['descontoPacote'] ?? 0;
    if ($d < 0 || $d > $parametros['pacote']['descontoMaximo']) {
        throw new RegraDeNegocioViolada('DESCONTO_PACOTE', 'O desconto do pacote vai de 0% a ' . arred($parametros['pacote']['descontoMaximo'] * 100) . '%.');
    }
    return true;
}

/** Transporte cobrado num endereço da região: o valor da região, se houver, senão o padrão. */
function transporteParaRegiao(array $precos, ?string $regiao): int|float
{
    $valor = $regiao ? ($precos['transportePorRegiao'][$regiao] ?? null) : null;
    return inteiro($valor) && $valor >= 0 ? (int) $valor : $precos['transporte'];
}

/** Só regiões que ela atende e valores diferentes do padrão. */
function normalizarTransportePorRegiao(mixed $mapa, array $regioes, mixed $padrao): array
{
    $r = [];
    foreach ((array) ($mapa ?? []) as $k => $v) {
        if (in_array($k, $regioes, true) && inteiro($v) && $v != $padrao) $r[$k] = (int) $v;
    }
    return $r;
}

/**
 * Divisão de um atendimento entre cliente, diarista e plataforma. A comissão incide só sobre o
 * serviço; o cupom é custeado pela plataforma e nunca reduz o que a diarista recebe.
 */
function calcularAtendimento(array $entrada, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $transporte = $entrada['transporte'];
    $modalidade = $entrada['modalidade'] ?? null;
    if ($modalidade !== 'avulso' && $modalidade !== 'pacote') {
        throw new RegraDeNegocioViolada('MODALIDADE', 'Modalidade desconhecida.');
    }
    $servico = $modalidade === 'pacote'
        ? $entrada['servico'] - percentualDe($entrada['servico'], $entrada['descontoPacote'] ?? 0)
        : $entrada['servico'];
    $comissao = percentualDe($servico, $parametros['comissao'][$modalidade]);
    $taxaCliente = $parametros['taxaCliente'][$modalidade];
    $bruto = $servico + $transporte + $taxaCliente;
    $cupom = min(max($entrada['cupom'] ?? 0, 0), $comissao + $taxaCliente);
    return [
        'servico' => $servico,
        'transporte' => $transporte,
        'taxaCliente' => $taxaCliente,
        'cupom' => $cupom,
        'totalCliente' => $bruto - $cupom,
        'recebeDiarista' => $servico - $comissao + $transporte,
        'comissao' => $comissao,
        'receitaPlataforma' => $comissao + $taxaCliente - $cupom,
    ];
}
