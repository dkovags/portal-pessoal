<?php
// Ciclo de vida de um atendimento. A confirmação por código só libera o pagamento e registra a
// ocorrência; não mede jornada nem gera penalidade.

namespace App\Dominio;

const STATUS = [
    'SOLICITADO' => 'solicitado',
    'ACEITO' => 'aceito',
    'RECUSADO' => 'recusado',
    'EM_ANDAMENTO' => 'em_andamento',
    'CONCLUIDO' => 'concluido',
    'CANCELADO' => 'cancelado',
];

const TRANSICOES = [
    'solicitado' => ['aceito', 'recusado', 'cancelado'],
    'aceito' => ['em_andamento', 'cancelado'],
    'em_andamento' => ['concluido'],
    'recusado' => [],
    'concluido' => [],
    'cancelado' => [],
];

const STATUS_ATIVOS = ['solicitado', 'aceito', 'em_andamento', 'concluido'];

function novoAtendimento(array $dados): array
{
    return [...$dados, 'status' => 'solicitado'];
}

function mudarStatus(array $a, string $novo): array
{
    if (!in_array($novo, TRANSICOES[$a['status']] ?? [], true)) {
        throw new RegraDeNegocioViolada('TRANSICAO_INVALIDA', "Não é possível passar de \"{$a['status']}\" para \"{$novo}\".");
    }
    return [...$a, 'status' => $novo];
}

/** Confirmação de chegada: o código vem do cliente. */
function confirmarChegada(?array $a, mixed $codigo): array
{
    if ($a === null || $codigo !== $a['codigoConfirmacao']) {
        throw new RegraDeNegocioViolada('CODIGO_INVALIDO', 'Código não confere. Peça o código ao cliente ou use "não consegui confirmar".');
    }
    return mudarStatus($a, 'em_andamento');
}

const LIMITE_REMARCACOES = 1;

/** Remarcação pelo cliente: uma vez, até 24h antes do horário original. */
function remarcarAtendimento(array $a, array $novo, int $horasMinimas = 24): array
{
    if (!in_array($a['status'], ['solicitado', 'aceito'], true)) {
        throw new RegraDeNegocioViolada('NAO_REMARCAVEL', 'Só dá para remarcar atendimentos ainda não iniciados.');
    }
    if (($a['remarcacoes'] ?? 0) >= LIMITE_REMARCACOES) {
        throw new RegraDeNegocioViolada('JA_REMARCADO', 'Este atendimento já foi remarcado uma vez. Cancele e faça uma nova reserva.');
    }
    if ((ms($a['inicio']) - ms($novo['agora'])) / 36e5 < $horasMinimas) {
        throw new RegraDeNegocioViolada('PRAZO_REMARCACAO', "A remarcação precisa ser feita até {$horasMinimas} horas antes do horário marcado.");
    }
    if (ms($novo['inicio']) <= ms($novo['agora'])) throw new RegraDeNegocioViolada('DATA_PASSADA', 'Escolha uma data futura.');
    return [...$a, 'inicio' => $novo['inicio'], 'horaInicio' => $novo['horaInicio'], 'horaFim' => $novo['horaFim'],
        'status' => 'solicitado', 'remarcacoes' => ($a['remarcacoes'] ?? 0) + 1];
}

// RF03: a profissional marca a conclusão; o cliente confirma ou contesta dentro do prazo.
const REPASSE = ['AGUARDANDO' => 'aguardando', 'LIBERADO' => 'liberado', 'CONTESTADO' => 'contestado', 'RETIDO' => 'retido'];

function concluirPelaDiarista(array $a, mixed $agora, int|float $horasParaContestar): array
{
    $concluido = mudarStatus($a, 'concluido');
    return [...$concluido, 'concluidoEm' => dt($agora),
        'repasse' => ['status' => 'aguardando', 'liberarEm' => agoraMais($agora, $horasParaContestar * 36e5), 'decididoEm' => null, 'origem' => null]];
}

function prazoDeContestacaoAberto(array $a, mixed $agora): bool
{
    return $a['status'] === 'concluido' && ($a['repasse']['status'] ?? null) === 'aguardando'
        && ms($agora) < ms($a['repasse']['liberarEm']);
}

function exigirPrazoDeConclusao(array $a, mixed $agora): void
{
    if ($a['status'] !== 'concluido' || ($a['repasse']['status'] ?? null) !== 'aguardando') {
        throw new RegraDeNegocioViolada('SEM_CONFIRMACAO_PENDENTE', 'Este atendimento não está esperando a sua confirmação.');
    }
    if (!prazoDeContestacaoAberto($a, $agora)) {
        throw new RegraDeNegocioViolada('PRAZO_CONTESTACAO', 'O prazo para confirmar ou contestar terminou. Se algo deu errado, peça ajuda.');
    }
}

function confirmarConclusao(array $a, mixed $agora): array
{
    exigirPrazoDeConclusao($a, $agora);
    return [...$a, 'repasse' => [...$a['repasse'], 'status' => 'liberado', 'decididoEm' => dt($agora), 'origem' => 'cliente']];
}

function contestarConclusao(array $a, mixed $agora): array
{
    exigirPrazoDeConclusao($a, $agora);
    return [...$a, 'repasse' => [...$a['repasse'], 'status' => 'contestado']];
}

function repasseVencido(array $a, mixed $agora): bool
{
    return $a['status'] === 'concluido' && ($a['repasse']['status'] ?? null) === 'aguardando'
        && ms($agora) >= ms($a['repasse']['liberarEm']);
}

function liberarPorPrazo(array $a, mixed $agora): array
{
    if (!repasseVencido($a, $agora)) throw new RegraDeNegocioViolada('REPASSE', 'O prazo deste repasse ainda não terminou.');
    return [...$a, 'repasse' => [...$a['repasse'], 'status' => 'liberado', 'decididoEm' => dt($agora), 'origem' => 'prazo']];
}

/** Decisão da operação sobre um repasse contestado. */
function decidirRepasse(array $a, mixed $decisao, mixed $agora): array
{
    if (($a['repasse']['status'] ?? null) !== 'contestado') throw new RegraDeNegocioViolada('REPASSE', 'Este repasse não está em contestação.');
    if (!in_array($decisao, ['liberar', 'reter'], true)) throw new RegraDeNegocioViolada('REPASSE', 'Decida se o repasse é liberado ou retido.');
    return [...$a, 'repasse' => [...$a['repasse'], 'status' => $decisao === 'liberar' ? 'liberado' : 'retido', 'decididoEm' => dt($agora), 'origem' => 'operacao']];
}
