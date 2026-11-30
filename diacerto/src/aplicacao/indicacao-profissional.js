// Indicação de profissionais (casos de uso). O cadastro chama vincular/aoAprovar/aoReprovar; a
// qualificação é conferida quando alguém abre as telas (como os repasses) e o bônus sai uma vez só.
import {
  RegraDeNegocioViolada, PARAMETROS_PADRAO, SITUACOES_DA_INDICACAO, normalizarCodigoDeIndicacao, elegibilidadeDaIndicada,
  progressoDaIndicacao, nomeDaIndicada,
} from '../dominio/index.js';

const DIA = 864e5;
const regrasAtuais = (dep) => ({ ...PARAMETROS_PADRAO.indicacaoProfissional, ...((dep.parametros ?? PARAMETROS_PADRAO).indicacaoProfissional ?? {}) });
const ativo = (dep) => Boolean(dep.indicacoesProfissionais && dep.codigosDeIndicacao);

/** Quem é a dona do código (ou erro, se o código não existe). */
export async function donaDoCodigo(dep, codigo) {
  const c = normalizarCodigoDeIndicacao(codigo);
  if (!c || !ativo(dep)) return null;
  const registro = await dep.codigosDeIndicacao.porCodigo(c);
  if (!registro) throw new RegraDeNegocioViolada('CODIGO_INDICACAO', 'Código de indicação não encontrado. Confira com quem indicou você.');
  return { codigo: c, diaristaId: registro.diaristaId };
}

/** Cria, troca ou retira a indicação de uma candidatura ainda em andamento. */
export async function vincularIndicacao(dep, candidatura) {
  if (!ativo(dep)) return;
  const atual = await dep.indicacoesProfissionais.porCandidatura(candidatura.id);
  const agora = dep.relogio.agora();
  if (!candidatura.indicadaPor) {
    if (atual && atual.situacao === 'pendente') {
      await dep.indicacoesProfissionais.salvar({ ...atual, situacao: 'nao_elegivel', motivo: 'Indicação retirada do cadastro.', atualizadaEm: agora });
    }
    return;
  }
  await dep.indicacoesProfissionais.salvar({
    ...(atual ?? { id: dep.ids.novo(), criadaEm: agora, aprovadaEm: null, prazoAte: null, indicadaId: null, bonus: 0, bonusPagoEm: null, regras: null }),
    indicadoraId: candidatura.indicadaPor, candidaturaId: candidatura.id, situacao: 'pendente', motivo: '', atualizadaEm: agora,
  });
}

/** Última atividade de um perfil: a aprovação ou o último atendimento concluído, o que vier depois. */
async function ultimaAtividade(dep, candidatura) {
  const base = new Date(candidatura.aprovadaEm ?? candidatura.criadaEm ?? 0).getTime();
  const atendimentos = candidatura.diaristaId ? await dep.atendimentos.listarPorDiarista(candidatura.diaristaId) : [];
  const ultimo = atendimentos.filter((a) => a.status === 'concluido').reduce((m, a) => Math.max(m, new Date(a.concluidoEm ?? a.inicio).getTime()), 0);
  return new Date(Math.max(base, ultimo));
}

/** Na aprovação: confere o CPF e abre o prazo de qualificação, com as regras em vigor travadas. */
export async function aoAprovar(dep, aprovada) {
  if (!ativo(dep)) return null;
  const ind = await dep.indicacoesProfissionais.porCandidatura(aprovada.id);
  if (!ind || ind.situacao !== 'pendente') return ind;
  const agora = dep.relogio.agora();
  const regras = regrasAtuais(dep);
  const todas = await dep.candidaturas.listar();
  const anteriores = todas.filter((c) => c.id !== aprovada.id && c.cpf === aprovada.cpf && c.status === 'aprovada');
  const perfisAnteriores = await Promise.all(anteriores.map(async (c) => ({ ultimaAtividade: await ultimaAtividade(dep, c) })));
  const indicadoraCpf = todas.find((c) => c.diaristaId === ind.indicadoraId)?.cpf ?? null;
  const { elegivel, motivo } = elegibilidadeDaIndicada({ cpf: aprovada.cpf, indicadoraCpf, perfisAnteriores, agora, inatividadeDias: regras.inatividadeDias });
  const nova = elegivel
    ? { ...ind, situacao: 'em_qualificacao', indicadaId: aprovada.diaristaId, aprovadaEm: agora, prazoAte: new Date(agora.getTime() + regras.prazoDias * DIA), regras, atualizadaEm: agora }
    : { ...ind, situacao: 'nao_elegivel', indicadaId: aprovada.diaristaId, motivo, atualizadaEm: agora };
  await dep.indicacoesProfissionais.salvar(nova);
  return nova;
}

export async function aoReprovar(dep, reprovada) {
  if (!ativo(dep)) return;
  const ind = await dep.indicacoesProfissionais.porCandidatura(reprovada.id);
  if (ind?.situacao === 'pendente') {
    await dep.indicacoesProfissionais.salvar({ ...ind, situacao: 'nao_aprovada', atualizadaEm: dep.relogio.agora() });
  }
}

