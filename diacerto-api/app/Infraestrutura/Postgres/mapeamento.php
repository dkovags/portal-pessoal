<?php
// Conversão entre as linhas do schema diacerto e os arrays usados pela aplicação.

namespace App\Infraestrutura\Postgres;

use function App\Dominio\{chaveDia, deChave, dt, paraJson};

/** Objeto JSON mesmo quando o array está vazio ou tem chaves 0..n (mapas como agenda e transporte). */
function mapa(mixed $a): object
{
    return (object) ($a ?? []);
}

function iso(mixed $d): ?string
{
    return $d ? paraJson(dt($d)) : null;
}

function diaristaDeLinha(array $l): array
{
    $disp = [];
    foreach ($l['disponibilidade'] ?? [] as $x) $disp[$x['data']] = ['inicio' => $x['hora_inicio'], 'fim' => $x['hora_fim']];
    return [
        'id' => $l['id'], 'nome' => $l['nome'], 'iniciais' => $l['iniciais'], 'anosExperiencia' => $l['anos_experiencia'],
        'regioes' => $l['regioes'] ?? [], 'regioesPreferenciais' => $l['regioes_preferenciais'] ?? [], 'tarefas' => $l['tarefas'] ?? [], 'naoFaz' => $l['nao_faz'] ?? '',
        'precos' => ['diaria' => $l['diaria'], 'meiaDiaria' => $l['meia_diaria'], 'transporte' => $l['transporte'], 'transportePorRegiao' => $l['transporte_por_regiao'] ?? [],
            'descontoPacote' => (float) $l['desconto_pacote'] == (int) $l['desconto_pacote'] ? (int) $l['desconto_pacote'] : (float) $l['desconto_pacote']],
        'disponibilidade' => $disp,
        'verificacao' => !empty($l['verificacao_data']) ? ['data' => $l['verificacao_data'], 'resultado' => $l['verificacao_resultado']] : null,
        'avaliacoes' => array_map(fn ($a) => ['nota' => $a['nota'] + 0, 'texto' => $a['texto'], 'autor' => $a['autor'], 'mes' => $a['mes']], $l['avaliacoes'] ?? []),
        'levaMateriais' => !empty($l['leva_materiais']),
        'agendaSemanal' => $l['agenda_semanal'] ?? [], 'folgas' => $l['folgas'] ?? [], 'pausadoAte' => $l['pausado_ate'] ?? null,
    ];
}

function linhaDeDiarista(array $d): array
{
    return [
        'id' => $d['id'], 'nome' => $d['nome'], 'iniciais' => $d['iniciais'], 'anos_experiencia' => $d['anosExperiencia'],
        'regioes' => array_values($d['regioes']), 'regioes_preferenciais' => array_values($d['regioesPreferenciais'] ?? []), 'tarefas' => array_values($d['tarefas']), 'nao_faz' => $d['naoFaz'],
        'diaria' => $d['precos']['diaria'], 'meia_diaria' => $d['precos']['meiaDiaria'], 'transporte' => $d['precos']['transporte'],
        'transporte_por_regiao' => mapa($d['precos']['transportePorRegiao'] ?? []), 'desconto_pacote' => $d['precos']['descontoPacote'],
        'verificacao_data' => $d['verificacao']['data'] ?? null, 'verificacao_resultado' => $d['verificacao']['resultado'] ?? null,
        'leva_materiais' => !empty($d['levaMateriais']),
        'agenda_semanal' => mapa($d['agendaSemanal'] ?? []), 'folgas' => array_values($d['folgas'] ?? []), 'pausado_ate' => $d['pausadoAte'] ?? null,
    ];
}

