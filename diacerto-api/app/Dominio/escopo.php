<?php
// RF02: como é o imóvel, o que precisa ser feito e quem fornece os materiais.

namespace App\Dominio;

const TIPOS_IMOVEL = ['apartamento' => 'Apartamento', 'casa' => 'Casa', 'quitinete' => 'Quitinete ou estúdio'];

const MATERIAIS = [
    'cliente' => 'O cliente fornece produtos e equipamentos',
    'profissional' => 'A profissional leva os produtos de limpeza; os equipamentos são do cliente',
];

function novoImovel(mixed $d): array
{
    if (!is_array($d) || !isset(TIPOS_IMOVEL[$d['tipo'] ?? ''])) throw new RegraDeNegocioViolada('IMOVEL', 'Informe o tipo de imóvel.');
    $quartos = numero($d['quartos'] ?? null);
    $banheiros = numero($d['banheiros'] ?? null);
    $entre = fn ($v, $min, $max) => inteiro($v) && $v >= $min && $v <= $max;
    if (!$entre($quartos, 0, 10)) throw new RegraDeNegocioViolada('IMOVEL', 'Informe quantos quartos o imóvel tem (de 0 a 10).');
    if (!$entre($banheiros, 1, 10)) throw new RegraDeNegocioViolada('IMOVEL', 'Informe quantos banheiros o imóvel tem (de 1 a 10).');
    return ['tipo' => $d['tipo'], 'quartos' => (int) $quartos, 'banheiros' => (int) $banheiros, 'animais' => corta(trim(texto($d['animais'] ?? '')), 0, 100)];
}

function novoEscopo(array $d, array $diarista): array
{
    $tarefas = unicos(filtra(array_map(fn ($t) => trim(texto($t)), (array) ($d['tarefas'] ?? [])), fn ($t) => $t !== ''));
    if (!$tarefas) throw new RegraDeNegocioViolada('TAREFAS', 'Escolha ao menos uma tarefa.');
    $fora = filtra($tarefas, fn ($t) => !in_array($t, $diarista['tarefas'], true));
    if ($fora) throw new RegraDeNegocioViolada('TAREFAS', 'A profissional não faz: ' . implode(', ', $fora) . '.');
    $materiais = $d['materiais'] ?? 'cliente';
    if (!isset(MATERIAIS[$materiais])) throw new RegraDeNegocioViolada('MATERIAIS', 'Diga quem fornece os produtos e equipamentos.');
    if ($materiais === 'profissional' && empty($diarista['levaMateriais'])) {
        throw new RegraDeNegocioViolada('MATERIAIS', 'Esta profissional não leva produtos de limpeza. Os materiais ficam por conta do cliente.');
    }
    return ['tarefas' => $tarefas, 'materiais' => $materiais];
}
