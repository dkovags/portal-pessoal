<?php
// Cadastro assistido: a operação conduz o cadastro com a candidata. Da verificação só se guarda o
// resultado e a data; cópias de documentos não ficam no sistema.

namespace App\Dominio;

const STATUS_CANDIDATURA = ['CONTATO' => 'contato', 'EM_CADASTRO' => 'em_cadastro', 'APROVADA' => 'aprovada', 'REPROVADA' => 'reprovada'];

const ITENS_VERIFICACAO = [
    ['id' => 'identidade', 'rotulo' => 'Documento com foto e selfie conferidos'],
    ['id' => 'certidao_pcdf', 'rotulo' => 'Certidão de antecedentes da Polícia Civil do DF'],
    ['id' => 'certidao_pf', 'rotulo' => 'Certidão de antecedentes da Polícia Federal'],
    ['id' => 'referencia_1', 'rotulo' => '1ª referência confirmada por telefone'],
    ['id' => 'referencia_2', 'rotulo' => '2ª referência confirmada por telefone'],
    ['id' => 'conversa', 'rotulo' => 'Conversa por vídeo ou presencial'],
];

const RESULTADOS = ['pendente', 'ok', 'nao_aprovado'];

const TAREFAS_CATALOGO = ['Limpeza geral', 'Banheiros', 'Cozinha', 'Roupa de cama', 'Passar roupas leves',
    'Organização de armários', 'Limpeza de manutenção'];

function novaCandidatura(array $dados): array
{
    $nome = trim(texto($dados['nome'] ?? ''));
    $celular = preg_replace('/\D/', '', texto($dados['celular'] ?? ''));
    if (tam($nome) < 3) throw new RegraDeNegocioViolada('NOME', 'Informe o nome completo.');
    if (!preg_match('/^\d{10,11}$/', $celular)) throw new RegraDeNegocioViolada('CELULAR', 'Informe o celular com DDD, só números.');
    $verificacao = [];
    foreach (ITENS_VERIFICACAO as $i) $verificacao[$i['id']] = ['resultado' => 'pendente', 'data' => null];
    return [
        'id' => $dados['id'], 'nome' => $nome, 'celular' => $celular, 'status' => 'contato',
        'regioes' => !empty($dados['regiao']) ? [$dados['regiao']] : [], 'regioesPreferenciais' => [], 'tarefas' => [], 'naoFaz' => '', 'anosExperiencia' => 0,
        'precos' => ['diaria' => 0, 'meiaDiaria' => 0, 'transporte' => 0, 'transportePorRegiao' => [], 'descontoPacote' => 0],
        'agenda' => ['diasDaSemana' => [], 'inicio' => 8, 'fim' => 17],
        'verificacao' => $verificacao,
        'aceiteConduta' => null, 'motivoReprovacao' => '', 'diaristaId' => null, 'email' => null, 'cpf' => null, 'codigoIndicacao' => null, 'indicadaPor' => null, 'aprovadaEm' => null,
    ];
}

/** O que ainda impede a aprovação. Vazia = pode aprovar. */
function pendenciasDaCandidatura(array $c, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $p = [];
    if (empty($c['cpf'])) $p[] = 'Informar o CPF.';
    if (!$c['regioes']) $p[] = 'Escolher ao menos uma região de atendimento.';
    if (!$c['tarefas']) $p[] = 'Escolher ao menos uma tarefa.';
    try {
        validarPrecosDaDiarista($c['precos'], $parametros);
    } catch (RegraDeNegocioViolada $e) {
        $p[] = $e->getMessage();
    }
    if (!$c['agenda']['diasDaSemana']) $p[] = 'Definir os dias de agenda inicial.';
    $j = $parametros['janela'];
    if ($c['agenda']['inicio'] < $j['inicio'] || $c['agenda']['fim'] > $j['fim'] || $c['agenda']['fim'] - $c['agenda']['inicio'] < 4) {
        $p[] = "O horário da agenda precisa ter ao menos 4 horas entre {$j['inicio']}h e {$j['fim']}h.";
    }
    foreach (ITENS_VERIFICACAO as $item) {
        $r = $c['verificacao'][$item['id']]['resultado'] ?? null;
        if ($r === 'nao_aprovado') $p[] = "Verificação não aprovada: {$item['rotulo']}.";
        elseif ($r !== 'ok') $p[] = "Verificação pendente: {$item['rotulo']}.";
    }
    if (empty($c['aceiteConduta'])) $p[] = 'Registrar o aceite do código de conduta.';
    return $p;
}

function iniciaisDe(string $nome): string
{
    $partes = preg_split('/\s+/u', trim($nome));
    $ini = mb_substr($partes[0] ?? '', 0, 1) . (count($partes) > 1 ? mb_substr(end($partes), 0, 1) : '');
    return mb_strtoupper($ini);
}

/** Primeiro nome e inicial do último sobrenome. */
function nomePublico(string $nome): string
{
    $partes = preg_split('/\s+/u', trim($nome));
    return count($partes) > 1 ? $partes[0] . ' ' . mb_strtoupper(mb_substr(end($partes), 0, 1)) . '.' : $partes[0];
}