function atendimentoDeLinha(array $l): array
{
    $a = [
        'id' => $l['id'], 'clienteId' => $l['cliente_id'], 'diaristaId' => $l['diarista_id'],
        'inicio' => deChave($l['data'], (int) $l['hora_inicio']), 'horaInicio' => $l['hora_inicio'], 'horaFim' => $l['hora_fim'],
        'duracao' => $l['duracao'], 'modalidade' => $l['modalidade'], 'status' => $l['status'], 'metodo' => $l['metodo'],
        'observacoes' => $l['observacoes'] ?? '', 'codigoConfirmacao' => $l['codigo_confirmacao'],
    ];
    if (!empty($l['autorizacao'])) $a['autorizacao'] = $l['autorizacao'];
    if (!empty($l['concluido_em'])) $a['concluidoEm'] = dt($l['concluido_em']);
    $a += [
        'remarcacoes' => $l['remarcacoes'] ?? 0, 'pacoteId' => $l['pacote_id'] ?? null, 'taxaCancelamento' => $l['taxa_cancelamento'] ?? 0,
    ];
    if (!empty($l['politica_cancelamento'])) $a['politicaCancelamento'] = $l['politica_cancelamento'];
    $a += [
        'imovel' => $l['imovel'] ?? null, 'tarefas' => $l['tarefas'] ?? [], 'materiais' => $l['materiais'] ?? 'cliente',
        'cancelamento' => !empty($l['cancelado_por']) ? ['por' => $l['cancelado_por'], 'em' => !empty($l['cancelado_em']) ? dt($l['cancelado_em']) : null,
            'motivo' => $l['motivo_cancelamento'] ?? '', 'tardio' => !empty($l['cancelamento_tardio'])] : null,
        'substitutoId' => $l['substituto_id'] ?? null, 'substituicaoRecusada' => !empty($l['substituicao_recusada']),
        'cupomCodigo' => $l['cupom_codigo'] ?? null, 'recorrenciaId' => $l['recorrencia_id'] ?? null,
    ];
    if (!empty($l['criado_em'])) $a['criadoEm'] = dt($l['criado_em']);
    $a += [
        'repasse' => !empty($l['repasse_status']) ? ['status' => $l['repasse_status'], 'liberarEm' => dt($l['repasse_liberar_em']),
            'decididoEm' => !empty($l['repasse_decidido_em']) ? dt($l['repasse_decidido_em']) : null, 'origem' => $l['repasse_origem'] ?? null] : null,
        'valores' => [
            'servico' => $l['servico'], 'transporte' => $l['transporte'], 'taxaCliente' => $l['taxa_cliente'], 'cupom' => $l['cupom'], 'comissao' => $l['comissao'],
            'totalCliente' => $l['total_cliente'], 'recebeDiarista' => $l['recebe_diarista'], 'receitaPlataforma' => $l['receita_plataforma'],
        ],
    ];
    return $a;
}

function linhaDeAtendimento(array $a): array
{
    $v = $a['valores'];
    $linha = [
        'id' => $a['id'], 'cliente_id' => $a['clienteId'], 'diarista_id' => $a['diaristaId'], 'data' => chaveDia($a['inicio']),
        'hora_inicio' => $a['horaInicio'], 'hora_fim' => $a['horaFim'], 'duracao' => $a['duracao'], 'modalidade' => $a['modalidade'],
        'status' => $a['status'], 'metodo' => $a['metodo'] ?? 'pix', 'observacoes' => $a['observacoes'] ?? '',
        'codigo_confirmacao' => $a['codigoConfirmacao'], 'autorizacao' => $a['autorizacao'] ?? null,
        'concluido_em' => iso($a['concluidoEm'] ?? null), 'remarcacoes' => $a['remarcacoes'] ?? 0,
        'pacote_id' => $a['pacoteId'] ?? null, 'taxa_cancelamento' => $a['taxaCancelamento'] ?? 0, 'politica_cancelamento' => $a['politicaCancelamento'] ?? null,
        'imovel' => $a['imovel'] ?? null, 'tarefas' => array_values($a['tarefas'] ?? []), 'materiais' => $a['materiais'] ?? 'cliente',
        'cancelado_por' => $a['cancelamento']['por'] ?? ($a['status'] === 'cancelado' ? 'cliente' : null),
        'cancelado_em' => iso($a['cancelamento']['em'] ?? null),
        'motivo_cancelamento' => $a['cancelamento']['motivo'] ?? '', 'cancelamento_tardio' => !empty($a['cancelamento']['tardio']),
        'substituto_id' => $a['substitutoId'] ?? null, 'substituicao_recusada' => !empty($a['substituicaoRecusada']),
        'cupom_codigo' => $a['cupomCodigo'] ?? null, 'recorrencia_id' => $a['recorrenciaId'] ?? null,
    ];
    if (!empty($a['criadoEm'])) $linha['criado_em'] = iso($a['criadoEm']);
    return [...$linha,
        'repasse_status' => $a['repasse']['status'] ?? null,
        'repasse_liberar_em' => iso($a['repasse']['liberarEm'] ?? null),
        'repasse_decidido_em' => iso($a['repasse']['decididoEm'] ?? null),
        'repasse_origem' => $a['repasse']['origem'] ?? null,
        'servico' => $v['servico'], 'transporte' => $v['transporte'], 'taxa_cliente' => $v['taxaCliente'], 'cupom' => $v['cupom'], 'comissao' => $v['comissao'],
        'total_cliente' => $v['totalCliente'], 'recebe_diarista' => $v['recebeDiarista'], 'receita_plataforma' => $v['receitaPlataforma'],
    ];
}

