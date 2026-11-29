import { percentualDe } from './dinheiro.js';
import { PARAMETROS_PADRAO } from './parametros.js';

// Indicadores de interrupção do piloto (documento "Análise crítica e modelo do piloto").
// Cada indicador traz valor, faixa (verde, amarelo, vermelho ou sem_dados) e a regra usada.

const DIA = 864e5;

/** Margem de contribuição de um atendimento concluído, com os custos variáveis hipotéticos. */
export function margemDeContribuicao(a, custos = PARAMETROS_PADRAO.custosVariaveis) {
  const v = a.valores;
  const taxa = a.metodo === 'cartao' ? custos.taxaCartao : custos.taxaPix;
  const pagamento = percentualDe(v.totalCliente, taxa) + custos.tarifaSplit;
  const imposto = percentualDe(Math.max(v.receitaPlataforma, 0), custos.aliquotaImposto);
  return v.receitaPlataforma - pagamento - imposto - custos.seguro - custos.reserva - custos.suporte;
}

function faixa(valor, verde, vermelho, maiorMelhor) {
  if (valor === null) return 'sem_dados';
  if (maiorMelhor) return valor >= verde ? 'verde' : valor < vermelho ? 'vermelho' : 'amarelo';
  return valor <= verde ? 'verde' : valor > vermelho ? 'vermelho' : 'amarelo';
}
const razao = (n, d) => (d ? n / d : null);

/**
 * @param {{atendimentos:any[], ocorrencias:any[], agora:Date}} dados
 */
export function calcularIndicadores({ atendimentos, ocorrencias, agora }, parametros = PARAMETROS_PADRAO) {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const concluidos = atendimentos.filter((a) => a.status === 'concluido');
  const pedidos = atendimentos.filter((a) => a.status !== 'recusado');
  const cancelados = atendimentos.filter((a) => a.status === 'cancelado');
  const realizados = atendimentos.filter((a) => ['aceito', 'em_andamento', 'concluido'].includes(a.status) || a.status === 'cancelado');
  const faltas = ocorrencias.filter((o) => o.tipo === 'falta_diarista');

  // recompra: clientes cujo 1º atendimento concluído tem 30+ dias; voltou a reservar em até 30 dias?
  const porCliente = new Map();
  for (const a of atendimentos) {
    if (!porCliente.has(a.clienteId)) porCliente.set(a.clienteId, []);
    porCliente.get(a.clienteId).push(a);
  }
  let elegiveis = 0; let voltaram = 0;
  for (const lista of porCliente.values()) {
    const ordem = lista.filter((a) => a.status === 'concluido').sort((x, y) => x.inicio - y.inicio);
    if (!ordem.length || hoje - ordem[0].inicio.getTime() < 30 * DIA) continue;
    elegiveis++;
    const primeiro = ordem[0].inicio.getTime();
    if (lista.some((a) => a !== ordem[0] && !['recusado', 'cancelado'].includes(a.status)
      && a.inicio.getTime() > primeiro && a.inicio.getTime() - primeiro <= 30 * DIA)) voltaram++;
  }

  // vazamento: pares com 2+ concluídos, sem nada nos últimos 30 dias nem agendado, e sem reclamação
  const pares = new Map();
  for (const a of atendimentos) {
    const k = `${a.clienteId}|${a.diaristaId}`;
    if (!pares.has(k)) pares.set(k, []);
    pares.get(k).push(a);
  }
  const comReclamacao = new Set(ocorrencias.map((o) => {
    const a = atendimentos.find((x) => x.id === o.atendimentoId);
    return a ? `${a.clienteId}|${a.diaristaId}` : null;
  }));
  let paresFieis = 0; let sumiram = 0;
  for (const [k, lista] of pares) {
    if (lista.filter((a) => a.status === 'concluido').length < 2) continue;
    paresFieis++;
    const ativoRecente = lista.some((a) => !['recusado', 'cancelado'].includes(a.status) && a.inicio.getTime() >= hoje - 30 * DIA);
    if (!ativoRecente && !comReclamacao.has(k)) sumiram++;
  }

  const margens = concluidos.map((a) => margemDeContribuicao(a, parametros.custosVariaveis));
  const margemMedia = margens.length ? Math.round(margens.reduce((s, m) => s + m, 0) / margens.length) : null;
  const gravesAtrasadas = ocorrencias.filter((o) => o.gravidade === 'grave' && o.status === 'aberta'
    && agora.getTime() - new Date(o.abertaEm).getTime() > 72 * 36e5).length;

  // RF21: perda acumulada x teto, custo por cliente conquistado e frequência por dupla
  const acompanhamento = acompanharPiloto({ atendimentos, ocorrencias, agora, margens: concluidos.map((a, i) => [a, margens[i]]) }, parametros);

  const mes = (a) => a.concluidoEm && a.concluidoEm.getMonth() === agora.getMonth() && a.concluidoEm.getFullYear() === agora.getFullYear();
  const doMes = concluidos.filter(mes);

  const t = parametros.metasPiloto;
  const indicador = (id, rotulo, valor, formato, verde, vermelho, maiorMelhor, regra) =>
    ({ id, rotulo, valor, formato, faixa: faixa(valor, verde, vermelho, maiorMelhor), regra });

  return {
    indicadores: [
      indicador('recompra', 'Recompra em 30 dias', razao(voltaram, elegiveis), 'percentual', t.recompraVerde, t.recompraVermelho, true,
        `Clientes com 30+ dias desde o 1º atendimento (${elegiveis}) que reservaram de novo em até 30 dias.`),
      indicador('vazamento', 'Pares que sumiram', razao(sumiram, paresFieis), 'percentual', t.vazamentoVerde, t.vazamentoVermelho, false,
        `Duplas com 2+ atendimentos (${paresFieis}) sem reserva há 30 dias e sem reclamação.`),
      indicador('cancelamento', 'Cancelamentos', razao(cancelados.length, pedidos.length), 'percentual', t.cancelamentoVerde, t.cancelamentoVermelho, false,
        `${cancelados.length} de ${pedidos.length} pedidos não recusados.`),
      indicador('falta', 'Faltas da profissional', razao(faltas.length, realizados.length), 'percentual', t.faltaVerde, t.faltaVermelho, false,
        `${faltas.length} ocorrências de falta em ${realizados.length} atendimentos aceitos.`),
      indicador('margem', 'Margem de contribuição média', margemMedia, 'reais', t.margemVerde, 0, true,
        `Média de ${concluidos.length} atendimentos concluídos, já descontados pagamento, imposto, seguro, reserva e suporte.`),
      indicador('graves', 'Ocorrências graves abertas há mais de 72h', ocorrencias.length || atendimentos.length ? gravesAtrasadas : null, 'numero', 0, 0, false,
        'Qualquer uma é sinal vermelho.'),
      acompanhamento.perda, acompanhamento.cac, acompanhamento.duplasNoLimite,
    ],
    pares: acompanhamento.pares,
    resultado: acompanhamento.resultado,
    mes: {
      atendimentos: doMes.length,
      transacionado: doMes.reduce((s, a) => s + a.valores.totalCliente, 0),
      receita: doMes.reduce((s, a) => s + a.valores.receitaPlataforma, 0),
      reembolsos: ocorrencias.filter((o) => o.resolvidaEm && new Date(o.resolvidaEm).getMonth() === agora.getMonth()).reduce((s, o) => s + o.reembolso, 0),
    },
  };
}

