<?php
// RF20: filtros e ordem da busca.

namespace App\Dominio;

const ORDENS_DA_BUSCA = ['relevancia' => 'Mais indicadas', 'preco' => 'Menor preço', 'nota' => 'Melhor avaliadas'];
const NOTAS_MINIMAS = [4, 4.5];

function lerFiltrosDaBusca(array $f = []): array
{
    $brutas = $f['tarefas'] ?? [];
    $brutas = is_array($brutas) ? $brutas : [$brutas];
    $tarefas = [];
    foreach ($brutas as $t) foreach (explode(',', texto($t)) as $x) if (trim($x) !== '') $tarefas[] = trim($x);
    $pm = $f['precoMax'] ?? null;
    $precoMax = $pm === null || $pm === '' ? null : numero($pm);
    if ($precoMax !== null && (!inteiro($precoMax) || $precoMax <= 0)) throw new RegraDeNegocioViolada('FILTRO', 'Preço máximo inválido.');
    $nm = $f['notaMin'] ?? null;
    $notaMin = $nm === null || $nm === '' ? null : numero($nm);
    if ($notaMin !== null && !($notaMin >= 1 && $notaMin <= 5)) throw new RegraDeNegocioViolada('FILTRO', 'Nota mínima inválida.');
    $ordem = isset(ORDENS_DA_BUSCA[$f['ordem'] ?? '']) ? $f['ordem'] : 'relevancia';
    $lm = $f['levaMateriais'] ?? null;
    return ['tarefas' => $tarefas, 'precoMax' => $precoMax, 'notaMin' => $notaMin, 'levaMateriais' => $lm === true || $lm === 'sim', 'ordem' => $ordem];
}

function filtrarBusca(array $lista, array $filtros): array
{
    $f = lerFiltrosDaBusca($filtros);
    $saida = filtra($lista, fn ($p) => !algum($f['tarefas'], fn ($t) => !in_array($t, $p['tarefas'], true))
        && ($f['precoMax'] === null || $p['totalAvulso'] <= $f['precoMax'])
        && ($f['notaMin'] === null || ($p['nota'] !== null && $p['nota'] >= $f['notaMin']))
        && (!$f['levaMateriais'] || !empty($p['levaMateriais'])));
    $nota = fn ($p) => $p['nota'] ?? 0;
    $ordens = [
        'relevancia' => fn ($a, $b) => ((int) !empty($b['preferencial']) - (int) !empty($a['preferencial']))
            ?: ((int) $b['verificada'] - (int) $a['verificada']) ?: ($nota($b) <=> $nota($a)) ?: ($b['atendimentos'] - $a['atendimentos']),
        'preco' => fn ($a, $b) => ($a['totalAvulso'] - $b['totalAvulso']) ?: ($nota($b) <=> $nota($a)),
        'nota' => fn ($a, $b) => ($nota($b) <=> $nota($a)) ?: ($b['atendimentos'] - $a['atendimentos']),
    ];
    return ordenar($saida, $ordens[$f['ordem']]);
}