// O saldo do pacote não é gravado (sai dos atendimentos).
function pacoteDeLinha(array $l): array
{
    $p = [
        'id' => $l['id'], 'clienteId' => $l['cliente_id'], 'diaristaId' => $l['diarista_id'], 'duracao' => $l['duracao'], 'total' => $l['total'],
        'unitario' => ['servico' => $l['servico'], 'transporte' => $l['transporte'], 'taxaCliente' => $l['taxa_cliente'], 'cupom' => 0, 'comissao' => $l['comissao'],
            'totalCliente' => $l['total_unitario'], 'recebeDiarista' => $l['recebe_diarista'], 'receitaPlataforma' => $l['receita_plataforma']],
        'totalPago' => $l['total_pago'], 'metodo' => $l['metodo'], 'autorizacao' => $l['autorizacao'] ?? null, 'compradoEm' => dt($l['comprado_em']),
        'validade' => dt($l['validade']), 'status' => $l['status'], 'encerradoEm' => !empty($l['encerrado_em']) ? dt($l['encerrado_em']) : null, 'reembolso' => $l['reembolso'] ?? 0,
    ];
    if (!empty($l['politica_cancelamento'])) $p['politicaCancelamento'] = $l['politica_cancelamento'];
    return $p;
}

function linhaDePacote(array $p): array
{
    $u = $p['unitario'];
    return [
        'id' => $p['id'], 'cliente_id' => $p['clienteId'], 'diarista_id' => $p['diaristaId'], 'duracao' => $p['duracao'], 'total' => $p['total'],
        'servico' => $u['servico'], 'transporte' => $u['transporte'], 'taxa_cliente' => $u['taxaCliente'], 'comissao' => $u['comissao'],
        'total_unitario' => $u['totalCliente'], 'recebe_diarista' => $u['recebeDiarista'], 'receita_plataforma' => $u['receitaPlataforma'],
        'total_pago' => $p['totalPago'], 'metodo' => $p['metodo'], 'autorizacao' => $p['autorizacao'] ?? null, 'comprado_em' => iso($p['compradoEm']),
        'validade' => iso($p['validade']), 'status' => $p['status'], 'encerrado_em' => iso($p['encerradoEm'] ?? null),
        'reembolso' => $p['reembolso'] ?? 0, 'politica_cancelamento' => $p['politicaCancelamento'] ?? null,
    ];
}

function parametroDeLinha(array $l): array
{
    return ['id' => (int) $l['id'], 'vigenteDesde' => dt($l['vigente_desde']), 'valores' => $l['valores'], 'motivo' => $l['motivo'], 'alteradoPor' => $l['alterado_por']];
}

function candidaturaDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'nome' => $l['nome'], 'celular' => $l['celular'], 'status' => $l['status'], 'regioes' => $l['regioes'] ?? [],
        'regioesPreferenciais' => $l['regioes_preferenciais'] ?? [], 'tarefas' => $l['tarefas'] ?? [],
        'naoFaz' => $l['nao_faz'] ?? '', 'anosExperiencia' => $l['anos_experiencia'] ?? 0,
        'precos' => ['diaria' => $l['diaria'], 'meiaDiaria' => $l['meia_diaria'], 'transporte' => $l['transporte'], 'transportePorRegiao' => $l['transporte_por_regiao'] ?? [],
            'descontoPacote' => $l['desconto_pacote'] + 0],
        'agenda' => ['diasDaSemana' => $l['agenda_dias'] ?? [], 'inicio' => $l['agenda_inicio'], 'fim' => $l['agenda_fim']],
        'verificacao' => $l['verificacao'] ?? [], 'aceiteConduta' => $l['aceite_conduta_em'] ?? null,
        'motivoReprovacao' => $l['motivo_reprovacao'] ?? '', 'diaristaId' => $l['diarista_id'] ?? null, 'criadaEm' => dt($l['criada_em']), 'email' => $l['email'] ?? null,
        'cpf' => $l['cpf'] ?? null, 'codigoIndicacao' => $l['codigo_indicacao'] ?? null, 'indicadaPor' => $l['indicada_por'] ?? null,
        'aprovadaEm' => !empty($l['aprovada_em']) ? dt($l['aprovada_em']) : null,
    ];
}

