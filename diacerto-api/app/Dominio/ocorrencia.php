<?php
// Ocorrências de atendimento e reembolsos. A apuração ouve as duas partes; nada é descontado da
// diarista automaticamente.

namespace App\Dominio;

const TIPOS_OCORRENCIA = [
    'dano' => 'Dano material',
    'falta_diarista' => 'Falta da profissional',
    'atraso' => 'Atraso',
    'qualidade' => 'Qualidade do serviço',
    'seguranca' => 'Assédio ou risco no local',
    'acidente' => 'Acidente',
    'outro' => 'Outro',
];
const GRAVIDADES = ['leve' => 'Leve', 'moderada' => 'Moderada', 'grave' => 'Grave'];
const ABERTO_POR = ['cliente' => 'Cliente', 'diarista' => 'Profissional', 'operacao' => 'Operação'];
const POLITICA_REEMBOLSO = ['limiteDano' => 50000];

function novaOcorrencia(array $d): array
{
    if (!isset(TIPOS_OCORRENCIA[$d['tipo'] ?? ''])) throw new RegraDeNegocioViolada('TIPO', 'Tipo de ocorrência inválido.');
    if (!isset(GRAVIDADES[$d['gravidade'] ?? ''])) throw new RegraDeNegocioViolada('GRAVIDADE', 'Gravidade inválida.');
    if (!isset(ABERTO_POR[$d['abertoPor'] ?? ''])) throw new RegraDeNegocioViolada('ORIGEM', 'Informe quem relatou.');
    $descricao = trim(texto($d['descricao'] ?? ''));
    if (tam($descricao) < 10) throw new RegraDeNegocioViolada('DESCRICAO', 'Descreva o que aconteceu (ao menos 10 caracteres).');
    $gravidade = in_array($d['tipo'], ['seguranca', 'acidente'], true) ? 'grave' : $d['gravidade'];
    return ['id' => $d['id'], 'atendimentoId' => $d['atendimentoId'], 'tipo' => $d['tipo'], 'gravidade' => $gravidade, 'abertoPor' => $d['abertoPor'],
        'descricao' => corta($descricao, 0, 1000), 'status' => 'aberta', 'abertaEm' => dt($d['abertaEm']), 'resolvidaEm' => null, 'resolucao' => '', 'reembolso' => 0,
        'contestacao' => !empty($d['contestacao']), 'acolhidaEm' => null, 'responsavel' => '', 'acompanhamentos' => [], 'proximaAcao' => '', 'proximaAcaoAte' => null];
}

function textoEntre(mixed $v, int $min, int $max, string $codigo, string $mensagem): string
{
    $t = trim(texto($v));
    if (tam($t) < $min) throw new RegraDeNegocioViolada($codigo, $mensagem);
    return corta($t, 0, $max);
}

function proximoPasso(array $r, mixed $agora): array
{
    $proximaAcao = textoEntre($r['proximaAcao'] ?? null, 5, 300, 'PROXIMA_ACAO', 'Informe a próxima ação.');
    $prazo = !empty($r['prazo']) ? dtValida($r['prazo']) : null;
    if (!$prazo || ms($prazo) <= ms($agora)) {
        throw new RegraDeNegocioViolada('PRAZO', 'Informe um prazo futuro para a próxima ação.');
    }
    return ['proximaAcao' => $proximaAcao, 'proximaAcaoAte' => $prazo];
}

