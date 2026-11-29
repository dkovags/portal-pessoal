import { RegraDeNegocioViolada } from './erros.js';

// Regiões do piloto. O núcleo ("região central de Brasília") abre primeiro; Águas Claras entra no
// meio do piloto, com profissionais dedicadas (a abertura é decisão da operação, não do sistema).

export const REGIOES_NUCLEO = Object.freeze(['Asa Norte', 'Noroeste', 'Asa Sul', 'Sudoeste', 'Cruzeiro', 'Lago Norte', 'Lago Sul']);
export const REGIOES_PILOTO = Object.freeze([...REGIOES_NUCLEO, 'Águas Claras']);
export const NOME_DO_NUCLEO = 'região central de Brasília';

/**
 * Regiões preferenciais: até `maximo`, todas entre as que ela atende. É escolha dela; a busca mostra
 * primeiro quem tem a região como preferencial, e a operação usa isso para ver a cobertura.
 * @param {string[]} preferenciais @param {string[]} regioes @param {number} maximo
 */
export function normalizarPreferenciais(preferenciais, regioes, maximo) {
  const lista = [...new Set((preferenciais ?? []).map(String))].filter((r) => regioes.includes(r));
  if (lista.length > maximo) {
    throw new RegraDeNegocioViolada('PREFERENCIAIS', `Escolha no máximo ${maximo} ${maximo === 1 ? 'região preferencial' : 'regiões preferenciais'}.`);
  }
  return lista;
}

/**
 * Cobertura de cada região: principal = quem a tem como preferencial; alternativa = quem só atende.
 * @param {{id:string, nome:string, regioes:string[], regioesPreferenciais?:string[]}[]} diaristas ativas
 */
export function coberturaPorRegiao(diaristas, regioes = REGIOES_PILOTO) {
  return regioes.map((regiao) => {
    const principais = diaristas.filter((d) => (d.regioesPreferenciais ?? []).includes(regiao));
    const alternativas = diaristas.filter((d) => d.regioes.includes(regiao) && !(d.regioesPreferenciais ?? []).includes(regiao));
    const situacao = !principais.length && !alternativas.length ? 'sem_cobertura'
      : !principais.length ? 'so_alternativa'
        : principais.length + alternativas.length < 2 ? 'so_principal' : 'principal_e_alternativa';
    return { regiao, nucleo: REGIOES_NUCLEO.includes(regiao), situacao,
      principais: principais.map((d) => ({ id: d.id, nome: d.nome })), alternativas: alternativas.map((d) => ({ id: d.id, nome: d.nome })) };
  });
}

export const SITUACOES_DE_COBERTURA = Object.freeze({
  principal_e_alternativa: 'Principal e alternativa',
  so_principal: 'Só uma profissional',
  so_alternativa: 'Sem profissional com preferência',
  sem_cobertura: 'Sem cobertura',
});