function linhaDeCandidatura(array $c): array
{
    $anos = is_numeric($c['anosExperiencia'] ?? null) ? $c['anosExperiencia'] + 0 : 0;
    $linha = [
        'id' => $c['id'], 'nome' => $c['nome'], 'celular' => $c['celular'], 'status' => $c['status'], 'regioes' => array_values($c['regioes']),
        'regioes_preferenciais' => array_values($c['regioesPreferenciais'] ?? []), 'tarefas' => array_values($c['tarefas']),
        'nao_faz' => $c['naoFaz'], 'anos_experiencia' => $anos,
        'diaria' => $c['precos']['diaria'], 'meia_diaria' => $c['precos']['meiaDiaria'], 'transporte' => $c['precos']['transporte'],
        'transporte_por_regiao' => mapa($c['precos']['transportePorRegiao'] ?? []), 'desconto_pacote' => $c['precos']['descontoPacote'],
        'agenda_dias' => array_values($c['agenda']['diasDaSemana']), 'agenda_inicio' => $c['agenda']['inicio'], 'agenda_fim' => $c['agenda']['fim'],
        'verificacao' => mapa($c['verificacao']), 'aceite_conduta_em' => $c['aceiteConduta'], 'motivo_reprovacao' => $c['motivoReprovacao'],
        'diarista_id' => $c['diaristaId'], 'email' => $c['email'] ?? null,
    ];
    if (!empty($c['criadaEm'])) $linha['criada_em'] = iso($c['criadaEm']);
    return [...$linha, 'cpf' => $c['cpf'] ?? null, 'codigo_indicacao' => $c['codigoIndicacao'] ?? null, 'indicada_por' => $c['indicadaPor'] ?? null,
        'aprovada_em' => iso($c['aprovadaEm'] ?? null)];
}

function ocorrenciaDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'atendimentoId' => $l['atendimento_id'], 'tipo' => $l['tipo'], 'gravidade' => $l['gravidade'], 'abertoPor' => $l['aberto_por'],
        'descricao' => $l['descricao'], 'status' => $l['status'], 'abertaEm' => dt($l['aberta_em']),
        'resolvidaEm' => !empty($l['resolvida_em']) ? dt($l['resolvida_em']) : null, 'resolucao' => $l['resolucao'] ?? '', 'reembolso' => $l['reembolso'] ?? 0,
        'contestacao' => !empty($l['contestacao']),
        'acolhidaEm' => !empty($l['acolhida_em']) ? dt($l['acolhida_em']) : null, 'responsavel' => $l['responsavel'] ?? '',
        'acompanhamentos' => array_map(fn ($x) => [...$x, 'em' => dt($x['em']), 'prazo' => !empty($x['prazo']) ? dt($x['prazo']) : null], $l['acompanhamentos'] ?? []),
        'proximaAcao' => $l['proxima_acao'] ?? '', 'proximaAcaoAte' => !empty($l['proxima_acao_ate']) ? dt($l['proxima_acao_ate']) : null,
    ];
}

function linhaDeOcorrencia(array $o): array
{
    return [
        'id' => $o['id'], 'atendimento_id' => $o['atendimentoId'], 'tipo' => $o['tipo'], 'gravidade' => $o['gravidade'], 'aberto_por' => $o['abertoPor'],
        'descricao' => $o['descricao'], 'status' => $o['status'], 'aberta_em' => iso($o['abertaEm']),
        'resolvida_em' => iso($o['resolvidaEm'] ?? null), 'resolucao' => $o['resolucao'], 'reembolso' => $o['reembolso'],
        'contestacao' => !empty($o['contestacao']),
        'acolhida_em' => iso($o['acolhidaEm'] ?? null), 'responsavel' => $o['responsavel'] ?? '',
        'acompanhamentos' => array_values($o['acompanhamentos'] ?? []), 'proxima_acao' => $o['proximaAcao'] ?? '',
        'proxima_acao_ate' => iso($o['proximaAcaoAte'] ?? null),
    ];
}

