import { RegraDeNegocioViolada } from './erros.js';
import { reais } from './dinheiro.js';

// RF06: cupons controlados pela operação (validade, limite por cliente, orçamento mensal e
// relatório de retorno). RF10: indicação usa o mesmo mecanismo: o código de quem indica dá
// desconto no primeiro atendimento de quem chega, e quem indicou ganha um crédito quando esse
// atendimento é concluído sem contestação.

export const TIPOS_CUPOM = Object.freeze({ campanha: 'Campanha', indicacao: 'Indicação', credito: 'Crédito de indicação' });
export const RECOMPENSA_INDICACAO = reais(30);
export const VALIDADE_CREDITO_MESES = 6;
const CONSOME = ['solicitado', 'aceito', 'em_andamento', 'concluido'];

const invalido = (m = 'Cupom inválido ou expirado.') => new RegraDeNegocioViolada('CUPOM_INVALIDO', m);

export const normalizarCodigo = (c) => String(c ?? '').trim().toUpperCase();

/** @param {any} d */
export function novoCupom(d) {
  const codigo = normalizarCodigo(d.codigo);
  if (!/^[A-Z0-9]{4,20}$/.test(codigo)) throw new RegraDeNegocioViolada('CUPOM', 'O código tem de 4 a 20 letras ou números, sem espaço.');
  const descricao = String(d.descricao ?? '').trim();
  if (descricao.length < 3) throw new RegraDeNegocioViolada('CUPOM', 'Descreva o cupom (ao menos 3 caracteres).');
  const valor = Number(d.valor);
  if (!Number.isInteger(valor) || valor < reais(1) || valor > reais(100)) throw new RegraDeNegocioViolada('CUPOM', 'O desconto vai de R$ 1,00 a R$ 100,00.');
  const validoDe = new Date(d.validoDe);
  const validoAte = new Date(d.validoAte);
  if (Number.isNaN(validoDe.getTime()) || Number.isNaN(validoAte.getTime()) || validoAte <= validoDe) {
    throw new RegraDeNegocioViolada('CUPOM', 'Informe o início e o fim da validade (o fim depois do início).');
  }
  const limitePorCliente = Number(d.limitePorCliente ?? 1);
  if (!Number.isInteger(limitePorCliente) || limitePorCliente < 1 || limitePorCliente > 20) throw new RegraDeNegocioViolada('CUPOM', 'O limite por cliente vai de 1 a 20 usos.');
  const orcamentoMensal = d.orcamentoMensal === null || d.orcamentoMensal === undefined || d.orcamentoMensal === '' ? null : Number(d.orcamentoMensal);
  if (orcamentoMensal !== null && (!Number.isInteger(orcamentoMensal) || orcamentoMensal < valor)) {
    throw new RegraDeNegocioViolada('CUPOM', 'O orçamento mensal precisa cobrir ao menos um uso.');
  }
  const tipo = TIPOS_CUPOM[d.tipo] ? d.tipo : 'campanha';
  return { codigo, descricao: descricao.slice(0, 120), tipo, valor, validoDe, validoAte, limitePorCliente, orcamentoMensal,
    apenasNovosClientes: Boolean(d.apenasNovosClientes), ativo: d.ativo !== false,
    clienteId: d.clienteId ?? null, indicadorId: d.indicadorId ?? null, origemAtendimentoId: d.origemAtendimentoId ?? null };
}

/** Atendimentos que gastaram o cupom (pedidos e realizados; recusados e cancelados devolvem o uso). */
export const usosDoCupom = (codigo, atendimentos) => atendimentos.filter((a) => a.cupomCodigo === codigo && CONSOME.includes(a.status));

const mesmoMes = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

/**
 * Confere se o cliente pode usar o cupom agora. @param {{clienteId:string, agora:Date, doCliente:any[], todos:any[]}} c
 * doCliente: atendimentos do cliente; todos: atendimentos de todos (para o orçamento do mês).
 */
export function validarUsoDoCupom(cupom, c) {
  if (!cupom || !cupom.ativo || c.agora < new Date(cupom.validoDe) || c.agora > new Date(cupom.validoAte)) throw invalido();
  if (cupom.clienteId && cupom.clienteId !== c.clienteId) throw invalido();
  if (cupom.indicadorId === c.clienteId) throw invalido('Este é o seu código de indicação: ele vale para quem você indicar.');
  if (cupom.apenasNovosClientes && c.doCliente.some((a) => CONSOME.includes(a.status))) throw invalido('Este cupom vale só no primeiro atendimento.');
  if (usosDoCupom(cupom.codigo, c.doCliente).length >= cupom.limitePorCliente) throw invalido('Você já usou este cupom o número de vezes permitido.');
  if (cupom.orcamentoMensal !== null) {
    const gasto = usosDoCupom(cupom.codigo, c.todos).filter((a) => mesmoMes(new Date(a.criadoEm ?? a.inicio), c.agora))
      .reduce((s, a) => s + a.valores.cupom, 0);
    if (gasto + cupom.valor > cupom.orcamentoMensal) throw invalido('Este cupom esgotou neste mês.');
  }
  return cupom.valor;
}

/** Relatório de retorno: quanto custou e quantos clientes voltaram a contratar sem cupom. */
export function relatorioDoCupom(cupom, atendimentos, agora) {
  const usos = usosDoCupom(cupom.codigo, atendimentos);
  const clientes = [...new Set(usos.map((a) => a.clienteId))];
  const voltaram = clientes.filter((id) => {
    const primeiro = usos.filter((a) => a.clienteId === id).sort((x, y) => x.inicio - y.inicio)[0];
    return atendimentos.some((a) => a.clienteId === id && !a.cupomCodigo && a.status === 'concluido' && a.inicio > primeiro.inicio);
  });
  const gasto = usos.reduce((s, a) => s + a.valores.cupom, 0);
  return {
    usos: usos.length, clientes: clientes.length, gasto,
    gastoNoMes: usos.filter((a) => mesmoMes(new Date(a.criadoEm ?? a.inicio), agora)).reduce((s, a) => s + a.valores.cupom, 0),
    receitaLiquida: usos.filter((a) => a.status === 'concluido').reduce((s, a) => s + a.valores.receitaPlataforma, 0),
    voltaram: voltaram.length, taxaRetorno: clientes.length ? voltaram.length / clientes.length : null,
  };
}

/** Crédito para quem indicou, quando o primeiro atendimento do indicado é concluído. */
export function creditoDeIndicacao({ codigo, indicadorId, atendimentoId, agora }) {
  const validoAte = new Date(agora);
  validoAte.setMonth(validoAte.getMonth() + VALIDADE_CREDITO_MESES);
  return novoCupom({ codigo, descricao: 'Crédito por indicação', tipo: 'credito', valor: RECOMPENSA_INDICACAO, validoDe: agora, validoAte,
    limitePorCliente: 1, clienteId: indicadorId, origemAtendimentoId: atendimentoId });
}
