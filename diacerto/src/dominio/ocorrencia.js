import { RegraDeNegocioViolada } from './erros.js';
import { reais } from './dinheiro.js';

// Ocorrências de atendimento e reembolsos. A apuração ouve as duas partes;
// nada é descontado da diarista automaticamente.

export const TIPOS_OCORRENCIA = Object.freeze({
  dano: 'Dano material',
  falta_diarista: 'Falta da profissional',
  atraso: 'Atraso',
  qualidade: 'Qualidade do serviço',
  seguranca: 'Assédio ou risco no local',
  acidente: 'Acidente',
  outro: 'Outro',
});
export const GRAVIDADES = Object.freeze({ leve: 'Leve', moderada: 'Moderada', grave: 'Grave' });
export const ABERTO_POR = Object.freeze({ cliente: 'Cliente', diarista: 'Profissional', operacao: 'Operação' });

export const POLITICA_REEMBOLSO = Object.freeze({ limiteDano: reais(500) });

/**
 * @param {{id:string, atendimentoId:string, tipo:string, gravidade:string, abertoPor:string, descricao:string, abertaEm:Date,
 *   contestacao?:boolean}} d contestacao: aberta pelo cliente no prazo de confirmar a conclusão (segura o repasse)
 */
export function novaOcorrencia(d) {
  if (!TIPOS_OCORRENCIA[d.tipo]) throw new RegraDeNegocioViolada('TIPO', 'Tipo de ocorrência inválido.');
  if (!GRAVIDADES[d.gravidade]) throw new RegraDeNegocioViolada('GRAVIDADE', 'Gravidade inválida.');
  if (!ABERTO_POR[d.abertoPor]) throw new RegraDeNegocioViolada('ORIGEM', 'Informe quem relatou.');
  const descricao = String(d.descricao ?? '').trim();
  if (descricao.length < 10) throw new RegraDeNegocioViolada('DESCRICAO', 'Descreva o que aconteceu (ao menos 10 caracteres).');
  // risco à segurança e acidentes são sempre graves
  const gravidade = ['seguranca', 'acidente'].includes(d.tipo) ? 'grave' : d.gravidade;
  return { id: d.id, atendimentoId: d.atendimentoId, tipo: d.tipo, gravidade, abertoPor: d.abertoPor,
    descricao: descricao.slice(0, 1000), status: 'aberta', abertaEm: d.abertaEm, resolvidaEm: null, resolucao: '', reembolso: 0,
    contestacao: Boolean(d.contestacao), acolhidaEm: null, responsavel: '', acompanhamentos: [], proximaAcao: '', proximaAcaoAte: null };
}

const texto = (v, min, max, codigo, mensagem) => {
  const t = String(v ?? '').trim();
  if (t.length < min) throw new RegraDeNegocioViolada(codigo, mensagem);
  return t.slice(0, max);
};
function proximoPasso(r, agora) {
  const proximaAcao = texto(r.proximaAcao, 5, 300, 'PROXIMA_ACAO', 'Informe a próxima ação.');
  const prazo = r.prazo ? new Date(r.prazo) : null;
  if (!prazo || Number.isNaN(prazo.getTime()) || prazo.getTime() <= agora.getTime()) {
    throw new RegraDeNegocioViolada('PRAZO', 'Informe um prazo futuro para a próxima ação.');
  }
  return { proximaAcao, proximaAcaoAte: prazo };
}

/**
 * Acolhimento (resposta inicial): responsável designado, medidas iniciais de proteção e próxima ação com prazo.
 * Não encerra a ocorrência; a resolução pode depender de terceiros (seguradora, polícia).
 * @param {{responsavel:string, medidas:string, proximaAcao:string, prazo:Date|string, agora:Date, por?:string}} r
 */
