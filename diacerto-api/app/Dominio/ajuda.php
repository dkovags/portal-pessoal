<?php
// Perguntas frequentes, base de respostas e registro de dúvidas. A base é a fonte única: a página
// pública mostra só o que está aprovado. As dúvidas registradas não identificam ninguém.

namespace App\Dominio;

const CATEGORIAS_DE_AJUDA = [
    'como_funciona' => 'Como funciona', 'preco' => 'Preço e taxas', 'pagamento' => 'Pagamento', 'cancelamento' => 'Cancelamento e faltas',
    'pacote' => 'Pacote e recorrência', 'regioes' => 'Regiões', 'seguranca' => 'Segurança e problemas', 'profissionais' => 'Para profissionais',
    'dados' => 'Dados pessoais', 'avaliacoes' => 'Avaliações', 'outro' => 'Outros assuntos',
];
const PUBLICOS_DE_AJUDA = ['todos' => 'Todos', 'cliente' => 'Clientes', 'profissional' => 'Profissionais'];
const SITUACOES_DE_RESPOSTA = ['rascunho' => 'Rascunho', 'aprovada' => 'Aprovada', 'aposentada' => 'Aposentada'];
const CANAIS_DE_DUVIDA = ['whatsapp' => 'WhatsApp', 'app' => 'Aplicativo', 'email' => 'E-mail', 'telefone' => 'Telefone', 'outro' => 'Outro'];
const PERFIS_DE_DUVIDA = ['cliente' => 'Cliente', 'profissional' => 'Profissional', 'visitante' => 'Visitante'];

function textoAjuda(mixed $v, int $min, int $max, string $codigo, string $mensagem): string
{
    $t = preg_replace('/\s+\n/u', "\n", trim(texto($v)));
    if (tam($t) < $min || tam($t) > $max) throw new RegraDeNegocioViolada($codigo, $mensagem);
    return $t;
}

function daLista(array $lista, mixed $v, string $codigo, string $mensagem): string
{
    if (!is_string($v) || !array_key_exists($v, $lista)) throw new RegraDeNegocioViolada($codigo, $mensagem);
    return $v;
}

/** Cria ou edita uma resposta da base. Toda edição volta para rascunho. */
function salvarResposta(?array $anterior, array $d): array
{
    $brutas = is_array($d['variacoes'] ?? null) ? $d['variacoes'] : explode("\n", texto($d['variacoes'] ?? ''));
    $variacoes = array_map(fn ($v) => corta($v, 0, 200), array_slice(filtra(array_map(fn ($v) => trim(texto($v)), $brutas), fn ($v) => $v !== ''), 0, 10));
    $ordem = numero($d['ordem'] ?? null);
    if (!array_key_exists('ordem', $d)) $ordem = NAN;
    $r = [
        'id' => $d['id'],
        'pergunta' => textoAjuda($d['pergunta'] ?? null, 5, 200, 'PERGUNTA', 'Escreva a pergunta (5 a 200 caracteres).'),
        'variacoes' => $variacoes,
        'resposta' => textoAjuda($d['resposta'] ?? null, 20, 2000, 'RESPOSTA', 'Escreva a resposta (20 a 2.000 caracteres).'),
        'fonte' => corta(trim(texto($d['fonte'] ?? '')), 0, 200),
        'categoria' => daLista(CATEGORIAS_DE_AJUDA, $d['categoria'] ?? null, 'CATEGORIA', 'Categoria inválida.'),
        'publico' => daLista(PUBLICOS_DE_AJUDA, $d['publico'] ?? 'todos', 'PUBLICO', 'Público inválido.'),
        'ordem' => inteiro($ordem) ? (int) $ordem : ($anterior['ordem'] ?? 100),
        'situacao' => 'rascunho',
        'criadaEm' => $anterior['criadaEm'] ?? dt($d['agora']),
        'atualizadaEm' => dt($d['agora']),
        'atualizadaPor' => $d['autor'] ?? null,
        'aprovadaEm' => null,
        'aprovadaPor' => null,
        'versao' => ($anterior['versao'] ?? 0) + 1,
    ];
    if ($r['fonte'] === '') throw new RegraDeNegocioViolada('FONTE', 'Indique a fonte da resposta (regra, termo ou política).');
    return $r;
}

function aprovarResposta(array $r, array $q): array
{
    if ($r['situacao'] !== 'rascunho') throw new RegraDeNegocioViolada('SITUACAO', 'Só uma resposta em rascunho pode ser aprovada.');
    return [...$r, 'situacao' => 'aprovada', 'aprovadaEm' => dt($q['agora']), 'aprovadaPor' => $q['autor'] ?? null];
}

function aposentarResposta(array $r, array $q): array
{
    if ($r['situacao'] === 'aposentada') throw new RegraDeNegocioViolada('SITUACAO', 'Esta resposta já está aposentada.');
    return [...$r, 'situacao' => 'aposentada', 'atualizadaEm' => dt($q['agora']), 'atualizadaPor' => $q['autor'] ?? null];
}