function cupomDeLinha(array $l): array
{
    return [
        'codigo' => $l['codigo'], 'descricao' => $l['descricao'], 'tipo' => $l['tipo'], 'valor' => $l['valor'], 'validoDe' => dt($l['valido_de']), 'validoAte' => dt($l['valido_ate']),
        'limitePorCliente' => $l['limite_por_cliente'], 'orcamentoMensal' => $l['orcamento_mensal'] ?? null, 'apenasNovosClientes' => !empty($l['apenas_novos_clientes']),
        'ativo' => !empty($l['ativo']), 'clienteId' => $l['cliente_id'] ?? null, 'indicadorId' => $l['indicador_id'] ?? null, 'origemAtendimentoId' => $l['origem_atendimento_id'] ?? null,
    ];
}

function linhaDeCupom(array $c): array
{
    return [
        'codigo' => $c['codigo'], 'descricao' => $c['descricao'], 'tipo' => $c['tipo'], 'valor' => $c['valor'], 'valido_de' => iso($c['validoDe']),
        'valido_ate' => iso($c['validoAte']), 'limite_por_cliente' => $c['limitePorCliente'], 'orcamento_mensal' => $c['orcamentoMensal'] ?? null,
        'apenas_novos_clientes' => !empty($c['apenasNovosClientes']), 'ativo' => !empty($c['ativo']), 'cliente_id' => $c['clienteId'] ?? null,
        'indicador_id' => $c['indicadorId'] ?? null, 'origem_atendimento_id' => $c['origemAtendimentoId'] ?? null,
    ];
}

function recorrenciaDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'clienteId' => $l['cliente_id'], 'diaristaId' => $l['diarista_id'], 'inicio' => $l['inicio'], 'diaDaSemana' => $l['dia_semana'], 'horaInicio' => $l['hora_inicio'],
        'duracao' => $l['duracao'], 'frequencia' => $l['frequencia'], 'metodo' => $l['metodo'], 'imovel' => $l['imovel'] ?? null, 'tarefas' => $l['tarefas'] ?? [], 'materiais' => $l['materiais'],
        'instrucoes' => $l['instrucoes'] ?? '', 'observacoes' => $l['observacoes'] ?? '', 'ativa' => !empty($l['ativa']), 'criadaEm' => dt($l['criada_em']),
        'encerradaEm' => !empty($l['encerrada_em']) ? dt($l['encerrada_em']) : null, 'pulos' => $l['pulos'] ?? [],
    ];
}

function linhaDeRecorrencia(array $r): array
{
    return [
        'id' => $r['id'], 'cliente_id' => $r['clienteId'], 'diarista_id' => $r['diaristaId'], 'inicio' => $r['inicio'], 'dia_semana' => $r['diaDaSemana'], 'hora_inicio' => $r['horaInicio'],
        'duracao' => $r['duracao'], 'frequencia' => $r['frequencia'], 'metodo' => $r['metodo'], 'imovel' => $r['imovel'] ?? null, 'tarefas' => array_values($r['tarefas'] ?? []), 'materiais' => $r['materiais'],
        'instrucoes' => $r['instrucoes'] ?? '', 'observacoes' => $r['observacoes'] ?? '', 'ativa' => !empty($r['ativa']), 'criada_em' => iso($r['criadaEm']),
        'encerrada_em' => iso($r['encerradaEm'] ?? null), 'pulos' => array_values($r['pulos'] ?? []),
    ];
}

function medidaDeLinha(array $l): array
{
    $d = fn ($k) => !empty($l[$k]) ? dt($l[$k]) : null;
    return [
        'id' => $l['id'], 'pessoa' => ['tipo' => $l['pessoa_tipo'], 'id' => $l['pessoa_id']], 'tipo' => $l['tipo'], 'motivo' => $l['motivo'], 'suspensaoDias' => $l['suspensao_dias'] ?? null,
        'ocorrenciaId' => $l['ocorrencia_id'] ?? null, 'abertaPor' => $l['aberta_por'], 'abertaEm' => dt($l['aberta_em']), 'prazoManifestacao' => dt($l['prazo_manifestacao']),
        'manifestacao' => $l['manifestacao'] ?? null, 'manifestadaEm' => $d('manifestada_em'), 'status' => $l['status'],
        'decisao' => $l['decisao'] ?? null, 'fundamentacao' => $l['fundamentacao'] ?? '', 'decididaPor' => $l['decidida_por'] ?? null,
        'decididaEm' => $d('decidida_em'), 'vigenteAte' => $d('vigente_ate'),
    ];
}

