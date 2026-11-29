import { RegraDeNegocioViolada } from './erros.js';

// RF12: regulamento aplicado. Advertência, suspensão e descredenciamento com motivo, prazo para a
// pessoa se manifestar e decisão fundamentada. O efeito (sair da busca, não aceitar nem fazer
// pedidos) só começa depois da decisão: é o que garante o direito de defesa.

export const TIPOS_MEDIDA = Object.freeze({ advertencia: 'Advertência', suspensao: 'Suspensão', descredenciamento: 'Descredenciamento' });
export const PRAZO_MANIFESTACAO_DIAS = 5;
export const STATUS_MEDIDA = Object.freeze({ aguardando: 'Aguardando manifestação', aplicada: 'Aplicada', arquivada: 'Arquivada' });

const texto = (v, min, max, codigo, msg) => {
  const t = String(v ?? '').trim();
  if (t.length < min) throw new RegraDeNegocioViolada(codigo, msg);
  return t.slice(0, max);
};

/** @param {{id:string, pessoa:{tipo:'diarista'|'cliente', id:string}, tipo:string, motivo:string, suspensaoDias?:number, ocorrenciaId?:string|null, autor:string, agora:Date}} d */
export function novaMedida(d) {
  if (!['diarista', 'cliente'].includes(d.pessoa?.tipo) || !d.pessoa?.id) throw new RegraDeNegocioViolada('MEDIDA', 'Informe a quem a medida se aplica.');
  if (!TIPOS_MEDIDA[d.tipo]) throw new RegraDeNegocioViolada('MEDIDA', 'Escolha advertência, suspensão ou descredenciamento.');
  const motivo = texto(d.motivo, 20, 1000, 'MOTIVO', 'Descreva os fatos e a regra descumprida (ao menos 20 caracteres). A pessoa vai ler.');
  const suspensaoDias = d.tipo === 'suspensao' ? Number(d.suspensaoDias) : null;
  if (d.tipo === 'suspensao' && (!Number.isInteger(suspensaoDias) || suspensaoDias < 1 || suspensaoDias > 90)) {
    throw new RegraDeNegocioViolada('MEDIDA', 'A suspensão vai de 1 a 90 dias.');
  }
  const prazo = new Date(d.agora.getTime() + PRAZO_MANIFESTACAO_DIAS * 864e5);
  return { id: d.id, pessoa: { tipo: d.pessoa.tipo, id: d.pessoa.id }, tipo: d.tipo, motivo, suspensaoDias, ocorrenciaId: d.ocorrenciaId ?? null,
    abertaPor: d.autor, abertaEm: d.agora, prazoManifestacao: prazo, manifestacao: null, manifestadaEm: null,
    status: 'aguardando', decisao: null, fundamentacao: '', decididaPor: null, decididaEm: null, vigenteAte: null };
}

export function manifestar(m, textoManifestacao, agora) {
  if (m.status !== 'aguardando') throw new RegraDeNegocioViolada('MEDIDA', 'Esta medida já foi decidida.');
  if (m.manifestacao) throw new RegraDeNegocioViolada('MEDIDA', 'Você já enviou a sua manifestação.');
  if (agora > new Date(m.prazoManifestacao)) throw new RegraDeNegocioViolada('PRAZO', 'O prazo para se manifestar terminou. Fale com a operação.');
  return { ...m, manifestacao: texto(textoManifestacao, 10, 2000, 'MANIFESTACAO', 'Escreva a sua versão (ao menos 10 caracteres).'), manifestadaEm: agora };
}

/** A operação decide depois da manifestação ou do fim do prazo, com fundamentação. */
export function decidir(m, { decisao, fundamentacao, autor, agora }) {
  if (m.status !== 'aguardando') throw new RegraDeNegocioViolada('MEDIDA', 'Esta medida já foi decidida.');
  if (!m.manifestacao && agora <= new Date(m.prazoManifestacao)) {
    throw new RegraDeNegocioViolada('PRAZO', `Espere a manifestação ou o fim do prazo (${new Date(m.prazoManifestacao).toLocaleDateString('pt-BR')}).`);
  }
  if (!['aplicar', 'arquivar'].includes(decisao)) throw new RegraDeNegocioViolada('MEDIDA', 'Decida aplicar ou arquivar.');
  const f = texto(fundamentacao, 20, 2000, 'FUNDAMENTACAO', 'Fundamente a decisão, considerando a manifestação (ao menos 20 caracteres).');
  const aplicada = decisao === 'aplicar';
  return { ...m, status: aplicada ? 'aplicada' : 'arquivada', decisao, fundamentacao: f, decididaPor: autor, decididaEm: agora,
    vigenteAte: aplicada && m.tipo === 'suspensao' ? new Date(agora.getTime() + m.suspensaoDias * 864e5) : null };
}

/** Restrição em vigor para a pessoa: 'descredenciada', 'suspensa' (com data) ou null. */
export function restricaoVigente(medidas, agora) {
  const aplicadas = medidas.filter((m) => m.status === 'aplicada');
  if (aplicadas.some((m) => m.tipo === 'descredenciamento')) return { tipo: 'descredenciamento', ate: null };
  const susp = aplicadas.filter((m) => m.tipo === 'suspensao' && agora < new Date(m.vigenteAte)).sort((a, b) => new Date(b.vigenteAte) - new Date(a.vigenteAte))[0];
  return susp ? { tipo: 'suspensao', ate: susp.vigenteAte } : null;
}
