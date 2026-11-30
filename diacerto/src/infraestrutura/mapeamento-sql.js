// Conversão entre as linhas do schema diacerto e os objetos usados pela aplicação.

const dia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const deDia = (texto, hora = 0) => { const [a, m, d] = texto.split('-').map(Number); return new Date(a, m - 1, d, hora); };
export { dia as chaveDia };

export function diaristaDeLinha(l) {
  return {
    id: l.id, nome: l.nome, iniciais: l.iniciais, anosExperiencia: l.anos_experiencia,
    regioes: l.regioes ?? [], regioesPreferenciais: l.regioes_preferenciais ?? [], tarefas: l.tarefas ?? [], naoFaz: l.nao_faz ?? '',
    precos: { diaria: l.diaria, meiaDiaria: l.meia_diaria, transporte: l.transporte, transportePorRegiao: l.transporte_por_regiao ?? {}, descontoPacote: Number(l.desconto_pacote) },
    disponibilidade: Object.fromEntries((l.disponibilidade ?? []).map((x) => [x.data, { inicio: x.hora_inicio, fim: x.hora_fim }])),
    verificacao: l.verificacao_data ? { data: l.verificacao_data, resultado: l.verificacao_resultado } : null,
    avaliacoes: (l.avaliacoes ?? []).map((a) => ({ nota: Number(a.nota), texto: a.texto, autor: a.autor, mes: a.mes })),
    levaMateriais: Boolean(l.leva_materiais),
    agendaSemanal: l.agenda_semanal ?? {}, folgas: l.folgas ?? [], pausadoAte: l.pausado_ate ?? null,
  };
}

export function linhaDeDiarista(d) {
  return {
    id: d.id, nome: d.nome, iniciais: d.iniciais, anos_experiencia: d.anosExperiencia,
    regioes: d.regioes, regioes_preferenciais: d.regioesPreferenciais ?? [], tarefas: d.tarefas, nao_faz: d.naoFaz,
    diaria: d.precos.diaria, meia_diaria: d.precos.meiaDiaria, transporte: d.precos.transporte, transporte_por_regiao: d.precos.transportePorRegiao ?? {},
    desconto_pacote: d.precos.descontoPacote,
    verificacao_data: d.verificacao?.data ?? null, verificacao_resultado: d.verificacao?.resultado ?? null,
    leva_materiais: Boolean(d.levaMateriais),
    agenda_semanal: d.agendaSemanal ?? {}, folgas: d.folgas ?? [], pausado_ate: d.pausadoAte ?? null,
  };
}

export function atendimentoDeLinha(l) {
  return {
    id: l.id, clienteId: l.cliente_id, diaristaId: l.diarista_id,
    inicio: deDia(l.data, l.hora_inicio), horaInicio: l.hora_inicio, horaFim: l.hora_fim,
    duracao: l.duracao, modalidade: l.modalidade, status: l.status, metodo: l.metodo,
    observacoes: l.observacoes ?? '', codigoConfirmacao: l.codigo_confirmacao,
    autorizacao: l.autorizacao ?? undefined, concluidoEm: l.concluido_em ? new Date(l.concluido_em) : undefined, remarcacoes: l.remarcacoes ?? 0,
    pacoteId: l.pacote_id ?? null, taxaCancelamento: l.taxa_cancelamento ?? 0,
    ...(l.politica_cancelamento ? { politicaCancelamento: l.politica_cancelamento } : {}),
    imovel: l.imovel ?? null, tarefas: l.tarefas ?? [], materiais: l.materiais ?? 'cliente',
    cancelamento: l.cancelado_por ? { por: l.cancelado_por, em: l.cancelado_em ? new Date(l.cancelado_em) : null,
      motivo: l.motivo_cancelamento ?? '', tardio: Boolean(l.cancelamento_tardio) } : null,
    substitutoId: l.substituto_id ?? null, substituicaoRecusada: Boolean(l.substituicao_recusada),
    cupomCodigo: l.cupom_codigo ?? null, recorrenciaId: l.recorrencia_id ?? null, ...(l.criado_em ? { criadoEm: new Date(l.criado_em) } : {}),
    repasse: l.repasse_status ? { status: l.repasse_status, liberarEm: new Date(l.repasse_liberar_em),
      decididoEm: l.repasse_decidido_em ? new Date(l.repasse_decidido_em) : null, origem: l.repasse_origem ?? null } : null,
    valores: {
      servico: l.servico, transporte: l.transporte, taxaCliente: l.taxa_cliente, cupom: l.cupom, comissao: l.comissao,
      totalCliente: l.total_cliente, recebeDiarista: l.recebe_diarista, receitaPlataforma: l.receita_plataforma,
    },
  };
}