/** Acolhimento: responsável, medidas iniciais e próxima ação com prazo. Não encerra a ocorrência. */
function acolherOcorrencia(array $o, array $r): array
{
    if ($o['status'] !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
    if (!empty($o['acolhidaEm'])) throw new RegraDeNegocioViolada('JA_ACOLHIDA', 'Esta ocorrência já foi acolhida. Registre um acompanhamento.');
    $responsavel = textoEntre($r['responsavel'] ?? null, 3, 120, 'RESPONSAVEL', 'Informe quem é o responsável pelo caso.');
    $medidas = textoEntre($r['medidas'] ?? null, 10, 1000, 'MEDIDAS', 'Descreva o contato feito e as medidas iniciais (ao menos 10 caracteres).');
    $passo = proximoPasso($r, $r['agora']);
    return [...$o, 'acolhidaEm' => dt($r['agora']), 'responsavel' => $responsavel, ...$passo,
        'acompanhamentos' => [...($o['acompanhamentos'] ?? []), ['em' => dt($r['agora']), 'texto' => $medidas, 'proximaAcao' => $passo['proximaAcao'], 'prazo' => $passo['proximaAcaoAte'], 'por' => $r['por'] ?? null]]];
}

function acompanharOcorrencia(array $o, array $r): array
{
    if ($o['status'] !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
    if (empty($o['acolhidaEm'])) throw new RegraDeNegocioViolada('NAO_ACOLHIDA', 'Acolha a ocorrência antes de registrar acompanhamentos.');
    $feito = textoEntre($r['texto'] ?? null, 10, 1000, 'ACOMPANHAMENTO', 'Descreva o que foi feito (ao menos 10 caracteres).');
    $passo = proximoPasso($r, $r['agora']);
    return [...$o, ...$passo, 'acompanhamentos' => [...($o['acompanhamentos'] ?? []), ['em' => dt($r['agora']), 'texto' => $feito, 'proximaAcao' => $passo['proximaAcao'], 'prazo' => $passo['proximaAcaoAte'], 'por' => $r['por'] ?? null]]];
}

/** Atraso de resposta ou de próxima ação numa ocorrência grave aberta. */
function pendenciaDoAcompanhamento(array $o, mixed $agora, int|float $horasParaAcolher): ?string
{
    if ($o['gravidade'] !== 'grave' || $o['status'] !== 'aberta') return null;
    $limite = ms($o['abertaEm']) + $horasParaAcolher * 36e5;
    if (empty($o['acolhidaEm'])) return ms($agora) > $limite ? 'sem_acolhimento' : null;
    if (!empty($o['proximaAcaoAte']) && ms($o['proximaAcaoAte']) < ms($agora)) return 'acao_vencida';
    return null;
}

/** Encerra a ocorrência. Reembolso só em dano (até o limite) ou falta da profissional (até o valor pago). */
function resolverOcorrencia(array $o, array $r): array
{
    if ($o['status'] !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
    $resolucao = trim(texto($r['resolucao'] ?? ''));
    if (tam($resolucao) < 10) throw new RegraDeNegocioViolada('RESOLUCAO', 'Registre como foi resolvida, depois de ouvir as duas partes.');
    $n = numero($r['reembolso'] ?? 0);
    $reembolso = arred(is_nan((float) $n) ? 0 : $n);
    if ($reembolso < 0) throw new RegraDeNegocioViolada('REEMBOLSO', 'Reembolso inválido.');
    if ($reembolso > 0) {
        if ($o['tipo'] === 'dano' && $reembolso > POLITICA_REEMBOLSO['limiteDano']) {
            throw new RegraDeNegocioViolada('LIMITE_REEMBOLSO', 'A Política de Reembolso cobre danos de até R$ 500,00 por ocorrência.');
        }
        if ($o['tipo'] === 'falta_diarista' && $reembolso > $r['totalPago']) {
            throw new RegraDeNegocioViolada('LIMITE_REEMBOLSO', 'O reembolso por falta não pode passar do valor pago.');
        }
        if (!in_array($o['tipo'], ['dano', 'falta_diarista'], true)) {
            throw new RegraDeNegocioViolada('SEM_REEMBOLSO', 'Reembolso só para dano material ou falta da profissional.');
        }
    }
    return [...$o, 'status' => 'resolvida', 'resolucao' => corta($resolucao, 0, 1000), 'reembolso' => $reembolso, 'resolvidaEm' => dt($r['agora'])];
}
