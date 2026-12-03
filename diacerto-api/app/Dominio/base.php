<?php
// Utilitários do domínio: dinheiro em centavos e datas no horário de Brasília.
// Espelham o comportamento do JavaScript original (Math.round, Date) para os valores baterem.

namespace App\Dominio;

use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;

/** Math.round do JavaScript (meio arredonda para cima, inclusive nos negativos). */
function arred(float|int $x): int
{
    return (int) floor($x + 0.5);
}

/** Reais para centavos. */
function reais(float|int $reais): int
{
    return arred($reais * 100);
}

/** Percentual sobre centavos, arredondado ao centavo. */
function percentualDe(int|float $centavos, float|int $percentual): int
{
    return arred($centavos * $percentual);
}

function formatarReais(int $centavos): string
{
    $sinal = $centavos < 0 ? '- ' : '';
    $abs = abs($centavos);
    $inteiro = number_format(intdiv($abs, 100), 0, ',', '.');
    $resto = str_pad((string) ($abs % 100), 2, '0', STR_PAD_LEFT);
    return "{$sinal}R$ {$inteiro},{$resto}";
}

function fuso(): DateTimeZone
{
    static $f = null;
    return $f ??= new DateTimeZone(date_default_timezone_get());
}

/** Converte string ISO, timestamp em ms ou data em DateTimeImmutable (no fuso local). Nulo continua nulo. */
function dt(mixed $v): ?DateTimeImmutable
{
    if ($v === null || $v === '') return null;
    if ($v instanceof DateTimeImmutable) return $v->setTimezone(fuso());
    if ($v instanceof DateTimeInterface) return DateTimeImmutable::createFromInterface($v)->setTimezone(fuso());
    if (is_int($v) || is_float($v)) return (new DateTimeImmutable('@' . sprintf('%.3F', $v / 1000)))->setTimezone(fuso());
    $s = trim((string) $v);
    // new Date('AAAA-MM-DD') do JavaScript é meia-noite UTC; com hora e sem fuso, é horário local
    $tz = preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? new DateTimeZone('UTC') : fuso();
    return (new DateTimeImmutable($s, $tz))->setTimezone(fuso());
}

/** Como dt(), mas data inválida vira null (o NaN do JavaScript). */
function dtValida(mixed $v): ?DateTimeImmutable
{
    try {
        return dt($v);
    } catch (\Throwable) {
        return null;
    }
}

/** getTime() do JavaScript: milissegundos desde 1970. */
function ms(mixed $v): int
{
    $d = dt($v);
    return $d === null ? 0 : (int) $d->format('Uv');
}

/** new Date(ano, mes0, dia, hora) do JavaScript, com o mesmo transbordo de dias e meses. */
function novaData(int $ano, int $mes0, int $dia, int $hora = 0, int $min = 0): DateTimeImmutable
{
    return (new DateTimeImmutable('now', fuso()))->setDate($ano, $mes0 + 1, $dia)->setTime($hora, $min, 0, 0);
}

function agoraMais(DateTimeInterface $d, int|float $msMais): DateTimeImmutable
{
    return dt(ms($d) + $msMais);
}

/** Chave AAAA-MM-DD no horário local. */
function chaveDia(mixed $d): string
{
    return dt($d)->format('Y-m-d');
}

/** Data local a partir da chave AAAA-MM-DD e da hora. */
function deChave(string $chave, int $hora = 0): DateTimeImmutable
{
    [$a, $m, $d] = array_map('intval', explode('-', $chave));
    return novaData($a, $m - 1, $d, $hora);
}

/** getDay() do JavaScript: 0 = domingo. */
function diaDaSemana(mixed $d): int
{
    return (int) dt($d)->format('w');
}

/** Lista JS: só os valores (índices 0..n). */
function lista(array $a): array
{
    return array_values($a);
}

function texto(mixed $v): string
{
    if ($v === null) return '';
    if (is_bool($v)) return $v ? 'true' : 'false';
    if (is_array($v)) return implode(',', array_map(__NAMESPACE__ . '\\texto', $v));
    return (string) $v;
}

/** slice do JavaScript por caracteres (UTF-8). */
function corta(string $s, int $ini, ?int $fim = null): string
{
    return $fim === null ? mb_substr($s, $ini) : mb_substr($s, $ini, max($fim - $ini, 0));
}

function tam(string $s): int
{
    return mb_strlen($s);
}

/** Number.isInteger do JavaScript. */
function inteiro(mixed $v): bool
{
    return is_int($v) || (is_float($v) && is_finite($v) && floor($v) == $v);
}

/** Number() do JavaScript (simplificado para os usos do sistema); NaN vira NAN. */
function numero(mixed $v): float|int
{
    if (is_int($v) || is_float($v)) return $v;
    if ($v === null || $v === false || $v === '') return 0;
    if ($v === true) return 1;
    if (is_string($v) && is_numeric(trim($v))) return trim($v) + 0;
    return NAN;
}

/** Ordena mantendo o índice da lista (sort estável do JS). */
function ordenar(array $a, callable $cmp): array
{
    $a = array_values($a);
    usort($a, fn ($x, $y) => $cmp($x, $y) <=> 0);
    return $a;
}

function algum(array $a, callable $f): bool
{
    foreach ($a as $x) if ($f($x)) return true;
    return false;
}

function encontra(array $a, callable $f): mixed
{
    foreach ($a as $x) if ($f($x)) return $x;
    return null;
}

function filtra(array $a, callable $f): array
{
    return array_values(array_filter($a, $f));
}

function mapeia(array $a, callable $f): array
{
    return array_values(array_map($f, $a));
}

/** new Set(lista) do JS: sem repetições, na ordem de chegada. */
function unicos(array $a): array
{
    $vistos = [];
    $saida = [];
    foreach ($a as $x) {
        $k = is_scalar($x) ? gettype($x) . ':' . $x : serialize($x);
        if (isset($vistos[$k])) continue;
        $vistos[$k] = true;
        $saida[] = $x;
    }
    return $saida;
}

/** Objeto JS vazio em JSON ({} em vez de []). */
function objeto(array $a): array|object
{
    return $a === [] ? new \stdClass() : $a;
}

/**
 * Prepara um valor para JSON como o JSON.stringify do JavaScript: datas viram ISO em UTC com
 * milissegundos (2026-12-03T13:00:00.000Z) e NaN/infinito viram null.
 */
function paraJson(mixed $v): mixed
{
    if ($v instanceof DateTimeInterface) {
        return DateTimeImmutable::createFromInterface($v)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');
    }
    if (is_float($v) && !is_finite($v)) return null;
    if (is_array($v)) {
        $r = [];
        foreach ($v as $k => $x) $r[$k] = paraJson($x);
        return $r;
    }
    if ($v instanceof \stdClass) {
        $o = new \stdClass();
        foreach (get_object_vars($v) as $k => $x) $o->$k = paraJson($x);
        return $o;
    }
    return $v;
}