export function linhaDeAtendimento(a) {
  const v = a.valores;
  return {
    id: a.id, cliente_id: a.clienteId, diarista_id: a.diaristaId, data: dia(a.inicio),
    hora_inicio: a.horaInicio, hora_fim: a.horaFim, duracao: a.duracao, modalidade: a.modalidade,
    status: a.status, metodo: a.metodo ?? 'pix', observacoes: a.observacoes ?? '',
    codigo_confirmacao: a.codigoConfirmacao, autorizacao: a.autorizacao ?? null,
    concluido_em: a.concluidoEm ? new Date(a.concluidoEm).toISOString() : null, remarcacoes: a.remarcacoes ?? 0,
    pacote_id: a.pacoteId ?? null, taxa_cancelamento: a.taxaCancelamento ?? 0, politica_cancelamento: a.politicaCancelamento ?? null,
    imovel: a.imovel ?? null, tarefas: a.tarefas ?? [], materiais: a.materiais ?? 'cliente',
    cancelado_por: a.cancelamento?.por ?? (a.status === 'cancelado' ? 'cliente' : null),
    cancelado_em: a.cancelamento?.em ? new Date(a.cancelamento.em).toISOString() : null,
    motivo_cancelamento: a.cancelamento?.motivo ?? '', cancelamento_tardio: Boolean(a.cancelamento?.tardio),
    substituto_id: a.substitutoId ?? null, substituicao_recusada: Boolean(a.substituicaoRecusada),
    cupom_codigo: a.cupomCodigo ?? null, recorrencia_id: a.recorrenciaId ?? null, ...(a.criadoEm ? { criado_em: new Date(a.criadoEm).toISOString() } : {}),
    repasse_status: a.repasse?.status ?? null,
    repasse_liberar_em: a.repasse?.liberarEm ? new Date(a.repasse.liberarEm).toISOString() : null,
    repasse_decidido_em: a.repasse?.decididoEm ? new Date(a.repasse.decididoEm).toISOString() : null,
    repasse_origem: a.repasse?.origem ?? null,
    servico: v.servico, transporte: v.transporte, taxa_cliente: v.taxaCliente, cupom: v.cupom, comissao: v.comissao,
    total_cliente: v.totalCliente, recebe_diarista: v.recebeDiarista, receita_plataforma: v.receitaPlataforma,
  };
}

