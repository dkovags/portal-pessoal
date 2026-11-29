import { RegraDeNegocioViolada } from './erros.js';

// RF16: direitos do titular (art. 18 da LGPD). Ver e baixar os próprios dados é imediato;
// corrigir cadastro de cliente também. Exclusão e demais pedidos viram solicitação com prazo
// e resposta registrada. Exclusão anonimiza: o que a lei manda guardar (atendimentos, pagamentos,
// aceites) fica, sem nome, contato e endereço.

export const TIPOS_SOLICITACAO = Object.freeze({
  exclusao: 'Exclusão dos meus dados', correcao: 'Correção de dados', informacao: 'Informação sobre compartilhamento',
  revogacao: 'Revogação de consentimento', outro: 'Outro pedido',
});
export const PRAZO_RESPOSTA_DIAS = 15; // art. 19, II, da LGPD (acesso completo); usado como prazo padrão

export function novaSolicitacao({ id, pessoa, tipo, detalhes, agora }) {
  if (!['cliente', 'diarista'].includes(pessoa?.tipo) || !pessoa?.id) throw new RegraDeNegocioViolada('SOLICITACAO', 'Pessoa não identificada.');
  if (!TIPOS_SOLICITACAO[tipo]) throw new RegraDeNegocioViolada('SOLICITACAO', 'Escolha o tipo de pedido.');
  const d = String(detalhes ?? '').trim();
  if (tipo !== 'exclusao' && d.length < 10) throw new RegraDeNegocioViolada('SOLICITACAO', 'Conte o que você precisa (ao menos 10 caracteres).');
  return { id, pessoa: { tipo: pessoa.tipo, id: pessoa.id }, tipo, detalhes: d.slice(0, 1000), criadaEm: agora,
    prazo: new Date(agora.getTime() + PRAZO_RESPOSTA_DIAS * 864e5), status: 'aberta', resposta: '', respondidaPor: null, respondidaEm: null };
}

export function responderSolicitacao(s, { status, resposta, autor, agora }) {
  if (s.status !== 'aberta') throw new RegraDeNegocioViolada('SOLICITACAO', 'Este pedido já foi respondido.');
  if (!['atendida', 'negada'].includes(status)) throw new RegraDeNegocioViolada('SOLICITACAO', 'Responda como atendido ou negado.');
  const r = String(resposta ?? '').trim();
  if (r.length < 10) throw new RegraDeNegocioViolada('RESPOSTA', 'Escreva a resposta para a pessoa (ao menos 10 caracteres).');
  return { ...s, status, resposta: r.slice(0, 2000), respondidaPor: autor, respondidaEm: agora };
}

export const REMOVIDO = 'Dado removido a pedido do titular';
