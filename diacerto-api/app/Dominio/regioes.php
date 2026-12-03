<?php
// Regiões do piloto: o núcleo (região central de Brasília) abre primeiro; Águas Claras entra depois.

namespace App\Dominio;

const REGIOES_NUCLEO = ['Asa Norte', 'Noroeste', 'Asa Sul', 'Sudoeste', 'Cruzeiro', 'Lago Norte', 'Lago Sul'];
const REGIOES_PILOTO = [...REGIOES_NUCLEO, 'Águas Claras'];
const NOME_DO_NUCLEO = 'região central de Brasília';

/** Até `maximo` regiões preferenciais, todas entre as que ela atende. */
function normalizarPreferenciais(mixed $preferenciais, array $regioes, int $maximo): array
{
    $lista = filtra(unicos(array_map('strval', (array) ($preferenciais ?? []))), fn ($r) => in_array($r, $regioes, true));
    if (count($lista) > $maximo) {
        throw new RegraDeNegocioViolada('PREFERENCIAIS', "Escolha no máximo {$maximo} " . ($maximo === 1 ? 'região preferencial' : 'regiões preferenciais') . '.');
    }
    return $lista;
}

/** Cobertura de cada região: principal = quem a tem como preferencial; alternativa = quem só atende. */
function coberturaPorRegiao(array $diaristas, array $regioes = REGIOES_PILOTO): array
{
    return mapeia($regioes, function ($regiao) use ($diaristas) {
        $principais = filtra($diaristas, fn ($d) => in_array($regiao, $d['regioesPreferenciais'] ?? [], true));
        $alternativas = filtra($diaristas, fn ($d) => in_array($regiao, $d['regioes'], true) && !in_array($regiao, $d['regioesPreferenciais'] ?? [], true));
        $situacao = !$principais && !$alternativas ? 'sem_cobertura'
            : (!$principais ? 'so_alternativa'
                : (count($principais) + count($alternativas) < 2 ? 'so_principal' : 'principal_e_alternativa'));
        $curto = fn ($d) => ['id' => $d['id'], 'nome' => $d['nome']];
        return ['regiao' => $regiao, 'nucleo' => in_array($regiao, REGIOES_NUCLEO, true), 'situacao' => $situacao,
            'principais' => mapeia($principais, $curto), 'alternativas' => mapeia($alternativas, $curto)];
    });
}

const SITUACOES_DE_COBERTURA = [
    'principal_e_alternativa' => 'Principal e alternativa',
    'so_principal' => 'Só uma profissional',
    'so_alternativa' => 'Sem profissional com preferência',
    'sem_cobertura' => 'Sem cobertura',
];