export function criarCasosDeIndicacaoProfissional(dep) {
  async function contexto() {
    const candidaturas = await dep.candidaturas.listar();
    return { candidaturas, porDiarista: Object.fromEntries(candidaturas.filter((c) => c.diaristaId).map((c) => [c.diaristaId, c])) };
  }

  async function progresso(ind, ctx) {
    if (!ind.indicadaId || !ind.aprovadaEm) return null;
    const atendimentos = await dep.atendimentos.listarPorDiarista(ind.indicadaId);
    const notas = {};
    for (const a of atendimentos.filter((x) => x.status === 'concluido')) notas[a.id] = (await dep.avaliacoes.doAtendimento(a.id)).doCliente?.nota;
    const clientes = {};
    for (const id of new Set(atendimentos.map((a) => a.clienteId))) clientes[id] = (await dep.clientes.obter(id)) ?? {};
    const celularesExcluidos = Object.fromEntries([ctx.porDiarista[ind.indicadoraId]?.celular, ctx.porDiarista[ind.indicadaId]?.celular].filter(Boolean).map((c) => [c, true]));
    return progressoDaIndicacao({ indicacao: ind, atendimentos, notas, ocorrencias: await dep.ocorrencias.listar(), celularesExcluidos, clientes,
      regras: ind.regras ?? regrasAtuais(dep) });
  }

  /** Paga o bônus de quem cumpriu e encerra o que passou do prazo. Idempotente. */
  async function processar(lista, ctx) {
    const agora = dep.relogio.agora();
    const saida = [];
    for (const ind of lista) {
      if (ind.situacao !== 'em_qualificacao') { saida.push({ ind, prog: await progresso(ind, ctx) }); continue; }
      const prog = await progresso(ind, ctx);
      let nova = ind;
      if (prog.cumpre) {
        const valor = (ind.regras ?? regrasAtuais(dep)).bonus;
        await dep.pagamento.transferirBonus({ diaristaId: ind.indicadoraId, valor, motivo: `bonus-indicacao:${ind.id}`, idempotencia: `bonus-indicacao:${ind.id}` });
        nova = { ...ind, situacao: 'bonus_pago', bonus: valor, bonusPagoEm: agora, atualizadaEm: agora };
        await dep.indicacoesProfissionais.salvar(nova);
        await dep.notificador.enviar({ para: ind.indicadoraId, canal: 'whatsapp',
          texto: `A profissional que você indicou cumpriu a qualificação. Seu bônus de indicação foi pago.` });
      } else if (agora.getTime() > new Date(ind.prazoAte).getTime()) {
        nova = { ...ind, situacao: 'expirada', atualizadaEm: agora };
        await dep.indicacoesProfissionais.salvar(nova);
      }
      saida.push({ ind: nova, prog });
    }
    return saida;
  }

  async function codigoDe(diaristaId) {
    const existente = await dep.codigosDeIndicacao.porDiarista(diaristaId);
    if (existente) return existente.codigo;
    let codigo;
    do { codigo = `P${dep.ids.codigo()}${dep.ids.codigo()}`.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10); } while (await dep.codigosDeIndicacao.porCodigo(codigo));
    await dep.codigosDeIndicacao.salvar({ codigo, diaristaId, criadoEm: dep.relogio.agora() });
    return codigo;
  }

  const visao = ({ ind, prog }, ctx) => {
    const r = ind.regras ?? regrasAtuais(dep);
    const c = ctx.candidaturas.find((x) => x.id === ind.candidaturaId);
    return {
      id: ind.id, nome: nomeDaIndicada(c?.nome), situacao: ind.situacao, rotulo: SITUACOES_DA_INDICACAO[ind.situacao], motivo: ind.motivo ?? '',
      criadaEm: ind.criadaEm, aprovadaEm: ind.aprovadaEm, prazoAte: ind.prazoAte, bonus: ind.bonus, bonusPagoEm: ind.bonusPagoEm,
      servicosPrestados: prog?.servicosPrestados ?? 0,
      progresso: prog && { atendimentos: Math.min(prog.atendimentos, r.atendimentos), metaAtendimentos: r.atendimentos,
        clientes: Math.min(prog.clientesDistintos, r.clientesDistintos), metaClientes: r.clientesDistintos, avaliacaoOk: prog.itens.avaliacoes, semGraves: prog.itens.semGraves },
    };
  };

  return {
    /** Código da profissional para indicar outras (criado na primeira vez que ela pede). */
    async meuCodigoDeIndicacaoProfissional({ diaristaId }) { return { codigo: await codigoDe(diaristaId), regras: regrasAtuais(dep) }; },

    /** Contador de indicações e de serviços prestados por cada indicada, para a área da profissional. */
    async minhasIndicacoes({ diaristaId }) {
      const ctx = await contexto();
      const minhas = (await dep.indicacoesProfissionais.listar()).filter((i) => i.indicadoraId === diaristaId);
      const itens = (await processar(minhas, ctx)).map((x) => visao(x, ctx)).sort((a, b) => new Date(b.criadaEm) - new Date(a.criadaEm));
      const pagos = itens.filter((i) => i.situacao === 'bonus_pago');
      return {
        codigo: await codigoDe(diaristaId), regras: regrasAtuais(dep), itens,
        resumo: { indicacoes: itens.length, aprovadas: itens.filter((i) => i.aprovadaEm).length, emQualificacao: itens.filter((i) => i.situacao === 'em_qualificacao').length,
          bonusPagos: pagos.length, totalBonus: pagos.reduce((s, i) => s + i.bonus, 0), servicosPrestados: itens.reduce((s, i) => s + i.servicosPrestados, 0) },
      };
    },

    /** Operação: todas as indicações, com quem indicou. */
    async indicacoesDeProfissionais() {
      const ctx = await contexto();
      const lista = await processar(await dep.indicacoesProfissionais.listar(), ctx);
      return lista.map((x) => ({ ...visao(x, ctx), indicadora: nomeDaIndicada(ctx.porDiarista[x.ind.indicadoraId]?.nome) || x.ind.indicadoraId,
        indicadoraId: x.ind.indicadoraId, candidaturaId: x.ind.candidaturaId, media: x.prog?.media ?? null }))
        .sort((a, b) => new Date(b.criadaEm) - new Date(a.criadaEm));
    },
  };
}
