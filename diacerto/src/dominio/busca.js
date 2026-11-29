import { RegraDeNegocioViolada } from './erros.js';

// RF20: filtros e ordem da busca. Recebe os resumos já disponíveis (região, data, duração).
export const ORDENS_DA_BUSCA = Object.freeze({ relevancia: 'Mais indicadas', preco: 'Menor preço', nota: 'Melhor avaliadas' });
export const NOTAS_MINIMAS = Object.freeze([4, 4.5]);

/** Lê os filtros vindos da tela ou da API; valores inválidos viram erro claro. */
export function lerFiltrosDaBusca(f = {}) {
  const tarefas = [].concat(f.tarefas ?? []).flatMap((t) => String(t).split(',')).map((t) => t.trim()).filter(Boolean);
  const precoMax = f.precoMax === undefined || f.precoMax === null || f.precoMax === '' ? null : Number(f.precoMax);
  if (precoMax !== null && (!Number.isInteger(precoMax) || precoMax <= 0)) throw new RegraDeNegocioViolada('FILTRO', 'Preço máximo inválido.');
  const notaMin = f.notaMin === undefined || f.notaMin === null || f.notaMin === '' ? null : Number(f.notaMin);
  if (notaMin !== null && !(notaMin >= 1 && notaMin <= 5)) throw new RegraDeNegocioViolada('FILTRO', 'Nota mínima inválida.');
  const ordem = ORDENS_DA_BUSCA[f.ordem] ? f.ordem : 'relevancia';
  return { tarefas, precoMax, notaMin, levaMateriais: f.levaMateriais === true || f.levaMateriais === 'sim', ordem };
}

/**
 * @param {{nota:number|null, atendimentos:number, totalAvulso:number, tarefas:string[], verificada:boolean, levaMateriais?:boolean}[]} lista
 */
export function filtrarBusca(lista, filtros) {
  const f = lerFiltrosDaBusca(filtros);
  const saida = lista.filter((p) => f.tarefas.every((t) => p.tarefas.includes(t))
    && (f.precoMax === null || p.totalAvulso <= f.precoMax)
    && (f.notaMin === null || (p.nota !== null && p.nota >= f.notaMin))
    && (!f.levaMateriais || p.levaMateriais));
  const nota = (p) => p.nota ?? 0;
  const ordens = {
    // verificadas primeiro; depois nota (com peso para quem tem histórico) e experiência na plataforma
    // quem tem a região buscada como preferencial vem antes de quem só atende
    relevancia: (a, b) => Number(Boolean(b.preferencial)) - Number(Boolean(a.preferencial)) || Number(b.verificada) - Number(a.verificada) || nota(b) - nota(a) || b.atendimentos - a.atendimentos,
    preco: (a, b) => a.totalAvulso - b.totalAvulso || nota(b) - nota(a),
    nota: (a, b) => nota(b) - nota(a) || b.atendimentos - a.atendimentos,
  };
  return saida.sort(ordens[f.ordem]);
}
