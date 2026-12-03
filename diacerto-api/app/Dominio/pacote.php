<?php
// Pacote (RF11): compra explícita e paga de uma vez; preço travado na compra. O saldo sai dos
// atendimentos ligados ao pacote, nunca é guardado à parte.

namespace App\Dominio;

const PRAZO_DESISTENCIA_DIAS = 7; // CDC, art. 49

function novoPacote(array $d, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $servico = $d['precos'][$d['duracao']] ?? null;
    if (!$servico) throw new RegraDeNegocioViolada('DURACAO', 'Duração inválida para o pacote.');
    $unitario = calcularAtendimento(['servico' => $servico, 'transporte' => transporteParaRegiao($d['precos'], $d['regiao'] ?? null),
        'modalidade' => 'pacote', 'descontoPacote' => $d['precos']['descontoPacote'] ?? 0], $parametros);
    $agora = dt($d['agora']);
    // setMonth do JS: mesmo dia, N meses depois, com transbordo
    $validade = novaData((int) $agora->format('Y'), (int) $agora->format('n') - 1 + $parametros['pacote']['validadeMeses'], (int) $agora->format('j'),
        (int) $agora->format('G'), (int) $agora->format('i'))->setTime((int) $agora->format('G'), (int) $agora->format('i'), (int) $agora->format('s'), (int) $agora->format('u'));
    return [
        'id' => $d['id'], 'clienteId' => $d['clienteId'], 'diaristaId' => $d['diaristaId'], 'duracao' => $d['duracao'], 'total' => $parametros['pacote']['quantidade'],
        'unitario' => $unitario, 'totalPago' => $unitario['totalCliente'] * $parametros['pacote']['quantidade'], 'metodo' => ($d['metodo'] ?? null) === 'cartao' ? 'cartao' : 'pix',
        'compradoEm' => $agora, 'validade' => $validade, 'status' => 'ativo', 'autorizacao' => null, 'encerradoEm' => null, 'reembolso' => 0,
        'politicaCancelamento' => $parametros['cancelamento'],
    ];
}

function consomePacote(array $a): bool
{
    return in_array($a['status'], ['solicitado', 'aceito', 'em_andamento', 'concluido'], true)
        || ($a['status'] === 'cancelado' && ($a['taxaCancelamento'] ?? 0) > 0);
}

function situacaoDoPacote(array $p, array $atendimentos, mixed $agora): array
{
    $doPacote = filtra($atendimentos, fn ($a) => ($a['pacoteId'] ?? null) === $p['id']);
    $usados = count(array_filter($doPacote, __NAMESPACE__ . '\\consomePacote'));
    $agendados = count(array_filter($doPacote, fn ($a) => in_array($a['status'], ['solicitado', 'aceito', 'em_andamento'], true)));
    $realizados = $usados - $agendados;
    $saldo = max($p['total'] - $usados, 0);
    $vencido = ms($p['validade']) <= ms($agora);
    $ativo = $p['status'] === 'ativo';
    return [
        ...$p, 'usados' => $usados, 'agendados' => $agendados, 'realizados' => $realizados, 'saldo' => $saldo, 'vencido' => $vencido,
        'disponivel' => $ativo && !$vencido && $saldo > 0,
        'podeEncerrar' => $ativo && $saldo > 0 && $agendados === 0,
        'desistencia' => $ativo && $realizados === 0 && ms($agora) - ms($p['compradoEm']) <= PRAZO_DESISTENCIA_DIAS * 864e5,
        'valorReembolsavel' => $ativo ? $saldo * $p['unitario']['totalCliente'] : 0,
    ];
}

function encerrarPacote(array $situacao, mixed $agora): array
{
    if ($situacao['status'] !== 'ativo') throw new RegraDeNegocioViolada('PACOTE_ENCERRADO', 'Este pacote já foi encerrado.');
    if ($situacao['agendados'] > 0) {
        throw new RegraDeNegocioViolada('PACOTE_AGENDADOS', 'Há atendimentos marcados por este pacote. Cancele ou espere concluí-los antes de encerrar.');
    }
    if ($situacao['saldo'] <= 0) throw new RegraDeNegocioViolada('SEM_SALDO', 'Este pacote não tem saldo a devolver.');
    $pacote = $situacao;
    foreach (['usados', 'agendados', 'realizados', 'saldo', 'vencido', 'disponivel', 'podeEncerrar', 'desistencia', 'valorReembolsavel'] as $k) unset($pacote[$k]);
    return [...$pacote, 'status' => 'encerrado', 'encerradoEm' => dt($agora), 'reembolso' => $situacao['valorReembolsavel']];
}