const ABERTOS_OU_FEITOS = new Set(['solicitado', 'aceito', 'em_andamento', 'concluido']);
const SEMANA = 7 * DIA;
/** Segunda-feira 00h da semana da data. */
function inicioDaSemana(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x.getTime();
}

/**
 * RF21. Resultado acumulado do piloto (margem dos concluídos − reembolsos − custo fixo e divulgação
 * por mês decorrido), comparado ao teto de perda; custo por cliente conquistado (divulgação + cupons
 * do 1º atendimento) contra a margem que cada cliente já deu; e a frequência de cada dupla.
 */
export function acompanharPiloto({ atendimentos, ocorrencias, agora, margens }, parametros = PARAMETROS_PADRAO) {
  const p = parametros.piloto ?? PARAMETROS_PADRAO.piloto;
  const t = { ...PARAMETROS_PADRAO.metasPiloto, ...parametros.metasPiloto };
  const indicador = (id, rotulo, valor, formato, verde, vermelho, maiorMelhor, regra) =>
    ({ id, rotulo, valor, formato, faixa: faixa(valor, verde, vermelho, maiorMelhor), regra });
  const brl = (c) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const datas = atendimentos.filter((a) => a.status !== 'recusado').map((a) => a.inicio.getTime());
  const inicio = datas.length ? Math.min(...datas) : null;
  const meses = inicio === null ? 0 : Math.max(1, Math.ceil((agora.getTime() - inicio) / (30 * DIA)));
  const margemTotal = margens.reduce((s, [, m]) => s + m, 0);
  const reembolsos = ocorrencias.reduce((s, o) => s + (o.reembolso ?? 0), 0);
  const fixos = (p.custoFixoMensal + p.divulgacaoMensal) * meses;
  const resultado = margemTotal - reembolsos - fixos;
  const perda = Math.max(0, -resultado);
  const perdaIndicador = indicador('perda', 'Perda acumulada / teto', inicio === null || !p.tetoPerda ? null : perda / p.tetoPerda, 'percentual',
    t.perdaVerde, t.perdaVermelho, false,
    `${brl(perda)} de ${brl(p.tetoPerda)}. Em ${meses} ${meses === 1 ? 'mês' : 'meses'}: margem ${brl(margemTotal)}, reembolsos ${brl(reembolsos)}, custo fixo e divulgação ${brl(fixos)}.`);

  // clientes conquistados: quem já teve um atendimento concluído
  const primeiro = new Map();
  const margemPorCliente = new Map();
  for (const [a, m] of margens) {
    const atual = primeiro.get(a.clienteId);
    if (!atual || a.inicio < atual.inicio) primeiro.set(a.clienteId, a);
    margemPorCliente.set(a.clienteId, (margemPorCliente.get(a.clienteId) ?? 0) + m);
  }
  const clientes = primeiro.size;
  const cupons = [...primeiro.values()].reduce((s, a) => s + (a.valores.cupom ?? 0), 0);
  const custoAquisicao = p.divulgacaoMensal * meses + cupons;
  const cac = clientes ? Math.round(custoAquisicao / clientes) : null;
  const margemMedia = clientes ? Math.round([...margemPorCliente.values()].reduce((s, m) => s + m, 0) / clientes) : 0;
  const cacIndicador = indicador('cac', 'Custo por cliente conquistado', cac, 'reais', margemMedia, 2 * margemMedia, false,
    `${clientes} clientes com atendimento concluído; divulgação ${brl(p.divulgacaoMensal * meses)} e cupons do 1º atendimento ${brl(cupons)}. Verde quando a margem média por cliente (${brl(margemMedia)}) já cobre o custo.`);

  // frequência por dupla nas 5 últimas semanas (as 4 fechadas e a atual)
  const hojeSemana = inicioDaSemana(agora);
  const janela = hojeSemana - 4 * SEMANA;
  const limite = parametros.limiteSemanalMesmoCliente ?? 2;
  const porDupla = new Map();
  for (const a of atendimentos) {
    if (!ABERTOS_OU_FEITOS.has(a.status)) continue;
    const k = `${a.clienteId}|${a.diaristaId}`;
    if (!porDupla.has(k)) porDupla.set(k, { clienteId: a.clienteId, diaristaId: a.diaristaId, concluidos: 0, semanas: new Map() });
    const d = porDupla.get(k);
    if (a.status === 'concluido') d.concluidos++;
    const s = inicioDaSemana(a.inicio);
    if (s >= janela && s <= hojeSemana) d.semanas.set(s, (d.semanas.get(s) ?? 0) + 1);
  }
  const pares = [...porDupla.values()].map((d) => {
    const total = [...d.semanas.values()].reduce((s, n) => s + n, 0);
    const semanasNoLimite = [...d.semanas.values()].filter((n) => n >= limite).length;
    return { clienteId: d.clienteId, diaristaId: d.diaristaId, concluidos: d.concluidos, ultimas4Semanas: total,
      mediaSemanal: Math.round((total / 5) * 10) / 10, semanasNoLimite };
  }).filter((d) => d.concluidos > 0 || d.ultimas4Semanas > 0)
    .sort((a, b) => b.semanasNoLimite - a.semanasNoLimite || b.ultimas4Semanas - a.ultimas4Semanas || b.concluidos - a.concluidos);
  const noLimite = pares.filter((d) => d.semanasNoLimite >= 3).length;
  const duplasIndicador = indicador('duplasNoLimite', 'Duplas no limite semanal', atendimentos.length ? noLimite : null, 'numero', 0, 2, false,
    `Duplas com ${limite} atendimentos por semana em 3 ou mais das últimas 5 semanas. O sistema já impede o ${limite + 1}º; acompanhe com a revisão jurídica (LC 150).`);

  return { perda: perdaIndicador, cac: cacIndicador, duplasNoLimite: duplasIndicador, pares,
    resultado: { meses, margem: margemTotal, reembolsos, fixos, resultado, teto: p.tetoPerda, clientes, custoAquisicao } };
}