// O saldo do pacote não é gravado (sai dos atendimentos); a coluna antiga "usados" não é mais usada.
export const pacoteDeLinha = (l) => ({
  id: l.id, clienteId: l.cliente_id, diaristaId: l.diarista_id, duracao: l.duracao, total: l.total,
  unitario: { servico: l.servico, transporte: l.transporte, taxaCliente: l.taxa_cliente, cupom: 0, comissao: l.comissao,
    totalCliente: l.total_unitario, recebeDiarista: l.recebe_diarista, receitaPlataforma: l.receita_plataforma },
  totalPago: l.total_pago, metodo: l.metodo, autorizacao: l.autorizacao ?? null, compradoEm: new Date(l.comprado_em),
  validade: new Date(l.validade), status: l.status, encerradoEm: l.encerrado_em ? new Date(l.encerrado_em) : null, reembolso: l.reembolso ?? 0,
  ...(l.politica_cancelamento ? { politicaCancelamento: l.politica_cancelamento } : {}),
});
export const linhaDePacote = (p) => ({
  id: p.id, cliente_id: p.clienteId, diarista_id: p.diaristaId, duracao: p.duracao, total: p.total,
  servico: p.unitario.servico, transporte: p.unitario.transporte, taxa_cliente: p.unitario.taxaCliente, comissao: p.unitario.comissao,
  total_unitario: p.unitario.totalCliente, recebe_diarista: p.unitario.recebeDiarista, receita_plataforma: p.unitario.receitaPlataforma,
  total_pago: p.totalPago, metodo: p.metodo, autorizacao: p.autorizacao ?? null, comprado_em: new Date(p.compradoEm).toISOString(),
  validade: new Date(p.validade).toISOString(), status: p.status, encerrado_em: p.encerradoEm ? new Date(p.encerradoEm).toISOString() : null,
  reembolso: p.reembolso ?? 0, politica_cancelamento: p.politicaCancelamento ?? null,
});

export const parametroDeLinha = (l) => ({
  id: Number(l.id), vigenteDesde: new Date(l.vigente_desde), valores: l.valores, motivo: l.motivo, alteradoPor: l.alterado_por,
});

export const candidaturaDeLinha = (l) => ({
  id: l.id, nome: l.nome, celular: l.celular, status: l.status, regioes: l.regioes ?? [], regioesPreferenciais: l.regioes_preferenciais ?? [], tarefas: l.tarefas ?? [],
  naoFaz: l.nao_faz ?? '', anosExperiencia: l.anos_experiencia ?? 0,
  precos: { diaria: l.diaria, meiaDiaria: l.meia_diaria, transporte: l.transporte, transportePorRegiao: l.transporte_por_regiao ?? {}, descontoPacote: Number(l.desconto_pacote) },
  agenda: { diasDaSemana: l.agenda_dias ?? [], inicio: l.agenda_inicio, fim: l.agenda_fim },
  verificacao: l.verificacao ?? {}, aceiteConduta: l.aceite_conduta_em ?? null,
  motivoReprovacao: l.motivo_reprovacao ?? '', diaristaId: l.diarista_id ?? null, criadaEm: new Date(l.criada_em), email: l.email ?? null,
  cpf: l.cpf ?? null, codigoIndicacao: l.codigo_indicacao ?? null, indicadaPor: l.indicada_por ?? null, aprovadaEm: l.aprovada_em ? new Date(l.aprovada_em) : null,
});

export const linhaDeCandidatura = (c) => ({
  id: c.id, nome: c.nome, celular: c.celular, status: c.status, regioes: c.regioes, regioes_preferenciais: c.regioesPreferenciais ?? [], tarefas: c.tarefas,
  nao_faz: c.naoFaz, anos_experiencia: Number(c.anosExperiencia) || 0,
  diaria: c.precos.diaria, meia_diaria: c.precos.meiaDiaria, transporte: c.precos.transporte, transporte_por_regiao: c.precos.transportePorRegiao ?? {}, desconto_pacote: c.precos.descontoPacote,
  agenda_dias: c.agenda.diasDaSemana, agenda_inicio: c.agenda.inicio, agenda_fim: c.agenda.fim,
  verificacao: c.verificacao, aceite_conduta_em: c.aceiteConduta, motivo_reprovacao: c.motivoReprovacao,
  diarista_id: c.diaristaId, email: c.email ?? null, ...(c.criadaEm ? { criada_em: new Date(c.criadaEm).toISOString() } : {}),
  cpf: c.cpf ?? null, codigo_indicacao: c.codigoIndicacao ?? null, indicada_por: c.indicadaPor ?? null, aprovada_em: c.aprovadaEm ? new Date(c.aprovadaEm).toISOString() : null,
});

