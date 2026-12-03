<?php
// Indicação de profissionais: bônus único para quem indicou quando a indicada é aprovada e cumpre a
// qualificação. Um nível só; sem limite de indicações; conferido pelo CPF.

namespace App\Dominio;

const SITUACOES_DA_INDICACAO = [
    'pendente' => 'Cadastro em andamento',
    'em_qualificacao' => 'Aprovada, em qualificação',
    'bonus_pago' => 'Bônus pago',
    'nao_elegivel' => 'Não vale para bônus',
    'nao_aprovada' => 'Cadastro não aprovado',
    'expirada' => 'Prazo encerrado sem qualificação',
];

/** CPF só com dígitos, com os dígitos verificadores conferidos. */
function normalizarCpf(mixed $valor): string
{
    $cpf = preg_replace('/\D/', '', texto($valor));
    $invalido = fn () => new RegraDeNegocioViolada('CPF', 'CPF inválido.');
    if (!preg_match('/^\d{11}$/', $cpf) || preg_match('/^(\d)\1{10}$/', $cpf)) throw $invalido();
    $dv = function (int $n) use ($cpf) {
        $soma = 0;
        for ($i = 0; $i < $n; $i++) $soma += (int) $cpf[$i] * ($n + 1 - $i);
        $r = ($soma * 10) % 11;
        return $r === 10 ? 0 : $r;
    };
    if ($dv(9) !== (int) $cpf[9] || $dv(10) !== (int) $cpf[10]) throw $invalido();
    return $cpf;
}

function normalizarCodigoDeIndicacao(mixed $valor): ?string
{
    $codigo = preg_replace('/\s+/', '', mb_strtoupper(trim(texto($valor))));
    if ($codigo === '') return null;
    if (!preg_match('/^[A-Z0-9]{4,12}$/', $codigo)) throw new RegraDeNegocioViolada('CODIGO_INDICACAO', 'Código de indicação inválido.');
    return $codigo;
}

function elegibilidadeDaIndicada(array $d): array
{
    $cpf = $d['cpf'];
    $indicadoraCpf = $d['indicadoraCpf'] ?? null;
    if ($indicadoraCpf && $indicadoraCpf === $cpf) return ['elegivel' => false, 'motivo' => 'A profissional não pode indicar a si mesma.'];
    $limite = ms($d['agora']) - $d['inatividadeDias'] * 864e5;
    $recente = encontra($d['perfisAnteriores'], fn ($p) => ms($p['ultimaAtividade']) > $limite);
    if ($recente) return ['elegivel' => false, 'motivo' => "Este CPF já teve perfil ativo no DiaCerto nos últimos {$d['inatividadeDias']} dias."];
    return ['elegivel' => true, 'motivo' => ''];
}

/** Progresso da indicada na qualificação. */
function progressoDaIndicacao(array $d): array
{
    $ind = $d['indicacao'];
    $regras = $d['regras'];
    $inicio = ms($ind['aprovadaEm']);
    $fim = ms($ind['prazoAte']);
    $noPrazo = fn ($x) => ($t = ms($x)) >= $inicio && $t <= $fim;
    $validos = filtra($d['atendimentos'], fn ($a) => $a['status'] === 'concluido' && ($a['repasse']['status'] ?? null) === 'liberado'
        && $noPrazo($a['concluidoEm'] ?? $a['inicio']) && empty($d['celularesExcluidos'][$d['clientes'][$a['clienteId']]['celular'] ?? ''] ?? false));
    $avaliacoes = filtra(array_map(fn ($a) => $d['notas'][$a['id']] ?? null, $validos), fn ($n) => is_int($n) || is_float($n));
    $media = $avaliacoes ? arred(array_sum($avaliacoes) / count($avaliacoes) * 10) / 10 : null;
    $ids = array_flip(array_map(fn ($a) => $a['id'], $d['atendimentos']));
    $graves = count(filtra($d['ocorrencias'], fn ($o) => isset($ids[$o['atendimentoId']]) && $o['gravidade'] === 'grave' && $o['abertoPor'] !== 'diarista' && $noPrazo($o['abertaEm'])));
    $clientesDistintos = count(unicos(array_map(fn ($a) => $a['clienteId'], $validos)));
    $itens = [
        'atendimentos' => count($validos) >= $regras['atendimentos'],
        'clientes' => $clientesDistintos >= $regras['clientesDistintos'],
        'avaliacoes' => count($avaliacoes) >= $regras['avaliacoesMinimas'] && $media !== null && $media >= $regras['notaMinima'],
        'semGraves' => $graves === 0,
    ];
    return [
        'atendimentos' => count($validos), 'clientesDistintos' => $clientesDistintos, 'avaliacoes' => count($avaliacoes), 'media' => $media, 'graves' => $graves, 'itens' => $itens,
        'cumpre' => !in_array(false, $itens, true),
        'servicosPrestados' => count(filtra($d['atendimentos'], fn ($a) => $a['status'] === 'concluido')),
    ];
}

function nomeDaIndicada(mixed $nome): string
{
    $partes = filtra(preg_split('/\s+/u', trim(texto($nome))), fn ($p) => $p !== '');
    return count($partes) > 1 ? $partes[0] . ' ' . mb_substr(end($partes), 0, 1) . '.' : ($partes[0] ?? '');
}
