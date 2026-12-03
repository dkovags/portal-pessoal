<?php
// RF04: cancelamento pela profissional, falta da profissional e ausência do cliente.
// RF05: depois de cancelamento ou falta da profissional, o cliente pode pedir substituta.

namespace App\Dominio;

const CANCELADO_POR = [
    'cliente' => 'Cancelado pelo cliente',
    'diarista' => 'Cancelado pela profissional',
    'falta_diarista' => 'A profissional não compareceu',
    'ausencia_cliente' => 'O cliente não estava no local',
];

const TOLERANCIA = ['faltaDiaristaMinutos' => 60, 'ausenciaClienteMinutos' => 30];

function minutosDesdeOInicio(array $a, mixed $agora): float
{
    return (ms($agora) - ms($a['inicio'])) / 6e4;
}

function cancelarAtendimento(array $a, string $por, mixed $agora, array $extra = []): array
{
    return [...mudarStatus($a, 'cancelado'), 'cancelamento' => ['por' => $por, 'em' => dt($agora), 'motivo' => '', 'tardio' => false, ...$extra]];
}

function canceladoPeloCliente(array $a, mixed $agora, bool $tardio): array
{
    return cancelarAtendimento($a, 'cliente', $agora, ['tardio' => $tardio]);
}

function cancelarPelaDiarista(array $a, mixed $agora, mixed $motivo, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    if ($a['status'] !== 'aceito') throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'Só dá para cancelar um atendimento aceito que ainda não começou.');
    if (ms($agora) >= ms($a['inicio'])) {
        throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'O horário já começou. Se não puder ir, fale com o suporte.');
    }
    $m = trim(texto($motivo));
    if (tam($m) < 10) throw new RegraDeNegocioViolada('MOTIVO', 'Conte o motivo do cancelamento (ao menos 10 caracteres). O cliente não vê o texto.');
    $horas = (ms($a['inicio']) - ms($agora)) / 36e5;
    return cancelarAtendimento($a, 'diarista', $agora, ['motivo' => corta($m, 0, 500), 'tardio' => $horas < $parametros['cancelamento']['horasGratuitas']]);
}

function registrarFalta(array $a, mixed $agora): array
{
    if ($a['status'] !== 'aceito') throw new RegraDeNegocioViolada('NAO_PERMITIDO', 'A chegada já foi confirmada ou o atendimento não está marcado.');
    if (minutosDesdeOInicio($a, $agora) < TOLERANCIA['faltaDiaristaMinutos']) {
        throw new RegraDeNegocioViolada('CEDO', 'Espere até ' . TOLERANCIA['faltaDiaristaMinutos'] . ' minutos depois do horário marcado. Antes disso, peça ajuda se precisar.');
    }
    if (ms($agora) >= ms(fimDoDia($a['inicio'])) + 864e5) {
        throw new RegraDeNegocioViolada('PRAZO', 'O prazo para registrar a falta terminou. Peça ajuda à operação.');
    }
    return cancelarAtendimento($a, 'falta_diarista', $agora);
}

function registrarAusencia(array $a, mixed $agora, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    if ($a['status'] !== 'aceito') throw new RegraDeNegocioViolada('NAO_PERMITIDO', 'Este atendimento não está marcado.');
    if (minutosDesdeOInicio($a, $agora) < TOLERANCIA['ausenciaClienteMinutos']) {
        throw new RegraDeNegocioViolada('CEDO', 'Espere ao menos ' . TOLERANCIA['ausenciaClienteMinutos'] . ' minutos depois do horário marcado e tente falar com o cliente.');
    }
    if (ms($agora) >= ms(fimDoDia($a['inicio']))) {
        throw new RegraDeNegocioViolada('PRAZO', 'A ausência é registrada no dia do atendimento. Peça ajuda à operação.');
    }
    $politica = $a['politicaCancelamento'] ?? $parametros['cancelamento'];
    $devido = percentualDe($a['valores']['recebeDiarista'], $politica['percentualDevidoDiarista']);
    return [...cancelarAtendimento($a, 'ausencia_cliente', $agora, ['tardio' => true]), 'taxaCancelamento' => $devido];
}

function substituicaoAberta(array $a, mixed $agora): bool
{
    return $a['status'] === 'cancelado' && in_array($a['cancelamento']['por'] ?? null, ['diarista', 'falta_diarista'], true)
        && empty($a['substitutoId']) && empty($a['substituicaoRecusada']) && ms($agora) < ms(fimDoDia($a['inicio']));
}

function escopoParaSubstituta(array $a, array $substituta): array
{
    $orig = $a['tarefas'] ?? [];
    $tarefas = filtra($orig, fn ($t) => in_array($t, $substituta['tarefas'], true));
    return [
        'tarefas' => $tarefas ?: lista($substituta['tarefas']),
        'materiais' => ($a['materiais'] ?? null) === 'profissional' && !empty($substituta['levaMateriais']) ? 'profissional' : 'cliente',
        'faltam' => filtra($orig, fn ($t) => !in_array($t, $substituta['tarefas'], true)),
    ];
}