function normalizarBusca(mixed $s): string
{
    $s = mb_strtolower(texto($s));
    $s = \Normalizer::normalize($s, \Normalizer::FORM_D);
    $s = preg_replace('/[\x{0300}-\x{036f}]/u', '', $s);
    return preg_replace('/[^a-z0-9 ]+/', ' ', $s);
}

const PALAVRAS_VAZIAS = ['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'um', 'uma', 'para', 'por', 'com', 'que', 'se', 'eu', 'meu', 'minha', 'como', 'qual', 'quando', 'posso', 'tem', 'ser'];

function palavrasDe(mixed $s): array
{
    return filtra(explode(' ', normalizarBusca($s)), fn ($p) => strlen($p) > 1 && !in_array($p, PALAVRAS_VAZIAS, true));
}

/** Busca simples nas respostas aprovadas: título pesa 3, corpo pesa 1. */
function perguntasPublicadas(array $respostas, array $f = []): array
{
    $termo = $f['termo'] ?? '';
    $publico = $f['publico'] ?? null;
    $visiveis = filtra($respostas, fn ($r) => $r['situacao'] === 'aprovada' && (!$publico || $r['publico'] === 'todos' || $r['publico'] === $publico));
    $cats = array_keys(CATEGORIAS_DE_AJUDA);
    $ord = fn ($a, $b) => (array_search($a['categoria'], $cats, true) - array_search($b['categoria'], $cats, true)) ?: ($a['ordem'] - $b['ordem']);
    $busca = palavrasDe($termo);
    if (!$busca) return ordenar($visiveis, $ord);
    $comPontos = [];
    foreach ($visiveis as $r) {
        $titulo = unicos(palavrasDe(implode(' ', [$r['pergunta'], ...$r['variacoes']])));
        $corpo = unicos(palavrasDe($r['resposta']));
        $pontos = 0;
        foreach ($busca as $p) {
            $pontos += (algum($titulo, fn ($t) => str_starts_with($t, $p)) ? 3 : 0) + (algum($corpo, fn ($t) => str_starts_with($t, $p)) ? 1 : 0);
        }
        if ($pontos > 0) $comPontos[] = ['r' => $r, 'pontos' => $pontos];
    }
    return mapeia(ordenar($comPontos, fn ($a, $b) => ($b['pontos'] - $a['pontos']) ?: $ord($a['r'], $b['r'])), fn ($x) => $x['r']);
}

/** Registro de uma dúvida recebida pela operação, sem identificar quem perguntou. */
function novaDuvida(array $d): array
{
    $minutos = numero($d['minutos'] ?? 0);
    if (!inteiro($minutos) || $minutos < 0 || $minutos > 600) throw new RegraDeNegocioViolada('MINUTOS', 'Minutos de atendimento: um número inteiro de 0 a 600.');
    $recebidaEm = !empty($d['recebidaEm']) ? dtValida($d['recebidaEm']) : dt($d['agora']);
    if (!$recebidaEm || ms($recebidaEm) > ms($d['agora']) + 6e4) {
        throw new RegraDeNegocioViolada('DATA', 'A data de recebimento não pode estar no futuro.');
    }
    $perguntaOriginal = textoAjuda($d['pergunta'] ?? null, 5, 500, 'PERGUNTA', 'Escreva a dúvida (5 a 500 caracteres), sem nome, telefone ou endereço.');
    $respostaOriginal = corta(trim(texto($d['resposta'] ?? '')), 0, 1000);
    $pergunta = ocultarContato($perguntaOriginal);
    $resposta = ocultarContato($respostaOriginal);
    return [
        'id' => $d['id'], 'recebidaEm' => $recebidaEm,
        'canal' => daLista(CANAIS_DE_DUVIDA, $d['canal'] ?? null, 'CANAL', 'Canal inválido.'),
        'perfil' => daLista(PERFIS_DE_DUVIDA, $d['perfil'] ?? null, 'PERFIL', 'Perfil inválido.'),
        'categoria' => daLista(CATEGORIAS_DE_AJUDA, $d['categoria'] ?? null, 'CATEGORIA', 'Categoria inválida.'),
        'pergunta' => $pergunta, 'resposta' => $resposta, 'contatoOculto' => $pergunta !== $perguntaOriginal || $resposta !== $respostaOriginal,
        'minutos' => (int) $minutos, 'respostaId' => ($d['respostaId'] ?? null) ?: null, 'atendente' => $d['atendente'] ?? null, 'registradaEm' => dt($d['agora']),
    ];
}

function resumoDasDuvidas(array $duvidas): array
{
    $contar = function ($campo) use ($duvidas) {
        $m = [];
        foreach ($duvidas as $d) $m[$d[$campo]] = ($m[$d[$campo]] ?? 0) + 1;
        return objeto($m);
    };
    $minutos = array_sum(array_column($duvidas, 'minutos'));
    return [
        'total' => count($duvidas), 'porCategoria' => $contar('categoria'), 'porCanal' => $contar('canal'),
        'minutos' => $minutos, 'minutosMedios' => $duvidas ? arred($minutos / count($duvidas) * 10) / 10 : 0,
        'semRespostaNaBase' => count(filtra($duvidas, fn ($d) => empty($d['respostaId']))),
    ];
}
