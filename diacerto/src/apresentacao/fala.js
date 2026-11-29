import { descreverImovel } from './formatos.js';

// RF19: o pedido lido em voz alta para a profissional, com a voz do próprio aparelho.
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "195 reais" ou "195 reais e 50 centavos" */
export function reaisPorExtenso(centavos) {
  const r = Math.floor(centavos / 100); const c = centavos % 100;
  return `${r} ${r === 1 ? 'real' : 'reais'}${c ? ` e ${c} centavos` : ''}`;
}

/** Texto falado de um pedido novo (sem endereço: ele só aparece depois do aceite). */
export function textoDoPedido(a) {
  const d = new Date(a.inicio);
  return [
    'Novo pedido.',
    `${SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}, das ${a.horaInicio} às ${a.horaFim} horas.`,
    a.clienteRegiao ? `Região: ${a.clienteRegiao}.` : '',
    `Você recebe ${reaisPorExtenso(a.valores.recebeDiarista)}, já com o transporte.`,
    a.modalidade === 'pacote' ? 'É de um pacote.' : '',
    a.serie ? `Atendimento recorrente: ${a.serie}.` : '',
    a.imovel ? `Imóvel: ${descreverImovel(a.imovel).replaceAll(' · ', ', ')}.` : '',
    a.tarefas?.length ? `Tarefas: ${a.tarefas.join(', ')}.` : '',
    a.materiais === 'profissional' ? 'Você leva os produtos de limpeza.' : 'Os produtos são do cliente.',
    a.observacoes ? `Recado do cliente: ${a.observacoes}` : '',
  ].filter(Boolean).join(' ');
}

/** Fala o texto em português; devolve false se o aparelho não tem voz. */
export function falar(texto) {
  const voz = globalThis.speechSynthesis;
  if (!voz || typeof SpeechSynthesisUtterance === 'undefined') return false;
  voz.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'pt-BR'; u.rate = 0.95;
  const pt = voz.getVoices().find((v) => v.lang?.toLowerCase().startsWith('pt'));
  if (pt) u.voice = pt;
  voz.speak(u);
  return true;
}
