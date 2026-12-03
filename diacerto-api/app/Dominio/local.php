<?php
// RF01: endereço e instruções de acesso de cada atendimento. Só vão para a profissional depois
// que ela aceita, até o fim do dia do atendimento.

namespace App\Dominio;

use DateTimeImmutable;

const LIMITE_INSTRUCOES = 300;

function normalizarInstrucoes(mixed $t): string
{
    $t = trim(texto($t));
    if (tam($t) > LIMITE_INSTRUCOES) {
        throw new RegraDeNegocioViolada('INSTRUCOES', 'As instruções de acesso vão até ' . LIMITE_INSTRUCOES . ' caracteres.');
    }
    return $t;
}

function novoLocal(array $d): array
{
    $endereco = trim(texto($d['endereco'] ?? ''));
    if (tam($endereco) < 5) throw new RegraDeNegocioViolada('ENDERECO', 'Informe o endereço do atendimento.');
    return ['endereco' => corta($endereco, 0, 200), 'instrucoes' => normalizarInstrucoes($d['instrucoes'] ?? '')];
}

/** Meia-noite (horário local) do fim do dia do atendimento. */
function fimDoDia(mixed $inicio): DateTimeImmutable
{
    $i = dt($inicio);
    return novaData((int) $i->format('Y'), (int) $i->format('n') - 1, (int) $i->format('j') + 1);
}

function localVisivelParaDiarista(array $a, mixed $agora): bool
{
    return in_array($a['status'], ['aceito', 'em_andamento', 'concluido'], true) && ms($agora) < ms(fimDoDia($a['inicio']));
}

function instrucoesEditaveis(array $a): bool
{
    return in_array($a['status'], ['solicitado', 'aceito'], true);
}