export const ocorrenciaDeLinha = (l) => ({
  id: l.id, atendimentoId: l.atendimento_id, tipo: l.tipo, gravidade: l.gravidade, abertoPor: l.aberto_por,
  descricao: l.descricao, status: l.status, abertaEm: new Date(l.aberta_em),
  resolvidaEm: l.resolvida_em ? new Date(l.resolvida_em) : null, resolucao: l.resolucao ?? '', reembolso: l.reembolso ?? 0,
  contestacao: Boolean(l.contestacao),
  acolhidaEm: l.acolhida_em ? new Date(l.acolhida_em) : null, responsavel: l.responsavel ?? '',
  acompanhamentos: (l.acompanhamentos ?? []).map((x) => ({ ...x, em: new Date(x.em), prazo: x.prazo ? new Date(x.prazo) : null })),
  proximaAcao: l.proxima_acao ?? '', proximaAcaoAte: l.proxima_acao_ate ? new Date(l.proxima_acao_ate) : null,
});
export const linhaDeOcorrencia = (o) => ({
  id: o.id, atendimento_id: o.atendimentoId, tipo: o.tipo, gravidade: o.gravidade, aberto_por: o.abertoPor,
  descricao: o.descricao, status: o.status, aberta_em: new Date(o.abertaEm).toISOString(),
  resolvida_em: o.resolvidaEm ? new Date(o.resolvidaEm).toISOString() : null, resolucao: o.resolucao, reembolso: o.reembolso,
  contestacao: Boolean(o.contestacao),
  acolhida_em: o.acolhidaEm ? new Date(o.acolhidaEm).toISOString() : null, responsavel: o.responsavel ?? '',
  acompanhamentos: o.acompanhamentos ?? [], proxima_acao: o.proximaAcao ?? '',
  proxima_acao_ate: o.proximaAcaoAte ? new Date(o.proximaAcaoAte).toISOString() : null,
});

export const cupomDeLinha = (l) => ({
  codigo: l.codigo, descricao: l.descricao, tipo: l.tipo, valor: l.valor, validoDe: new Date(l.valido_de), validoAte: new Date(l.valido_ate),
  limitePorCliente: l.limite_por_cliente, orcamentoMensal: l.orcamento_mensal ?? null, apenasNovosClientes: Boolean(l.apenas_novos_clientes),
  ativo: Boolean(l.ativo), clienteId: l.cliente_id ?? null, indicadorId: l.indicador_id ?? null, origemAtendimentoId: l.origem_atendimento_id ?? null,
});
export const linhaDeCupom = (c) => ({
  codigo: c.codigo, descricao: c.descricao, tipo: c.tipo, valor: c.valor, valido_de: new Date(c.validoDe).toISOString(),
  valido_ate: new Date(c.validoAte).toISOString(), limite_por_cliente: c.limitePorCliente, orcamento_mensal: c.orcamentoMensal ?? null,
  apenas_novos_clientes: Boolean(c.apenasNovosClientes), ativo: Boolean(c.ativo), cliente_id: c.clienteId ?? null,
  indicador_id: c.indicadorId ?? null, origem_atendimento_id: c.origemAtendimentoId ?? null,
});

export const recorrenciaDeLinha = (l) => ({
  id: l.id, clienteId: l.cliente_id, diaristaId: l.diarista_id, inicio: l.inicio, diaDaSemana: l.dia_semana, horaInicio: l.hora_inicio,
  duracao: l.duracao, frequencia: l.frequencia, metodo: l.metodo, imovel: l.imovel ?? null, tarefas: l.tarefas ?? [], materiais: l.materiais,
  instrucoes: l.instrucoes ?? '', observacoes: l.observacoes ?? '', ativa: Boolean(l.ativa), criadaEm: new Date(l.criada_em),
  encerradaEm: l.encerrada_em ? new Date(l.encerrada_em) : null, pulos: l.pulos ?? [],
});
export const linhaDeRecorrencia = (r) => ({
  id: r.id, cliente_id: r.clienteId, diarista_id: r.diaristaId, inicio: r.inicio, dia_semana: r.diaDaSemana, hora_inicio: r.horaInicio,
  duracao: r.duracao, frequencia: r.frequencia, metodo: r.metodo, imovel: r.imovel ?? null, tarefas: r.tarefas ?? [], materiais: r.materiais,
  instrucoes: r.instrucoes ?? '', observacoes: r.observacoes ?? '', ativa: Boolean(r.ativa), criada_em: new Date(r.criadaEm).toISOString(),
  encerrada_em: r.encerradaEm ? new Date(r.encerradaEm).toISOString() : null, pulos: r.pulos ?? [],
});

