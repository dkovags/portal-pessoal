// RF17: recibo do cliente, extrato e informe anual da profissional e receita da plataforma por mês.
// Datas: repasse conta no mês em que foi liberado; taxa de cancelamento, no mês do cancelamento.

const mesDe = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

/** Recibo de um atendimento para o cliente (documento de controle; não é nota fiscal). */
export function reciboDoAtendimento(a, diaristaNome) {
  const v = a.valores;
  const cobrado = a.status === 'cancelado' ? (a.taxaCancelamento ?? 0) : a.pacoteId ? 0 : v.totalCliente;
  return {
    numero: a.id, data: a.inicio, horaInicio: a.horaInicio, horaFim: a.horaFim, profissional: diaristaNome, status: a.status,
    modalidade: a.modalidade, pacoteId: a.pacoteId ?? null, metodo: a.metodo,
    itens: a.status === 'cancelado' ? [{ descricao: 'Parte da profissional no cancelamento fora do prazo', valor: a.taxaCancelamento ?? 0 }]
      : [{ descricao: 'Serviço de limpeza (profissional autônoma)', valor: v.servico }, { descricao: 'Transporte', valor: v.transporte },
        { descricao: 'Taxa de intermediação DiaCerto', valor: v.taxaCliente }, ...(v.cupom ? [{ descricao: `Desconto (cupom ${a.cupomCodigo ?? ''})`.trim(), valor: -v.cupom }] : [])],
    total: a.pacoteId && a.status !== 'cancelado' ? v.totalCliente : cobrado,
    pagoNoPacote: Boolean(a.pacoteId) && a.status !== 'cancelado',
  };
}

/** Lançamentos de dinheiro recebido pela profissional (repasses, cancelamentos fora do prazo e bônus de indicação). */
export function lancamentosDaDiarista(atendimentos, bonus = []) {
  const saida = [];
  for (const a of atendimentos) {
    if (a.repasse?.status === 'liberado') {
      saida.push({ atendimentoId: a.id, data: new Date(a.repasse.decididoEm), dataAtendimento: a.inicio, tipo: 'repasse',
        servico: a.valores.servico, comissao: a.valores.comissao, transporte: a.valores.transporte, valor: a.valores.recebeDiarista });
    } else if (a.status === 'cancelado' && (a.taxaCancelamento ?? 0) > 0) {
      saida.push({ atendimentoId: a.id, data: new Date(a.cancelamento?.em ?? a.inicio), dataAtendimento: a.inicio, tipo: 'cancelamento',
        servico: 0, comissao: 0, transporte: 0, valor: a.taxaCancelamento });
    }
  }
  for (const b of bonus) {
    if (b.situacao === 'bonus_pago' && b.bonus > 0) saida.push({ indicacaoId: b.id, data: new Date(b.bonusPagoEm), tipo: 'bonus_indicacao', servico: 0, comissao: 0, transporte: 0, valor: b.bonus });
  }
  return saida.sort((x, y) => x.data - y.data);
}

export function extratoDoMes(atendimentos, mes, bonus = []) {
  const itens = lancamentosDaDiarista(atendimentos, bonus).filter((l) => mesDe(l.data) === mes);
  return { mes, itens, total: itens.reduce((s, l) => s + l.valor, 0), comissao: itens.reduce((s, l) => s + l.comissao, 0) };
}

export function informeAnual(atendimentos, ano, bonus = []) {
  const itens = lancamentosDaDiarista(atendimentos, bonus).filter((l) => l.data.getFullYear() === Number(ano));
  const meses = Array.from({ length: 12 }, (_, i) => {
    const doMes = itens.filter((l) => l.data.getMonth() === i);
    return { mes: i + 1, recebido: doMes.reduce((s, l) => s + l.valor, 0), atendimentos: doMes.filter((l) => l.tipo === 'repasse').length };
  });
  return { ano: Number(ano), meses, total: itens.reduce((s, l) => s + l.valor, 0), comissaoPaga: itens.reduce((s, l) => s + l.comissao, 0),
    atendimentos: itens.filter((l) => l.tipo === 'repasse').length,
    bonusIndicacao: itens.filter((l) => l.tipo === 'bonus_indicacao').reduce((s, l) => s + l.valor, 0) };
}

/** Receita da plataforma no mês (base para a nota fiscal do contador): atendimentos com repasse liberado. */
export function receitaDoMes(atendimentos, mes) {
  const itens = atendimentos.filter((a) => a.repasse?.status === 'liberado' && mesDe(a.repasse.decididoEm) === mes)
    .map((a) => ({ atendimentoId: a.id, data: new Date(a.repasse.decididoEm), clienteId: a.clienteId, comissao: a.valores.comissao,
      taxaCliente: a.valores.taxaCliente, cupom: a.valores.cupom, receita: a.valores.receitaPlataforma, totalCliente: a.valores.totalCliente }))
    .sort((x, y) => x.data - y.data);
  return { mes, itens, receita: itens.reduce((s, i) => s + i.receita, 0), cupons: itens.reduce((s, i) => s + i.cupom, 0) };
}