function linhaDeMedida(array $m): array
{
    return [
        'id' => $m['id'], 'pessoa_tipo' => $m['pessoa']['tipo'], 'pessoa_id' => $m['pessoa']['id'], 'tipo' => $m['tipo'], 'motivo' => $m['motivo'], 'suspensao_dias' => $m['suspensaoDias'] ?? null,
        'ocorrencia_id' => $m['ocorrenciaId'] ?? null, 'aberta_por' => $m['abertaPor'], 'aberta_em' => iso($m['abertaEm']), 'prazo_manifestacao' => iso($m['prazoManifestacao']),
        'manifestacao' => $m['manifestacao'] ?? null, 'manifestada_em' => iso($m['manifestadaEm'] ?? null), 'status' => $m['status'], 'decisao' => $m['decisao'] ?? null,
        'fundamentacao' => $m['fundamentacao'] ?? '', 'decidida_por' => $m['decididaPor'] ?? null, 'decidida_em' => iso($m['decididaEm'] ?? null), 'vigente_ate' => iso($m['vigenteAte'] ?? null),
    ];
}

function solicitacaoDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'pessoa' => ['tipo' => $l['pessoa_tipo'], 'id' => $l['pessoa_id']], 'tipo' => $l['tipo'], 'detalhes' => $l['detalhes'], 'criadaEm' => dt($l['criada_em']),
        'prazo' => dt($l['prazo']), 'status' => $l['status'], 'resposta' => $l['resposta'] ?? '', 'respondidaPor' => $l['respondida_por'] ?? null,
        'respondidaEm' => !empty($l['respondida_em']) ? dt($l['respondida_em']) : null,
    ];
}

function linhaDeSolicitacao(array $s): array
{
    return [
        'id' => $s['id'], 'pessoa_tipo' => $s['pessoa']['tipo'], 'pessoa_id' => $s['pessoa']['id'], 'tipo' => $s['tipo'], 'detalhes' => $s['detalhes'], 'criada_em' => iso($s['criadaEm']),
        'prazo' => iso($s['prazo']), 'status' => $s['status'], 'resposta' => $s['resposta'] ?? '', 'respondida_por' => $s['respondidaPor'] ?? null,
        'respondida_em' => iso($s['respondidaEm'] ?? null),
    ];
}

function mensagemDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'atendimentoId' => $l['atendimento_id'], 'autor' => ['tipo' => $l['autor_tipo'], 'id' => $l['autor_id']], 'texto' => $l['texto'],
        'contatoOculto' => !empty($l['contato_oculto']), 'enviadaEm' => dt($l['enviada_em']), 'lidaEm' => !empty($l['lida_em']) ? dt($l['lida_em']) : null,
    ];
}

function linhaDeMensagem(array $m): array
{
    return [
        'id' => $m['id'], 'atendimento_id' => $m['atendimentoId'], 'autor_tipo' => $m['autor']['tipo'], 'autor_id' => $m['autor']['id'], 'texto' => $m['texto'],
        'contato_oculto' => !empty($m['contatoOculto']), 'enviada_em' => iso($m['enviadaEm']), 'lida_em' => iso($m['lidaEm'] ?? null),
    ];
}

function respostaDeAjudaDeLinha(array $l): array
{
    $d = fn ($k) => !empty($l[$k]) ? dt($l[$k]) : null;
    return [
        'id' => $l['id'], 'categoria' => $l['categoria'], 'publico' => $l['publico'], 'pergunta' => $l['pergunta'], 'variacoes' => $l['variacoes'] ?? [], 'resposta' => $l['resposta'],
        'fonte' => $l['fonte'], 'ordem' => $l['ordem'], 'situacao' => $l['situacao'], 'versao' => $l['versao'],
        'criadaEm' => $d('criada_em'), 'atualizadaEm' => $d('atualizada_em'), 'atualizadaPor' => $l['atualizada_por'],
        'aprovadaEm' => $d('aprovada_em'), 'aprovadaPor' => $l['aprovada_por'],
    ];
}

