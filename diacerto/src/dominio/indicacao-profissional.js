// Indicação de profissionais: uma profissional indica outra pelo próprio código. Quando a indicada é
// aprovada e cumpre a qualificação (atendimentos concluídos sem contestação, com clientes diferentes,
// avaliação mínima e nenhuma ocorrência grave, dentro do prazo), quem indicou recebe um bônus único.
// Um nível só: não há comissão sobre o trabalho da indicada nem relação entre as duas. Sem limite de
// indicações. Só vale para quem nunca teve perfil aprovado ou está inativa há mais do prazo de
// inatividade, conferido pelo CPF.
import { RegraDeNegocioViolada } from './erros.js';

export const SITUACOES_DA_INDICACAO = Object.freeze({
  pendente: 'Cadastro em andamento',
  em_qualificacao: 'Aprovada, em qualificação',
  bonus_pago: 'Bônus pago',
  nao_elegivel: 'Não vale para bônus',
  nao_aprovada: 'Cadastro não aprovado',
  expirada: 'Prazo encerrado sem qualificação',
});

/** CPF só com dígitos, com os dígitos verificadores conferidos. */
export function normalizarCpf(valor) {
  const cpf = String(valor ?? '').replace(/\D/g, '');
  const invalido = () => new RegraDeNegocioViolada('CPF', 'CPF inválido.');
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) throw invalido();
  const dv = (n) => {
    const soma = [...cpf.slice(0, n)].reduce((s, d, i) => s + Number(d) * (n + 1 - i), 0);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  if (dv(9) !== Number(cpf[9]) || dv(10) !== Number(cpf[10])) throw invalido();
  return cpf;
}

/** Código de indicação: letras maiúsculas e números, 4 a 12 caracteres. */
export function normalizarCodigoDeIndicacao(valor) {
  const codigo = String(valor ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!codigo) return null;
  if (!/^[A-Z0-9]{4,12}$/.test(codigo)) throw new RegraDeNegocioViolada('CODIGO_INDICACAO', 'Código de indicação inválido.');
  return codigo;
}

/**
 * A indicada vale para bônus? Só se o CPF nunca teve perfil aprovado, ou se esse perfil está sem
 * atividade (nem aprovação nem atendimento concluído) há mais de `inatividadeDias`.
 * @param {{cpf:string, indicadoraCpf?:string|null, perfisAnteriores:{ultimaAtividade:Date}[], agora:Date, inatividadeDias:number}} d
 * @returns {{elegivel:boolean, motivo:string}}
 */
export function elegibilidadeDaIndicada({ cpf, indicadoraCpf = null, perfisAnteriores, agora, inatividadeDias }) {
  if (indicadoraCpf && indicadoraCpf === cpf) return { elegivel: false, motivo: 'A profissional não pode indicar a si mesma.' };
  const limite = agora.getTime() - inatividadeDias * 864e5;
  const recente = perfisAnteriores.find((p) => new Date(p.ultimaAtividade).getTime() > limite);
  if (recente) return { elegivel: false, motivo: `Este CPF já teve perfil ativo no DiaCerto nos últimos ${inatividadeDias} dias.` };
  return { elegivel: true, motivo: '' };
}

/**
 * Progresso da indicada na qualificação. Conta só atendimentos concluídos com repasse liberado (sem
 * contestação) dentro do prazo, com clientes que não sejam a própria indicada nem quem indicou
 * (mesmo celular). A média é das avaliações dos clientes nesses atendimentos. Qualquer ocorrência
 * grave da indicada no prazo tira o direito ao bônus (as que ela mesma abriu para pedir ajuda não contam).
 * @param {{indicacao:any, atendimentos:any[], notas:Record<string,number|undefined>, ocorrencias:any[],
 *   celularesExcluidos:Record<string,boolean>, clientes:Record<string,{celular?:string|null}>, regras:any}} d
 */
export function progressoDaIndicacao({ indicacao, atendimentos, notas, ocorrencias, celularesExcluidos, clientes, regras }) {
  const inicio = new Date(indicacao.aprovadaEm).getTime();
  const fim = new Date(indicacao.prazoAte).getTime();
  const noPrazo = (d) => { const t = new Date(d).getTime(); return t >= inicio && t <= fim; };
  const validos = atendimentos.filter((a) => a.status === 'concluido' && a.repasse?.status === 'liberado' && noPrazo(a.concluidoEm ?? a.inicio)
    && !celularesExcluidos[clientes[a.clienteId]?.celular ?? '']);
  const avaliacoes = validos.map((a) => notas[a.id]).filter((n) => typeof n === 'number');
  const media = avaliacoes.length ? Math.round((avaliacoes.reduce((s, n) => s + n, 0) / avaliacoes.length) * 10) / 10 : null;
  const ids = new Set(atendimentos.map((a) => a.id));
  const graves = ocorrencias.filter((o) => ids.has(o.atendimentoId) && o.gravidade === 'grave' && o.abertoPor !== 'diarista' && noPrazo(o.abertaEm)).length;
  const clientesDistintos = new Set(validos.map((a) => a.clienteId)).size;
  const itens = {
    atendimentos: validos.length >= regras.atendimentos,
    clientes: clientesDistintos >= regras.clientesDistintos,
    avaliacoes: avaliacoes.length >= regras.avaliacoesMinimas && media !== null && media >= regras.notaMinima,
    semGraves: graves === 0,
  };
  return {
    atendimentos: validos.length, clientesDistintos, avaliacoes: avaliacoes.length, media, graves, itens,
    cumpre: Object.values(itens).every(Boolean),
    servicosPrestados: atendimentos.filter((a) => a.status === 'concluido').length,
  };
}

/** Nome mostrado a quem indicou: primeiro nome e inicial do sobrenome. */
export function nomeDaIndicada(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  return partes.length > 1 ? `${partes[0]} ${partes.at(-1)[0]}.` : partes[0] ?? '';
}
