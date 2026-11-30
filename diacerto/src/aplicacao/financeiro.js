import { reciboDoAtendimento, extratoDoMes, informeAnual, receitaDoMes, RegraDeNegocioViolada } from '../dominio/index.js';

/** RF17: recibos, extratos e receita da plataforma. */
export function criarCasosDeFinanceiro(dep) {
  const bonusPagos = async (diaristaId) => (dep.indicacoesProfissionais
    ? (await dep.indicacoesProfissionais.listar()).filter((i) => i.indicadoraId === diaristaId && i.situacao === 'bonus_pago') : []);
  return {
    async reciboDoAtendimento({ atendimentoId, clienteId }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a || a.clienteId !== clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
      if (!(a.status === 'concluido' || (a.status === 'cancelado' && (a.taxaCancelamento ?? 0) > 0))) {
        throw new RegraDeNegocioViolada('SEM_RECIBO', 'O recibo fica disponível depois do atendimento concluído.');
      }
      const c = await dep.clientes.obter(clienteId);
      return { ...reciboDoAtendimento(a, (await dep.diaristas.obter(a.diaristaId))?.nome ?? '?'), cliente: c?.nome ?? '' };
    },

    async meusRecibos({ clienteId }) {
      return (await dep.atendimentos.listarPorCliente(clienteId))
        .filter((a) => a.status === 'concluido' || (a.status === 'cancelado' && (a.taxaCancelamento ?? 0) > 0))
        .sort((x, y) => y.inicio - x.inicio).map((a) => ({ id: a.id, inicio: a.inicio, status: a.status }));
    },

    async extratoDeRepasses({ diaristaId, mes }) {
      if (!/^\d{4}-\d{2}$/.test(String(mes))) throw new RegraDeNegocioViolada('MES', 'Mês inválido.');
      return extratoDoMes(await dep.atendimentos.listarPorDiarista(diaristaId), mes, await bonusPagos(diaristaId));
    },

    async informeAnualDaDiarista({ diaristaId, ano }) {
      const d = await dep.diaristas.obter(diaristaId);
      return { ...informeAnual(await dep.atendimentos.listarPorDiarista(diaristaId), ano, await bonusPagos(diaristaId)), profissional: d?.nome ?? '' };
    },

    /** Operação: receita do mês, base para a nota fiscal emitida pelo contador. */
    async receitaDaPlataforma({ mes }) {
      if (!/^\d{4}-\d{2}$/.test(String(mes))) throw new RegraDeNegocioViolada('MES', 'Mês inválido.');
      return receitaDoMes(await dep.atendimentos.listarTodos(), mes);
    },
  };
}
