import { RegraDeNegocioViolada } from './erros.js';
import { verificarJanela } from './regras.js';
import { PARAMETROS_PADRAO } from './parametros.js';

// RF09: agenda semanal padrão da profissional (horário por dia da semana), dias avulsos abertos,
// folgas e pausa do perfil. A agenda que vale é a combinação dos quatro.

export const DIAS_DA_SEMANA = Object.freeze(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);
export const HORIZONTE_DIAS = 60;

export const chaveData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataDaChave = (k) => { const [a, m, d] = k.split('-').map(Number); return new Date(a, m - 1, d); };

/** @param {Record<string, {inicio:number, fim:number}|null>} semana chaves 0 (domingo) a 6 */
export function validarAgendaSemanal(semana, parametros = PARAMETROS_PADRAO) {
  const saida = {};
  for (let dia = 0; dia <= 6; dia++) {
    const j = semana?.[dia] ?? semana?.[String(dia)] ?? null;
    if (!j) continue;
    const inicio = Number(j.inicio);
    const fim = Number(j.fim);
    verificarJanela(inicio, fim, parametros);
    if (fim - inicio < 4) throw new RegraDeNegocioViolada('AGENDA', `${DIAS_DA_SEMANA[dia]}: o horário precisa caber ao menos uma meia diária (4 horas).`);
    saida[dia] = { inicio, fim };
  }
  return saida;
}

export function pausadoEm(d, chave) {
  return Boolean(d.pausadoAte) && chave <= d.pausadoAte;
}

/**
 * Dias abertos da profissional: dias avulsos abertos e, nos próximos dias, a semana padrão,
 * menos folgas e o período de pausa. @returns {Record<string, {inicio:number, fim:number}>}
 */
export function agendaEfetiva(d, agora, dias = HORIZONTE_DIAS) {
  const folgas = new Set(d.folgas ?? []);
  const fechado = (k) => folgas.has(k) || pausadoEm(d, k);
  const saida = {};
  for (const [k, j] of Object.entries(d.disponibilidade ?? {})) if (!fechado(k)) saida[k] = { ...j };
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  for (let i = 0; i <= dias; i++) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
    const k = chaveData(dia);
    const padrao = d.agendaSemanal?.[dia.getDay()];
    if (!saida[k] && padrao && !fechado(k)) saida[k] = { ...padrao };
  }
  return saida;
}

export function validarPausa(ate, agora) {
  if (ate === null || ate === undefined || ate === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ate))) throw new RegraDeNegocioViolada('PAUSA', 'Informe até quando o perfil fica pausado.');
  const limite = new Date(agora); limite.setDate(limite.getDate() + 120);
  if (dataDaChave(ate) < new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())) throw new RegraDeNegocioViolada('PAUSA', 'A data da pausa já passou.');
  if (dataDaChave(ate) > limite) throw new RegraDeNegocioViolada('PAUSA', 'A pausa vai até 120 dias. Para parar de vez, fale com a operação.');
  return String(ate);
}
