import { RegraDeNegocioViolada } from './erros.js';
import { chaveData } from './agenda.js';

// RF08: agendamento recorrente com a mesma profissional. A série gera os pedidos das próximas
// semanas, um por data; cada pedido segue o fluxo normal (aceite, cobrança, código, conclusão).

export const FREQUENCIAS = Object.freeze({ semanal: 'Toda semana', quinzenal: 'A cada 15 dias' });
export const HORIZONTE_RECORRENCIA_DIAS = 28;
const PASSO = { semanal: 7, quinzenal: 14 };

const dataDaChave = (k) => { const [a, m, d] = k.split('-').map(Number); return new Date(a, m - 1, d); };

/** @param {{id:string, clienteId:string, diaristaId:string, inicio:string, horaInicio:number, duracao:string, frequencia:string, agora:Date}} d */
export function novaRecorrencia(d) {
  if (!FREQUENCIAS[d.frequencia]) throw new RegraDeNegocioViolada('FREQUENCIA', 'Escolha toda semana ou a cada 15 dias.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.inicio))) throw new RegraDeNegocioViolada('DATA', 'Escolha a data do primeiro atendimento.');
  return { id: d.id, clienteId: d.clienteId, diaristaId: d.diaristaId, inicio: d.inicio, diaDaSemana: dataDaChave(d.inicio).getDay(),
    horaInicio: d.horaInicio, duracao: d.duracao, frequencia: d.frequencia, metodo: d.metodo === 'cartao' ? 'cartao' : 'pix',
    imovel: d.imovel ?? null, tarefas: d.tarefas ?? [], materiais: d.materiais ?? 'cliente', instrucoes: d.instrucoes ?? '', observacoes: d.observacoes ?? '',
    ativa: true, criadaEm: d.agora, encerradaEm: null, pulos: [] };
}

/** Datas da série entre a data inicial e o horizonte (inclusive). */
export function datasDaRecorrencia(r, agora, horizonteDias = HORIZONTE_RECORRENCIA_DIAS) {
  const ate = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + horizonteDias);
  const saida = [];
  for (let d = dataDaChave(r.inicio); d <= ate; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + PASSO[r.frequencia])) saida.push(chaveData(d));
  return saida;
}