export function acolherOcorrencia(o, r) {
  if (o.status !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
  if (o.acolhidaEm) throw new RegraDeNegocioViolada('JA_ACOLHIDA', 'Esta ocorrência já foi acolhida. Registre um acompanhamento.');
  const responsavel = texto(r.responsavel, 3, 120, 'RESPONSAVEL', 'Informe quem é o responsável pelo caso.');
  const medidas = texto(r.medidas, 10, 1000, 'MEDIDAS', 'Descreva o contato feito e as medidas iniciais (ao menos 10 caracteres).');
  const passo = proximoPasso(r, r.agora);
  return { ...o, acolhidaEm: r.agora, responsavel, ...passo,
    acompanhamentos: [...(o.acompanhamentos ?? []), { em: r.agora, texto: medidas, proximaAcao: passo.proximaAcao, prazo: passo.proximaAcaoAte, por: r.por ?? null }] };
}

/** Acompanhamento: o que foi feito e a próxima ação com prazo. @param {{texto:string, proximaAcao:string, prazo:Date|string, agora:Date}} r */
export function acompanharOcorrencia(o, r) {
  if (o.status !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
  if (!o.acolhidaEm) throw new RegraDeNegocioViolada('NAO_ACOLHIDA', 'Acolha a ocorrência antes de registrar acompanhamentos.');
  const feito = texto(r.texto, 10, 1000, 'ACOMPANHAMENTO', 'Descreva o que foi feito (ao menos 10 caracteres).');
  const passo = proximoPasso(r, r.agora);
  return { ...o, ...passo, acompanhamentos: [...(o.acompanhamentos ?? []), { em: r.agora, texto: feito, proximaAcao: passo.proximaAcao, prazo: passo.proximaAcaoAte, por: r.por ?? null }] };
}

/**
 * Situação do acompanhamento de uma ocorrência grave aberta: mede atraso de resposta e de próxima ação,
 * nunca a duração do caso.
 */
export function pendenciaDoAcompanhamento(o, agora, horasParaAcolher) {
  if (o.gravidade !== 'grave' || o.status !== 'aberta') return null;
  const limite = new Date(o.abertaEm).getTime() + horasParaAcolher * 36e5;
  if (!o.acolhidaEm) return agora.getTime() > limite ? 'sem_acolhimento' : null;
  if (o.proximaAcaoAte && new Date(o.proximaAcaoAte).getTime() < agora.getTime()) return 'acao_vencida';
  return null;
}

/**
 * Encerra a ocorrência. Reembolso só em dano (até o limite da política) ou falta da profissional (até o valor pago).
 * @param {ReturnType<typeof novaOcorrencia>} o @param {{resolucao:string, reembolso:number, totalPago:number, agora:Date}} r
 */
export function resolverOcorrencia(o, r) {
  if (o.status !== 'aberta') throw new RegraDeNegocioViolada('JA_RESOLVIDA', 'Esta ocorrência já foi resolvida.');
  const resolucao = String(r.resolucao ?? '').trim();
  if (resolucao.length < 10) throw new RegraDeNegocioViolada('RESOLUCAO', 'Registre como foi resolvida, depois de ouvir as duas partes.');
  const reembolso = Math.round(Number(r.reembolso) || 0);
  if (reembolso < 0) throw new RegraDeNegocioViolada('REEMBOLSO', 'Reembolso inválido.');
  if (reembolso > 0) {
    if (o.tipo === 'dano' && reembolso > POLITICA_REEMBOLSO.limiteDano) {
      throw new RegraDeNegocioViolada('LIMITE_REEMBOLSO', 'A Política de Reembolso cobre danos de até R$ 500,00 por ocorrência.');
    }
    if (o.tipo === 'falta_diarista' && reembolso > r.totalPago) {
      throw new RegraDeNegocioViolada('LIMITE_REEMBOLSO', 'O reembolso por falta não pode passar do valor pago.');
    }
    if (!['dano', 'falta_diarista'].includes(o.tipo)) {
      throw new RegraDeNegocioViolada('SEM_REEMBOLSO', 'Reembolso só para dano material ou falta da profissional.');
    }
  }
  return { ...o, status: 'resolvida', resolucao: resolucao.slice(0, 1000), reembolso, resolvidaEm: r.agora };
}
