<?php
// RF09: agenda semanal padrão, dias avulsos abertos, folgas e pausa do perfil.

namespace App\Dominio;

const DIAS_DA_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const HORIZONTE_DIAS = 60;

function chaveData(mixed $d): string
{
    return chaveDia($d);
}

function validarAgendaSemanal(mixed $semana, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $saida = [];
    for ($dia = 0; $dia <= 6; $dia++) {
        $j = is_array($semana) ? ($semana[$dia] ?? $semana[(string) $dia] ?? null) : null;
        if (!$j) continue;
        $inicio = numero($j['inicio'] ?? null);
        $fim = numero($j['fim'] ?? null);
        verificarJanela($inicio, $fim, $parametros);
        if ($fim - $inicio < 4) throw new RegraDeNegocioViolada('AGENDA', DIAS_DA_SEMANA[$dia] . ': o horário precisa caber ao menos uma meia diária (4 horas).');
        $saida[$dia] = ['inicio' => $inicio, 'fim' => $fim];
    }
    return $saida;
}

function pausadoEm(array $d, string $chave): bool
{
    return !empty($d['pausadoAte']) && $chave <= $d['pausadoAte'];
}

/** Dias abertos: avulsos e, nos próximos dias, a semana padrão, menos folgas e pausa. */
function agendaEfetiva(array $d, mixed $agora, int $dias = HORIZONTE_DIAS): array
{
    $folgas = array_flip($d['folgas'] ?? []);
    $fechado = fn ($k) => isset($folgas[$k]) || pausadoEm($d, $k);
    $saida = [];
    foreach ($d['disponibilidade'] ?? [] as $k => $j) if (!$fechado((string) $k)) $saida[(string) $k] = $j;
    $a = dt($agora);
    for ($i = 0; $i <= $dias; $i++) {
        $dia = novaData((int) $a->format('Y'), (int) $a->format('n') - 1, (int) $a->format('j') + $i);
        $k = $dia->format('Y-m-d');
        $padrao = $d['agendaSemanal'][diaDaSemana($dia)] ?? null;
        if (!isset($saida[$k]) && $padrao && !$fechado($k)) $saida[$k] = $padrao;
    }
    return $saida;
}

function validarPausa(mixed $ate, mixed $agora): ?string
{
    if ($ate === null || $ate === '') return null;
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', texto($ate))) throw new RegraDeNegocioViolada('PAUSA', 'Informe até quando o perfil fica pausado.');
    $a = dt($agora);
    $limite = $a->modify('+120 days');
    if (ms(deChave($ate)) < ms(novaData((int) $a->format('Y'), (int) $a->format('n') - 1, (int) $a->format('j')))) throw new RegraDeNegocioViolada('PAUSA', 'A data da pausa já passou.');
    if (ms(deChave($ate)) > ms($limite)) throw new RegraDeNegocioViolada('PAUSA', 'A pausa vai até 120 dias. Para parar de vez, fale com a operação.');
    return (string) $ate;
}
