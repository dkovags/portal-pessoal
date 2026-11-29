import { RegraDeNegocioViolada } from './erros.js';

// RF18: mensagens dentro do atendimento. O contato fica na plataforma: telefone, e-mail e
// links de mensageiro são ocultados, e o histórico serve de prova numa disputa.

export const TAMANHO_MAXIMO_MENSAGEM = 1000;
export const DIAS_APOS_ATENDIMENTO = 7;
export const CONTATO_OCULTO = '[contato oculto]';
const ABERTOS = new Set(['solicitado', 'aceito', 'em_andamento', 'concluido', 'cancelado']);

const PADROES_DE_CONTATO = [
  /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, // e-mail
  /(wa\.me|whatsapp\.com|t\.me|instagram\.com)\/\S*/gi, // links de mensageiro e rede social
  /(\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?9?[\s.-]?\d{4}[\s.-]?\d{4}/g, // celular ou fixo com DDD
  /\b\d[\d\s.-]{7,}\d\b/g, // sequência longa de dígitos (telefone escrito de outro jeito)
];

/** Troca telefone, e-mail e links de mensageiro por "[contato oculto]". */
export function ocultarContato(texto) {
  return PADROES_DE_CONTATO.reduce((t, p) => t.replace(p, CONTATO_OCULTO), texto);
}

/** Fim do atendimento (data e hora de término). */
const fimDe = (a) => new Date(a.inicio.getFullYear(), a.inicio.getMonth(), a.inicio.getDate(), a.horaFim);

/**
 * A conversa abre com o pedido e fecha 7 dias depois do horário do atendimento (ou do cancelamento).
 * Pedido recusado não tem conversa.
 */
export function conversaAberta(a, agora) {
  if (!ABERTOS.has(a.status)) return false;
  const base = a.status === 'cancelado' && a.cancelamento?.em ? new Date(a.cancelamento.em) : fimDe(a);
  return agora.getTime() <= base.getTime() + DIAS_APOS_ATENDIMENTO * 864e5;
}

/** Quem participa do atendimento: o cliente e a profissional dele. */
export const participa = (a, pessoa) => (pessoa.tipo === 'cliente' ? a.clienteId === pessoa.id : pessoa.tipo === 'diarista' && a.diaristaId === pessoa.id);

/** @param {{id:string, atendimento:any, autor:{tipo:'cliente'|'diarista', id:string}, texto:string, agora:Date}} p */
export function novaMensagem({ id, atendimento, autor, texto, agora }) {
  if (!participa(atendimento, autor)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
  if (!conversaAberta(atendimento, agora)) throw new RegraDeNegocioViolada('CONVERSA_FECHADA', 'A conversa deste atendimento está encerrada. Para um problema, use "Pedir ajuda".');
  const limpo = String(texto ?? '').trim();
  if (!limpo) throw new RegraDeNegocioViolada('MENSAGEM', 'Escreva a mensagem.');
  if (limpo.length > TAMANHO_MAXIMO_MENSAGEM) throw new RegraDeNegocioViolada('MENSAGEM', `A mensagem pode ter até ${TAMANHO_MAXIMO_MENSAGEM} caracteres.`);
  const final = ocultarContato(limpo).slice(0, TAMANHO_MAXIMO_MENSAGEM);
  return { id, atendimentoId: atendimento.id, autor: { tipo: autor.tipo, id: autor.id }, texto: final,
    contatoOculto: final !== limpo, enviadaEm: agora, lidaEm: null };
}