export const medidaDeLinha = (l) => ({
  id: l.id, pessoa: { tipo: l.pessoa_tipo, id: l.pessoa_id }, tipo: l.tipo, motivo: l.motivo, suspensaoDias: l.suspensao_dias ?? null,
  ocorrenciaId: l.ocorrencia_id ?? null, abertaPor: l.aberta_por, abertaEm: new Date(l.aberta_em), prazoManifestacao: new Date(l.prazo_manifestacao),
  manifestacao: l.manifestacao ?? null, manifestadaEm: l.manifestada_em ? new Date(l.manifestada_em) : null, status: l.status,
  decisao: l.decisao ?? null, fundamentacao: l.fundamentacao ?? '', decididaPor: l.decidida_por ?? null,
  decididaEm: l.decidida_em ? new Date(l.decidida_em) : null, vigenteAte: l.vigente_ate ? new Date(l.vigente_ate) : null,
});
const iso = (d) => (d ? new Date(d).toISOString() : null);
export const linhaDeMedida = (m) => ({
  id: m.id, pessoa_tipo: m.pessoa.tipo, pessoa_id: m.pessoa.id, tipo: m.tipo, motivo: m.motivo, suspensao_dias: m.suspensaoDias ?? null,
  ocorrencia_id: m.ocorrenciaId ?? null, aberta_por: m.abertaPor, aberta_em: iso(m.abertaEm), prazo_manifestacao: iso(m.prazoManifestacao),
  manifestacao: m.manifestacao ?? null, manifestada_em: iso(m.manifestadaEm), status: m.status, decisao: m.decisao ?? null,
  fundamentacao: m.fundamentacao ?? '', decidida_por: m.decididaPor ?? null, decidida_em: iso(m.decididaEm), vigente_ate: iso(m.vigenteAte),
});

export const solicitacaoDeLinha = (l) => ({
  id: l.id, pessoa: { tipo: l.pessoa_tipo, id: l.pessoa_id }, tipo: l.tipo, detalhes: l.detalhes, criadaEm: new Date(l.criada_em),
  prazo: new Date(l.prazo), status: l.status, resposta: l.resposta ?? '', respondidaPor: l.respondida_por ?? null,
  respondidaEm: l.respondida_em ? new Date(l.respondida_em) : null,
});
export const linhaDeSolicitacao = (s) => ({
  id: s.id, pessoa_tipo: s.pessoa.tipo, pessoa_id: s.pessoa.id, tipo: s.tipo, detalhes: s.detalhes, criada_em: new Date(s.criadaEm).toISOString(),
  prazo: new Date(s.prazo).toISOString(), status: s.status, resposta: s.resposta ?? '', respondida_por: s.respondidaPor ?? null,
  respondida_em: s.respondidaEm ? new Date(s.respondidaEm).toISOString() : null,
});

export const mensagemDeLinha = (l) => ({
  id: l.id, atendimentoId: l.atendimento_id, autor: { tipo: l.autor_tipo, id: l.autor_id }, texto: l.texto,
  contatoOculto: Boolean(l.contato_oculto), enviadaEm: new Date(l.enviada_em), lidaEm: l.lida_em ? new Date(l.lida_em) : null,
});
export const linhaDeMensagem = (m) => ({
  id: m.id, atendimento_id: m.atendimentoId, autor_tipo: m.autor.tipo, autor_id: m.autor.id, texto: m.texto,
  contato_oculto: Boolean(m.contatoOculto), enviada_em: new Date(m.enviadaEm).toISOString(), lida_em: m.lidaEm ? new Date(m.lidaEm).toISOString() : null,
});