function linhaDeRespostaDeAjuda(array $r): array
{
    return [
        'id' => $r['id'], 'categoria' => $r['categoria'], 'publico' => $r['publico'], 'pergunta' => $r['pergunta'], 'variacoes' => array_values($r['variacoes']), 'resposta' => $r['resposta'],
        'fonte' => $r['fonte'], 'ordem' => $r['ordem'], 'situacao' => $r['situacao'], 'versao' => $r['versao'],
        'criada_em' => iso($r['criadaEm']), 'atualizada_em' => iso($r['atualizadaEm']), 'atualizada_por' => $r['atualizadaPor'],
        'aprovada_em' => iso($r['aprovadaEm']), 'aprovada_por' => $r['aprovadaPor'],
    ];
}

function duvidaDeLinha(array $l): array
{
    return [
        'id' => $l['id'], 'recebidaEm' => !empty($l['recebida_em']) ? dt($l['recebida_em']) : null, 'canal' => $l['canal'], 'perfil' => $l['perfil'], 'categoria' => $l['categoria'],
        'pergunta' => $l['pergunta'], 'resposta' => $l['resposta'], 'contatoOculto' => $l['contato_oculto'], 'minutos' => $l['minutos'], 'respostaId' => $l['resposta_id'],
        'atendente' => $l['atendente'], 'registradaEm' => !empty($l['registrada_em']) ? dt($l['registrada_em']) : null,
    ];
}

function linhaDeDuvida(array $d): array
{
    return [
        'id' => $d['id'], 'recebida_em' => iso($d['recebidaEm']), 'canal' => $d['canal'], 'perfil' => $d['perfil'], 'categoria' => $d['categoria'], 'pergunta' => $d['pergunta'],
        'resposta' => $d['resposta'], 'contato_oculto' => $d['contatoOculto'], 'minutos' => $d['minutos'], 'resposta_id' => $d['respostaId'], 'atendente' => $d['atendente'],
        'registrada_em' => iso($d['registradaEm']),
    ];
}

function codigoDeIndicacaoDeLinha(array $l): array
{
    return ['codigo' => $l['codigo'], 'diaristaId' => $l['diarista_id'], 'criadoEm' => dt($l['criado_em'])];
}

function linhaDeCodigoDeIndicacao(array $c): array
{
    return ['codigo' => $c['codigo'], 'diarista_id' => $c['diaristaId'], 'criado_em' => iso($c['criadoEm'] ?? null) ?? paraJson(new \DateTimeImmutable())];
}

function indicacaoDeLinha(array $l): array
{
    $d = fn ($k) => !empty($l[$k]) ? dt($l[$k]) : null;
    return [
        'id' => $l['id'], 'indicadoraId' => $l['indicadora_id'], 'candidaturaId' => $l['candidatura_id'], 'indicadaId' => $l['indicada_id'] ?? null, 'situacao' => $l['situacao'],
        'motivo' => $l['motivo'] ?? '', 'aprovadaEm' => $d('aprovada_em'), 'prazoAte' => $d('prazo_ate'), 'regras' => $l['regras'] ?? null, 'bonus' => $l['bonus'] ?? 0,
        'bonusPagoEm' => $d('bonus_pago_em'), 'criadaEm' => dt($l['criada_em']), 'atualizadaEm' => $d('atualizada_em'),
    ];
}

function linhaDeIndicacao(array $i): array
{
    return [
        'id' => $i['id'], 'indicadora_id' => $i['indicadoraId'], 'candidatura_id' => $i['candidaturaId'], 'indicada_id' => $i['indicadaId'] ?? null, 'situacao' => $i['situacao'],
        'motivo' => $i['motivo'] ?? '', 'aprovada_em' => iso($i['aprovadaEm'] ?? null), 'prazo_ate' => iso($i['prazoAte'] ?? null), 'regras' => $i['regras'] ?? null,
        'bonus' => $i['bonus'] ?? 0, 'bonus_pago_em' => iso($i['bonusPagoEm'] ?? null), 'criada_em' => iso($i['criadaEm'] ?? null), 'atualizada_em' => iso($i['atualizadaEm'] ?? null),
    ];
}
