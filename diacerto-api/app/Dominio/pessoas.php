<?php
// Perfis de acesso (acesso.js), avaliações (avaliacao.js), documentos legais (documentos.js),
// trilha de auditoria (auditoria.js) e direitos do titular (titular.js).

namespace App\Dominio;

// ---- acesso: cada e-mail (conta Google) tem um papel. Diaristas são autônomas, não empregadas.
const PAPEIS = ['operacao' => 'Operação', 'cliente' => 'Cliente', 'diarista' => 'Diarista'];

function normalizarEmail(mixed $email): string
{
    $e = mb_strtolower(trim(texto($email)));
    if (!preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u', $e)) throw new RegraDeNegocioViolada('EMAIL', 'Informe um e-mail válido (a conta Google da pessoa).');
    return $e;
}

function novoPerfil(array $p): array
{
    $papel = $p['papel'] ?? '';
    if (!isset(PAPEIS[$papel])) throw new RegraDeNegocioViolada('PAPEL', 'Papel inválido.');
    if ($papel === 'cliente' && empty($p['clienteId'])) throw new RegraDeNegocioViolada('CLIENTE', 'Perfil de cliente precisa do cadastro do cliente.');
    if ($papel === 'diarista' && empty($p['diaristaId'])) throw new RegraDeNegocioViolada('DIARISTA', 'Perfil de diarista precisa do perfil da profissional.');
    return ['email' => normalizarEmail($p['email'] ?? ''), 'papel' => $papel,
        'clienteId' => $papel === 'cliente' ? $p['clienteId'] : null, 'diaristaId' => $papel === 'diarista' ? $p['diaristaId'] : null];
}

function normalizarCelular(mixed $celular): string
{
    $c = preg_replace('/\D/', '', texto($celular));
    if (!preg_match('/^\d{10,11}$/', $c)) throw new RegraDeNegocioViolada('CELULAR', 'Informe o celular com DDD.');
    return $c;
}

function novoCliente(array $d): array
{
    $nome = trim(texto($d['nome'] ?? ''));
    $endereco = trim(texto($d['endereco'] ?? ''));
    $regiao = trim(texto($d['regiao'] ?? ''));
    if (tam($nome) < 3) throw new RegraDeNegocioViolada('NOME', 'Informe o nome do cliente.');
    if (tam($endereco) < 5) throw new RegraDeNegocioViolada('ENDERECO', 'Informe o endereço (quadra, bloco e apartamento).');
    if ($regiao === '') throw new RegraDeNegocioViolada('REGIAO', 'Informe a região.');
    return ['id' => $d['id'] ?? null, 'nome' => corta($nome, 0, 120), 'endereco' => corta($endereco, 0, 200), 'regiao' => $regiao,
        'celular' => !empty($d['celular']) ? normalizarCelular($d['celular']) : null];
}

// ---- avaliação: uma por lado, só de atendimento concluído e até 30 dias depois.
const PRAZO_AVALIACAO_DIAS = 30;
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function novaAvaliacao(array $d): array
{
    $a = $d['atendimento'];
    if ($a['status'] !== 'concluido') throw new RegraDeNegocioViolada('NAO_CONCLUIDO', 'Só dá para avaliar depois que o atendimento termina.');
    if (!empty($d['jaAvaliado'])) throw new RegraDeNegocioViolada('JA_AVALIADO', 'Este atendimento já foi avaliado.');
    $fim = ms($a['concluidoEm'] ?? $a['inicio']);
    if (ms($d['agora']) - $fim > PRAZO_AVALIACAO_DIAS * 864e5) {
        throw new RegraDeNegocioViolada('PRAZO_AVALIACAO', 'A avaliação pode ser feita até ' . PRAZO_AVALIACAO_DIAS . ' dias depois do atendimento.');
    }
    $nota = array_key_exists('nota', $d) ? numero($d['nota']) : NAN;
    if (!inteiro($nota) || $nota < 1 || $nota > 5) throw new RegraDeNegocioViolada('NOTA', 'Escolha uma nota de 1 a 5.');
    return ['atendimentoId' => $a['id'], 'lado' => $d['lado'], 'nota' => (int) $nota, 'comentario' => corta(trim(texto($d['comentario'] ?? '')), 0, 300), 'criadaEm' => dt($d['agora'])];
}

/** Texto público da avaliação no perfil da profissional (sem identificar o cliente). */
function avaliacaoPublica(array $av, ?array $cliente): array
{
    $q = dt($av['criadaEm']);
    return ['nota' => $av['nota'], 'texto' => $av['comentario'],
        'autor' => 'Cliente ' . (!empty($cliente['regiao']) ? "da região {$cliente['regiao']}" : 'do DiaCerto'),
        'mes' => MESES_CURTOS[(int) $q->format('n') - 1] . '/' . $q->format('Y')];
}

// ---- documentos legais (RF14): a versão muda quando o texto muda.
const DOCUMENTOS_LEGAIS = [
    'termos-cliente' => ['titulo' => 'Termos de uso para clientes', 'versao' => '2026-11-27'],
    'termos-profissional' => ['titulo' => 'Termos de uso para profissionais', 'versao' => '2026-11-29'],
    'privacidade' => ['titulo' => 'Política de privacidade', 'versao' => '2026-11-27'],
];

const DOCUMENTOS_POR_PAPEL = [
    'cliente' => ['termos-cliente', 'privacidade'],
    'diarista' => ['termos-profissional', 'privacidade'],
    'operacao' => [],
];

function aceitesPendentes(?string $papel, array $aceites): array
{
    $saida = [];
    foreach (DOCUMENTOS_POR_PAPEL[$papel] ?? [] as $id) {
        $doc = DOCUMENTOS_LEGAIS[$id];
        if (!algum($aceites, fn ($a) => $a['documento'] === $id && $a['versao'] === $doc['versao'])) {
            $saida[] = ['documento' => $id, 'titulo' => $doc['titulo'], 'versao' => $doc['versao']];
        }
    }
    return $saida;
}

function validarAceites(?string $papel, mixed $aceitos): array
{
    foreach (DOCUMENTOS_POR_PAPEL[$papel] ?? [] as $id) {
        if (($aceitos[$id] ?? null) !== DOCUMENTOS_LEGAIS[$id]['versao']) {
            throw new RegraDeNegocioViolada('ACEITE', 'Leia e aceite: ' . DOCUMENTOS_LEGAIS[$id]['titulo'] . '.');
        }
    }
    return mapeia(DOCUMENTOS_POR_PAPEL[$papel] ?? [], fn ($id) => ['documento' => $id, 'versao' => DOCUMENTOS_LEGAIS[$id]['versao']]);
}

// ---- auditoria (RF15): só registra; não muda dado nenhum.
const ACOES_AUDITADAS = [
    'concederAcesso' => 'Concedeu acesso', 'removerAcesso' => 'Removeu acesso', 'cadastrarCliente' => 'Cadastrou cliente',
    'aprovarCandidatura' => 'Aprovou cadastro', 'reprovarCandidatura' => 'Reprovou cadastro', 'registrarAceiteDaConduta' => 'Registrou aceite da conduta',
    'resolverOcorrencia' => 'Resolveu ocorrência', 'registrarOcorrencia' => 'Registrou ocorrência', 'alterarParametros' => 'Mudou parâmetros',
    'salvarCupom' => 'Salvou cupom', 'liberarRepassesVencidos' => 'Liberou repasses', 'abrirMedida' => 'Abriu medida', 'decidirMedida' => 'Decidiu medida',
    'responderSolicitacaoTitular' => 'Respondeu pedido LGPD',
    'salvarRespostaDeAjuda' => 'Salvou resposta da base', 'aprovarRespostaDeAjuda' => 'Aprovou resposta da base', 'aposentarRespostaDeAjuda' => 'Aposentou resposta da base',
    'registrarDuvida' => 'Registrou dúvida',
];

function registroDeAuditoria(array $d): array
{
    $args = $d['args'] ?? [];
    $resultado = $d['resultado'] ?? null;
    $p = $args[0] ?? null;
    $alvo = is_string($p) ? $p
        : (is_array($p) ? ($p['email'] ?? $p['solicitacaoId'] ?? $p['ocorrenciaId'] ?? $p['medidaId'] ?? $p['codigo'] ?? $p['pessoa']['id'] ?? null) : null)
            ?? (is_array($resultado) ? ($resultado['id'] ?? $resultado['codigo'] ?? null) : null);
    // argumento {} vindo do navegador chega como array vazio: no resumo volta a ser {}
    $args = array_map(fn ($a) => $a === [] ? new \stdClass() : $a, $args);
    $resumo = json_encode(paraJson(['args' => $args,
        'resultado' => is_array($resultado) ? ($resultado['id'] ?? $resultado['status'] ?? null) : null]), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $detalhes = tam($resumo) > 1500 ? corta($resumo, 0, 1500) . '…' : $resumo;
    return ['em' => dt($d['agora']), 'autor' => $d['autor'], 'acao' => $d['acao'], 'alvo' => $alvo, 'detalhes' => $detalhes];
}

// ---- titular de dados (RF16, art. 18 da LGPD)
const TIPOS_SOLICITACAO = [
    'exclusao' => 'Exclusão dos meus dados', 'correcao' => 'Correção de dados', 'informacao' => 'Informação sobre compartilhamento',
    'revogacao' => 'Revogação de consentimento', 'outro' => 'Outro pedido',
];
const PRAZO_RESPOSTA_DIAS = 15;
const REMOVIDO = 'Dado removido a pedido do titular';

function novaSolicitacao(array $d): array
{
    $pessoa = $d['pessoa'] ?? null;
    if (!in_array($pessoa['tipo'] ?? null, ['cliente', 'diarista'], true) || empty($pessoa['id'])) throw new RegraDeNegocioViolada('SOLICITACAO', 'Pessoa não identificada.');
    $tipo = $d['tipo'] ?? '';
    if (!isset(TIPOS_SOLICITACAO[$tipo])) throw new RegraDeNegocioViolada('SOLICITACAO', 'Escolha o tipo de pedido.');
    $det = trim(texto($d['detalhes'] ?? ''));
    if ($tipo !== 'exclusao' && tam($det) < 10) throw new RegraDeNegocioViolada('SOLICITACAO', 'Conte o que você precisa (ao menos 10 caracteres).');
    return ['id' => $d['id'], 'pessoa' => ['tipo' => $pessoa['tipo'], 'id' => $pessoa['id']], 'tipo' => $tipo, 'detalhes' => corta($det, 0, 1000), 'criadaEm' => dt($d['agora']),
        'prazo' => agoraMais($d['agora'], PRAZO_RESPOSTA_DIAS * 864e5), 'status' => 'aberta', 'resposta' => '', 'respondidaPor' => null, 'respondidaEm' => null];
}

function responderSolicitacao(array $s, array $r): array
{
    if ($s['status'] !== 'aberta') throw new RegraDeNegocioViolada('SOLICITACAO', 'Este pedido já foi respondido.');
    if (!in_array($r['status'] ?? null, ['atendida', 'negada'], true)) throw new RegraDeNegocioViolada('SOLICITACAO', 'Responda como atendido ou negado.');
    $t = trim(texto($r['resposta'] ?? ''));
    if (tam($t) < 10) throw new RegraDeNegocioViolada('RESPOSTA', 'Escreva a resposta para a pessoa (ao menos 10 caracteres).');
    return [...$s, 'status' => $r['status'], 'resposta' => corta($t, 0, 2000), 'respondidaPor' => $r['autor'] ?? null, 'respondidaEm' => dt($r['agora'])];
}
