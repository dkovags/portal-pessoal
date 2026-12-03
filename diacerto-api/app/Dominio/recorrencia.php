<?php
// RF08: agendamento recorrente com a mesma profissional; gera os pedidos das próximas semanas.

namespace App\Dominio;

const FREQUENCIAS = ['semanal' => 'Toda semana', 'quinzenal' => 'A cada 15 dias'];
const HORIZONTE_RECORRENCIA_DIAS = 28;
const PASSO_RECORRENCIA = ['semanal' => 7, 'quinzenal' => 14];

function novaRecorrencia(array $d): array
{
    if (!isset(FREQUENCIAS[$d['frequencia'] ?? ''])) throw new RegraDeNegocioViolada('FREQUENCIA', 'Escolha toda semana ou a cada 15 dias.');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', texto($d['inicio'] ?? ''))) throw new RegraDeNegocioViolada('DATA', 'Escolha a data do primeiro atendimento.');
    return ['id' => $d['id'], 'clienteId' => $d['clienteId'], 'diaristaId' => $d['diaristaId'], 'inicio' => $d['inicio'], 'diaDaSemana' => diaDaSemana(deChave($d['inicio'])),
        'horaInicio' => $d['horaInicio'], 'duracao' => $d['duracao'], 'frequencia' => $d['frequencia'], 'metodo' => ($d['metodo'] ?? null) === 'cartao' ? 'cartao' : 'pix',
        'imovel' => $d['imovel'] ?? null, 'tarefas' => $d['tarefas'] ?? [], 'materiais' => $d['materiais'] ?? 'cliente', 'instrucoes' => $d['instrucoes'] ?? '',
        'observacoes' => $d['observacoes'] ?? '', 'ativa' => true, 'criadaEm' => dt($d['agora']), 'encerradaEm' => null, 'pulos' => []];
}

/** Datas da série entre a data inicial e o horizonte (inclusive). */
function datasDaRecorrencia(array $r, mixed $agora, int $horizonteDias = HORIZONTE_RECORRENCIA_DIAS): array
{
    $a = dt($agora);
    $ate = ms(novaData((int) $a->format('Y'), (int) $a->format('n') - 1, (int) $a->format('j') + $horizonteDias));
    $saida = [];
    $passo = PASSO_RECORRENCIA[$r['frequencia']];
    for ($d = deChave($r['inicio']); ms($d) <= $ate; $d = novaData((int) $d->format('Y'), (int) $d->format('n') - 1, (int) $d->format('j') + $passo)) {
        $saida[] = $d->format('Y-m-d');
    }
    return $saida;
}
