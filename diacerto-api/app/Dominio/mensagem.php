<?php
// RF18: mensagens dentro do atendimento. Telefone, e-mail e links de mensageiro são ocultados.

namespace App\Dominio;

const TAMANHO_MAXIMO_MENSAGEM = 1000;
const DIAS_APOS_ATENDIMENTO = 7;
const CONTATO_OCULTO = '[contato oculto]';
const CONVERSA_ABERTA_EM = ['solicitado', 'aceito', 'em_andamento', 'concluido', 'cancelado'];

const PADROES_DE_CONTATO = [
    '/[\w.+-]+@[\w-]+(\.[\w-]+)+/u', // e-mail
    '/(wa\.me|whatsapp\.com|t\.me|instagram\.com)\/\S*/iu', // links de mensageiro e rede social
    '/(\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?9?[\s.-]?\d{4}[\s.-]?\d{4}/u', // celular ou fixo com DDD
    '/\b\d[\d\s.-]{7,}\d\b/u', // sequência longa de dígitos
];

function ocultarContato(string $t): string
{
    foreach (PADROES_DE_CONTATO as $p) $t = preg_replace($p, CONTATO_OCULTO, $t);
    return $t;
}

function fimDoAtendimento(array $a): \DateTimeImmutable
{
    $i = dt($a['inicio']);
    return novaData((int) $i->format('Y'), (int) $i->format('n') - 1, (int) $i->format('j'), (int) $a['horaFim']);
}

/** A conversa abre com o pedido e fecha 7 dias depois do horário (ou do cancelamento). */
function conversaAberta(array $a, mixed $agora): bool
{
    if (!in_array($a['status'], CONVERSA_ABERTA_EM, true)) return false;
    $base = $a['status'] === 'cancelado' && !empty($a['cancelamento']['em']) ? dt($a['cancelamento']['em']) : fimDoAtendimento($a);
    return ms($agora) <= ms($base) + DIAS_APOS_ATENDIMENTO * 864e5;
}

function participa(array $a, array $pessoa): bool
{
    return ($pessoa['tipo'] ?? null) === 'cliente' ? $a['clienteId'] === ($pessoa['id'] ?? null)
        : (($pessoa['tipo'] ?? null) === 'diarista' && $a['diaristaId'] === ($pessoa['id'] ?? null));
}

function novaMensagem(array $d): array
{
    $a = $d['atendimento'];
    $autor = $d['autor'];
    if (!participa($a, $autor)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
    if (!conversaAberta($a, $d['agora'])) throw new RegraDeNegocioViolada('CONVERSA_FECHADA', 'A conversa deste atendimento está encerrada. Para um problema, use "Pedir ajuda".');
    $limpo = trim(texto($d['texto'] ?? ''));
    if ($limpo === '') throw new RegraDeNegocioViolada('MENSAGEM', 'Escreva a mensagem.');
    if (tam($limpo) > TAMANHO_MAXIMO_MENSAGEM) throw new RegraDeNegocioViolada('MENSAGEM', 'A mensagem pode ter até ' . TAMANHO_MAXIMO_MENSAGEM . ' caracteres.');
    $final = corta(ocultarContato($limpo), 0, TAMANHO_MAXIMO_MENSAGEM);
    return ['id' => $d['id'], 'atendimentoId' => $a['id'], 'autor' => ['tipo' => $autor['tipo'], 'id' => $autor['id']], 'texto' => $final,
        'contatoOculto' => $final !== $limpo, 'enviadaEm' => dt($d['agora']), 'lidaEm' => null];
}