// Perguntas frequentes e dúvidas registradas
const data = (v) => (v ? new Date(v) : null);
export const respostaDeAjudaDeLinha = (l) => ({
  id: l.id, categoria: l.categoria, publico: l.publico, pergunta: l.pergunta, variacoes: l.variacoes ?? [], resposta: l.resposta,
  fonte: l.fonte, ordem: l.ordem, situacao: l.situacao, versao: l.versao,
  criadaEm: data(l.criada_em), atualizadaEm: data(l.atualizada_em), atualizadaPor: l.atualizada_por,
  aprovadaEm: data(l.aprovada_em), aprovadaPor: l.aprovada_por,
});
export const linhaDeRespostaDeAjuda = (r) => ({
  id: r.id, categoria: r.categoria, publico: r.publico, pergunta: r.pergunta, variacoes: r.variacoes, resposta: r.resposta,
  fonte: r.fonte, ordem: r.ordem, situacao: r.situacao, versao: r.versao,
  criada_em: iso(r.criadaEm), atualizada_em: iso(r.atualizadaEm), atualizada_por: r.atualizadaPor,
  aprovada_em: iso(r.aprovadaEm), aprovada_por: r.aprovadaPor,
});
export const duvidaDeLinha = (l) => ({
  id: l.id, recebidaEm: data(l.recebida_em), canal: l.canal, perfil: l.perfil, categoria: l.categoria, pergunta: l.pergunta,
  resposta: l.resposta, contatoOculto: l.contato_oculto, minutos: l.minutos, respostaId: l.resposta_id, atendente: l.atendente,
  registradaEm: data(l.registrada_em),
});
export const linhaDeDuvida = (d) => ({
  id: d.id, recebida_em: iso(d.recebidaEm), canal: d.canal, perfil: d.perfil, categoria: d.categoria, pergunta: d.pergunta,
  resposta: d.resposta, contato_oculto: d.contatoOculto, minutos: d.minutos, resposta_id: d.respostaId, atendente: d.atendente,
  registrada_em: iso(d.registradaEm),
});

// Indicação de profissionais
const dataOuNulo = (v) => (v ? new Date(v) : null);
const isoOuNulo = (v) => (v ? new Date(v).toISOString() : null);
export const codigoDeIndicacaoDeLinha = (l) => ({ codigo: l.codigo, diaristaId: l.diarista_id, criadoEm: new Date(l.criado_em) });
export const linhaDeCodigoDeIndicacao = (c) => ({ codigo: c.codigo, diarista_id: c.diaristaId, criado_em: isoOuNulo(c.criadoEm) ?? new Date().toISOString() });
export const indicacaoDeLinha = (l) => ({
  id: l.id, indicadoraId: l.indicadora_id, candidaturaId: l.candidatura_id, indicadaId: l.indicada_id ?? null, situacao: l.situacao, motivo: l.motivo ?? '',
  aprovadaEm: dataOuNulo(l.aprovada_em), prazoAte: dataOuNulo(l.prazo_ate), regras: l.regras ?? null, bonus: l.bonus ?? 0, bonusPagoEm: dataOuNulo(l.bonus_pago_em),
  criadaEm: new Date(l.criada_em), atualizadaEm: dataOuNulo(l.atualizada_em),
});
export const linhaDeIndicacao = (i) => ({
  id: i.id, indicadora_id: i.indicadoraId, candidatura_id: i.candidaturaId, indicada_id: i.indicadaId ?? null, situacao: i.situacao, motivo: i.motivo ?? '',
  aprovada_em: isoOuNulo(i.aprovadaEm), prazo_ate: isoOuNulo(i.prazoAte), regras: i.regras ?? null, bonus: i.bonus ?? 0, bonus_pago_em: isoOuNulo(i.bonusPagoEm),
  criada_em: isoOuNulo(i.criadaEm), atualizada_em: isoOuNulo(i.atualizadaEm),
});
