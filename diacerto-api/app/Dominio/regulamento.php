<?php
// RF12: advertência, suspensão e descredenciamento com motivo, prazo de manifestação e decisão
// fundamentada. O efeito só começa depois da decisão (direito de defesa).

namespace App\Dominio;

const TIPOS_MEDIDA = ['advertencia' => 'Advertência', 'suspensao' => 'Suspensão', 'descredenciamento' => 'Descredenciamento'];
const PRAZO_MANIFESTACAO_DIAS = 5;
const STATUS_MEDIDA = ['aguardando' => 'Aguardando manifestação', 'aplicada' => 'Aplicada', 'arquivada' => 'Arquivada'];

function novaMedida(array $d): array
{
    $pessoa = $d['pessoa'] ?? null;
    if (!in_array($pessoa['tipo'] ?? null, ['diarista', 'cliente'], true) || empty($pessoa['id'])) throw new RegraDeNegocioViolada('MEDIDA', 'Informe a quem a medida se aplica.');
    $tipo = $d['tipo'] ?? '';
    if (!isset(TIPOS_MEDIDA[$tipo])) throw new RegraDeNegocioViolada('MEDIDA', 'Escolha advertência, suspensão ou descredenciamento.');
    $motivo = textoEntre($d['motivo'] ?? null, 20, 1000, 'MOTIVO', 'Descreva os fatos e a regra descumprida (ao menos 20 caracteres). A pessoa vai ler.');
    $dias = $tipo === 'suspensao' ? (array_key_exists('suspensaoDias', $d) ? numero($d['suspensaoDias']) : NAN) : null;
    if ($tipo === 'suspensao' && (!inteiro($dias) || $dias < 1 || $dias > 90)) {
        throw new RegraDeNegocioViolada('MEDIDA', 'A suspensão vai de 1 a 90 dias.');
    }
    return ['id' => $d['id'], 'pessoa' => ['tipo' => $pessoa['tipo'], 'id' => $pessoa['id']], 'tipo' => $tipo, 'motivo' => $motivo,
        'suspensaoDias' => $dias === null ? null : (int) $dias, 'ocorrenciaId' => $d['ocorrenciaId'] ?? null,
        'abertaPor' => $d['autor'] ?? null, 'abertaEm' => dt($d['agora']), 'prazoManifestacao' => agoraMais($d['agora'], PRAZO_MANIFESTACAO_DIAS * 864e5),
        'manifestacao' => null, 'manifestadaEm' => null, 'status' => 'aguardando', 'decisao' => null, 'fundamentacao' => '', 'decididaPor' => null,
        'decididaEm' => null, 'vigenteAte' => null];
}

function manifestar(array $m, mixed $textoManifestacao, mixed $agora): array
{
    if ($m['status'] !== 'aguardando') throw new RegraDeNegocioViolada('MEDIDA', 'Esta medida já foi decidida.');
    if (!empty($m['manifestacao'])) throw new RegraDeNegocioViolada('MEDIDA', 'Você já enviou a sua manifestação.');
    if (ms($agora) > ms($m['prazoManifestacao'])) throw new RegraDeNegocioViolada('PRAZO', 'O prazo para se manifestar terminou. Fale com a operação.');
    return [...$m, 'manifestacao' => textoEntre($textoManifestacao, 10, 2000, 'MANIFESTACAO', 'Escreva a sua versão (ao menos 10 caracteres).'), 'manifestadaEm' => dt($agora)];
}

function decidirMedida(array $m, array $r): array
{
    if ($m['status'] !== 'aguardando') throw new RegraDeNegocioViolada('MEDIDA', 'Esta medida já foi decidida.');
    if (empty($m['manifestacao']) && ms($r['agora']) <= ms($m['prazoManifestacao'])) {
        throw new RegraDeNegocioViolada('PRAZO', 'Espere a manifestação ou o fim do prazo (' . dt($m['prazoManifestacao'])->format('d/m/Y') . ').');
    }
    $decisao = $r['decisao'] ?? null;
    if (!in_array($decisao, ['aplicar', 'arquivar'], true)) throw new RegraDeNegocioViolada('MEDIDA', 'Decida aplicar ou arquivar.');
    $f = textoEntre($r['fundamentacao'] ?? null, 20, 2000, 'FUNDAMENTACAO', 'Fundamente a decisão, considerando a manifestação (ao menos 20 caracteres).');
    $aplicada = $decisao === 'aplicar';
    return [...$m, 'status' => $aplicada ? 'aplicada' : 'arquivada', 'decisao' => $decisao, 'fundamentacao' => $f, 'decididaPor' => $r['autor'] ?? null,
        'decididaEm' => dt($r['agora']), 'vigenteAte' => $aplicada && $m['tipo'] === 'suspensao' ? agoraMais($r['agora'], $m['suspensaoDias'] * 864e5) : null];
}

/** Restrição em vigor: descredenciamento, suspensão (com data) ou null. */
function restricaoVigente(array $medidas, mixed $agora): ?array
{
    $aplicadas = filtra($medidas, fn ($m) => $m['status'] === 'aplicada');
    if (algum($aplicadas, fn ($m) => $m['tipo'] === 'descredenciamento')) return ['tipo' => 'descredenciamento', 'ate' => null];
    $susp = ordenar(filtra($aplicadas, fn ($m) => $m['tipo'] === 'suspensao' && !empty($m['vigenteAte']) && ms($agora) < ms($m['vigenteAte'])),
        fn ($a, $b) => ms($b['vigenteAte']) - ms($a['vigenteAte']))[0] ?? null;
    return $susp ? ['tipo' => 'suspensao', 'ate' => $susp['vigenteAte']] : null;
}
