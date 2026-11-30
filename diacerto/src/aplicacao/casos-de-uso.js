import {
  calcularAtendimento, transporteParaRegiao, normalizarTransportePorRegiao, filtrarBusca, validarPrecosDaDiarista, verificarLimiteSemanal, verificarJanela,
  calcularCancelamentoPeloCliente, novoAtendimento, mudarStatus, confirmarChegada, remarcarAtendimento,
  novoPacote, situacaoDoPacote, encerrarPacote as fecharPacote, aplicarParametros,
  novoLocal, normalizarInstrucoes, localVisivelParaDiarista, instrucoesEditaveis, novoImovel, novoEscopo,
  concluirPelaDiarista, confirmarConclusao, contestarConclusao, prazoDeContestacaoAberto, novaOcorrencia,
  resolverOcorrencia, canceladoPeloCliente, cancelarPelaDiarista, registrarFalta, registrarAusencia,
  substituicaoAberta, escopoParaSubstituta, CANCELADO_POR, validarUsoDoCupom, normalizarCodigo,
  agendaEfetiva, validarAgendaSemanal, validarPausa, pausadoEm, novaRecorrencia, datasDaRecorrencia, FREQUENCIAS, restricaoVigente,
  STATUS, STATUS_ATIVOS, REPASSE, RegraDeNegocioViolada, PARAMETROS_PADRAO, normalizarPreferenciais,
} from '../dominio/index.js';
import { chaveDia, deChave } from './datas.js';
import { criarCasosDeCadastro } from './cadastro.js';
import { criarCasosDeOperacao } from './operacao.js';
import { criarCasosDeAcesso } from './acessos.js';
import { criarCasosDeAvaliacao } from './avaliacoes.js';
import { criarCasosDeParametros } from './parametros.js';
import { comRepassesEmDia, pagarRepasse } from './repasses.js';
import { criarCasosDeCupons } from './cupons.js';
import { criarCasosDeRegulamento } from './regulamento.js';
import { criarCasosDeAuditoria } from './auditoria.js';
import { criarCasosDeMensagens } from './mensagens.js';
import { criarCasosDeAjuda } from './ajuda.js';
import { criarCasosDeIndicacaoProfissional } from './indicacao-profissional.js';
import { criarCasosDeTitular } from './titular.js';
import { criarCasosDeFinanceiro } from './financeiro.js';

const HORAS = { diaria: 8, meiaDiaria: 4 };

function media(avaliacoes) {
  if (!avaliacoes.length) return null;
  return Math.round((avaliacoes.reduce((s, a) => s + a.nota, 0) / avaliacoes.length) * 10) / 10;
}

/**
 * Monta os casos de uso com as dependências injetadas (raiz de composição fica na apresentação).
 * Com `configuracao`, cada chamada usa os parâmetros comerciais vigentes naquele momento (RF7).
 * @param {{diaristas:import('./portas.js').RepositorioDiaristas, clientes:import('./portas.js').RepositorioClientes,
 *   atendimentos:import('./portas.js').RepositorioAtendimentos, pacotes:import('./portas.js').RepositorioPacotes,
 *   cupons:import('./portas.js').ServicoCupons, pagamento:import('./portas.js').ServicoPagamento,
 *   notificador:import('./portas.js').Notificador, relogio:import('./portas.js').Relogio,
 *   ids:import('./portas.js').GeradorDeIds, configuracao?:import('./portas.js').RepositorioParametros,
 *   locais:import('./portas.js').RepositorioLocais, ocorrencias?:import('./portas.js').RepositorioOcorrencias,
 *   parametros?:typeof PARAMETROS_PADRAO}} dep
 */
export function criarCasosDeUso(dep) {
  if (!dep.configuracao) return montarCasos(dep);
  const nomes = Object.keys(montarCasos({ ...dep, parametros: PARAMETROS_PADRAO }));
  // Um conjunto novo de casos por chamada: nenhuma chamada vê parâmetros trocados no meio do caminho.
  return Object.fromEntries(nomes.map((nome) => [nome, async (...args) => {
    const vigente = await dep.configuracao.vigente();
    const parametros = aplicarParametros(dep.parametros ?? PARAMETROS_PADRAO, vigente?.valores);
    return montarCasos({ ...dep, parametros })[nome](...args);
  }]));
}

function montarCasos(dep) {
  const parametros = dep.parametros ?? PARAMETROS_PADRAO;
  const horasParaContestar = (parametros.conclusao ?? PARAMETROS_PADRAO.conclusao).horasParaContestar;

  /** Devolve ao cliente e paga a parte da profissional, quando houver (pacote: o que não fica com ela volta como dinheiro). */
  async function acertarCancelamento(a, reembolso, devido, motivo) {
    if (a.autorizacao && reembolso > 0) await dep.pagamento.estornar({ autorizacao: a.autorizacao, valor: reembolso, motivo: `${motivo}:${a.id}` });
    if (a.autorizacao && devido > 0) {
      await dep.pagamento.capturarComSplit({ autorizacao: a.autorizacao, repasseDiarista: devido, motivo: `${motivo}-devido:${a.id}`, idempotencia: `${motivo}:${a.id}` });
    }
  }

  async function daDiarista(atendimentoId, diaristaId) {
    const a = await dep.atendimentos.obter(atendimentoId);
    if (!a || a.diaristaId !== diaristaId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
    return a;
  }

  /** Sugestões de substituta para um atendimento cancelado pela profissional ou com falta (RF05). */
  async function sugestoesPara(a) {
    const agora = dep.relogio.agora();
    const c = await dep.clientes.obter(a.clienteId);
    const data = chaveDia(a.inicio);
    // se o horário original já passou (falta), a substituta começa na próxima hora cheia
    const horaInicio = a.inicio > agora ? a.horaInicio : agora.getHours() + 1;
    const horaFim = horaInicio + HORAS[a.duracao] + (a.duracao === 'diaria' ? 1 : 0);
    if (horaInicio < parametros.janela.inicio || horaFim > parametros.janela.fim) return [];
    const saida = [];
    for (const d of await dep.diaristas.listar({ regiao: c.regiao })) {
      const janela = agendaDe(d)[data];
      if (d.id === a.diaristaId || !janela || horaInicio < janela.inicio || horaFim > janela.fim) continue;
      if (!(await atendivel(d.id, a.clienteId))) continue;
      if ((await diasOcupados(d.id)).has(data)) continue;
      const sim = await casos.simularReserva({ diaristaId: d.id, clienteId: c.id, duracao: a.duracao });
      const escopo = escopoParaSubstituta(a, d);
      saida.push({ ...resumo(d, await concluidosCom(d.id), a.duracao), horaInicio, horaFim, modalidade: sim.modalidade,
        totalCliente: sim.modalidade === 'pacote' ? 0 : sim.valores.totalCliente, faltam: escopo.faltam });
    }
    return saida.sort((x, y) => (y.nota ?? 0) - (x.nota ?? 0));
  }

  /** Grava a agenda e avisa quem pediu aviso se dias novos abriram (RF10). */
  async function salvarAgenda(antes, depois) {
    await dep.diaristas.salvar(depois);
    if (!dep.interesses) return;
    const eraAberto = agendaDe(antes);
    const abriu = Object.keys(agendaDe(depois)).some((k) => !eraAberto[k] && k > chaveDia(dep.relogio.agora()));
    if (!abriu) return;
    for (const i of await dep.interesses.listarPorDiarista(depois.id)) {
      await dep.notificador.enviar({ para: i.clienteId, canal: 'whatsapp', texto: `${depois.nome} abriu horários na agenda. Reserve pelo app.` });
      await dep.interesses.remover(i.clienteId, depois.id);
    }
  }

  /** RF08: cria os pedidos da série até o horizonte; data que não dá certo vira "pulo" com o motivo. */
  async function manterRecorrencia(r) {
    if (!r.ativa || !dep.recorrencias) return [];
    const agora = dep.relogio.agora();
    const hoje = chaveDia(agora);
    const existentes = new Set((await dep.atendimentos.listarPorCliente(r.clienteId)).filter((a) => a.recorrenciaId === r.id).map((a) => chaveDia(a.inicio)));
    const pulados = new Set(r.pulos.map((x) => x.data));
    const novos = [];
    const pulos = [...r.pulos];
    for (const data of datasDaRecorrencia(r, agora)) {
      if (data <= hoje || existentes.has(data) || pulados.has(data)) continue;
      try {
        const local = { instrucoes: r.instrucoes };
        novos.push(await casos.solicitarReserva({ clienteId: r.clienteId, diaristaId: r.diaristaId, data, horaInicio: r.horaInicio, duracao: r.duracao,
          modalidade: 'avulso', metodo: r.metodo, observacoes: r.observacoes, imovel: r.imovel ?? undefined, tarefas: r.tarefas, materiais: r.materiais,
          instrucoes: local.instrucoes, recorrenciaId: r.id }));
      } catch (falha) {
        pulos.push({ data, motivo: falha.message });
        await dep.notificador.enviar({ para: r.clienteId, canal: 'whatsapp', texto: `O atendimento recorrente de ${data.split('-').reverse().join('/')} não pôde ser marcado: ${falha.message}` });
      }
    }
    if (pulos.length !== r.pulos.length) await dep.recorrencias.salvar({ ...r, pulos });
    return novos;
  }

  /** RF12: restrição em vigor (suspensão ou descredenciamento) de quem tem medida aplicada. */
  async function restricaoDe(tipo, id) {
    return dep.medidas ? restricaoVigente(await dep.medidas.daPessoa(tipo, id), dep.relogio.agora()) : null;
  }
  /** RF13: a profissional bloqueou este cliente? */
  async function bloqueou(diaristaId, clienteId) {
    return Boolean(dep.bloqueios && clienteId && (await dep.bloqueios.existe(diaristaId, clienteId)));
  }
  /** Profissional pode receber pedido deste cliente? (sem revelar bloqueio nem medida) */
  async function atendivel(diaristaId, clienteId) {
    return !(await restricaoDe('diarista', diaristaId)) && !(await bloqueou(diaristaId, clienteId));
  }

  /** RF09: dias abertos de verdade (semana padrão, dias avulsos, folgas e pausa). */
  const agendaDe = (d) => agendaEfetiva(d, dep.relogio.agora());

  /** Região do endereço: a do cadastro do cliente, se houver, senão a informada (busca). */
  async function regiaoDe({ clienteId, regiao } = {}) {
    const c = clienteId ? await dep.clientes.obter(clienteId) : null;
    return c?.regiao ?? regiao;
  }

  async function doCliente(atendimentoId, clienteId) {
    const a = await dep.atendimentos.obter(atendimentoId);
    if (!a || a.clienteId !== clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
    return a;
  }

  /** Preço para um endereço na região informada (o transporte pode variar por região). */
  function precoDe(diarista, duracao, modalidade, cupom = 0, regiao = undefined) {
    return calcularAtendimento({
      servico: diarista.precos[duracao], transporte: transporteParaRegiao(diarista.precos, regiao),
      modalidade, descontoPacote: diarista.precos.descontoPacote, cupom,
    }, parametros);
  }

  async function diasOcupados(diaristaId) {
    const lista = await dep.atendimentos.listarPorDiarista(diaristaId);
    return new Set(lista.filter((a) => [STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status)).map((a) => chaveDia(a.inicio)));
  }

  /** Dias com agenda aberta, a partir de amanhã, sem pedido ou atendimento marcado. */
  async function horariosLivres(d, limite) {
    const ocupados = await diasOcupados(d.id);
    const hoje = deChave(chaveDia(dep.relogio.agora()));
    return Object.entries(agendaDe(d))
      .filter(([k]) => deChave(k) > hoje && !ocupados.has(k))
      .sort(([a], [b]) => a.localeCompare(b)).slice(0, limite)
      .map(([data, j]) => ({ data, ...j }));
  }

  /** Pacotes do cliente com saldo e situação calculados pelos atendimentos. */
  async function pacotesDoCliente(clienteId) {
    const [pacotes, atendimentos] = await Promise.all([dep.pacotes.listarPorCliente(clienteId), dep.atendimentos.listarPorCliente(clienteId)]);
    const agora = dep.relogio.agora();
    return pacotes.map((p) => situacaoDoPacote(p, atendimentos, agora));
  }

  async function pacoteDisponivel(clienteId, diaristaId, duracao) {
    if (!clienteId) return null;
    return (await pacotesDoCliente(clienteId))
      .filter((p) => p.disponivel && p.diaristaId === diaristaId && (!duracao || p.duracao === duracao))
      .sort((a, b) => new Date(a.validade) - new Date(b.validade))[0] ?? null;
  }

  async function concluidosCom(diaristaId) {
    const lista = await dep.atendimentos.listarPorDiarista(diaristaId);
    return lista.filter((a) => a.status === STATUS.CONCLUIDO).length;
  }

  /** @param {string} [regiao] região do preço (endereço) @param {string} [regiaoBuscada] para marcar a preferencial */
  function resumo(diarista, concluidos, duracao, regiao, regiaoBuscada = regiao) {
    return {
      id: diarista.id, nome: diarista.nome, iniciais: diarista.iniciais,
      nota: media(diarista.avaliacoes), atendimentos: concluidos,
      anosExperiencia: diarista.anosExperiencia, tarefas: diarista.tarefas, regioes: diarista.regioes,
      regioesPreferenciais: diarista.regioesPreferenciais ?? [], preferencial: Boolean(regiaoBuscada && (diarista.regioesPreferenciais ?? []).includes(regiaoBuscada)),
      verificada: Boolean(diarista.verificacao), duracao, horas: HORAS[duracao],
      totalAvulso: precoDe(diarista, duracao, 'avulso', 0, regiao).totalCliente, levaMateriais: Boolean(diarista.levaMateriais),
    };
  }

  const casos = {
    ...(dep.candidaturas ? criarCasosDeCadastro(dep) : {}),
    ...(dep.ocorrencias ? criarCasosDeOperacao(dep) : {}),
    ...(dep.perfis ? criarCasosDeAcesso(dep) : {}),
    ...(dep.avaliacoes ? criarCasosDeAvaliacao(dep) : {}),
    ...(dep.configuracao ? criarCasosDeParametros(dep) : {}),
    ...criarCasosDeCupons(dep),
    ...(dep.medidas ? criarCasosDeRegulamento(dep) : {}),
    ...(dep.auditoria ? criarCasosDeAuditoria(dep) : {}),
    ...(dep.solicitacoes && dep.perfis ? criarCasosDeTitular(dep) : {}),
    ...criarCasosDeFinanceiro(dep),
    ...(dep.mensagens ? criarCasosDeMensagens(dep) : {}),
    ...(dep.respostasDeAjuda && dep.duvidas ? criarCasosDeAjuda(dep) : {}),
    ...(dep.indicacoesProfissionais && dep.codigosDeIndicacao ? criarCasosDeIndicacaoProfissional(dep) : {}),
    /** @param {{regiao?:string, data?:string, duracao?:'diaria'|'meiaDiaria'|'todas', tarefas?:string[], precoMax?:number, notaMin?:number, levaMateriais?:boolean, ordem?:string}} f */
    async buscarProfissionais(f = {}) {
      const lista = await dep.diaristas.listar({ regiao: f.regiao });
      const regiaoDoPreco = await regiaoDe({ clienteId: f.clienteId, regiao: f.regiao }); // transporte até o endereço do cliente
      const duracoes = f.duracao && f.duracao !== 'todas' ? [f.duracao] : ['diaria', 'meiaDiaria'];
      const saida = [];
      for (const d of lista) {
        let duracao = duracoes[0];
        if (pausadoEm(d, chaveDia(dep.relogio.agora()))) continue; // perfil pausado não aparece na busca
        if (!(await atendivel(d.id, f.clienteId))) continue; // suspensa, descredenciada ou que bloqueou o cliente
        if (f.data) {
          const janela = agendaDe(d)[f.data];
          if (!janela || (await diasOcupados(d.id)).has(f.data)) continue;
          duracao = duracoes.find((du) => janela.fim - janela.inicio >= HORAS[du] + (du === 'diaria' ? 1 : 0));
          if (!duracao) continue;
        }
        saida.push(resumo(d, await concluidosCom(d.id), duracao, regiaoDoPreco, f.regiao));
      }
      return filtrarBusca(saida, f);
    },

    /** @param {{clienteId?:string, regiao?:string}} [onde] região do endereço do cliente (preço do transporte) */
    async obterPerfil(diaristaId, duracao = 'diaria', onde = {}) {
      const d = await dep.diaristas.obter(diaristaId);
      if (!d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
      const regiao = await regiaoDe(onde);
      return {
        ...resumo(d, await concluidosCom(d.id), duracao, regiao), regiaoDoPreco: regiao ?? null,
        naoFaz: d.naoFaz, verificacao: d.verificacao, avaliacoes: d.avaliacoes, levaMateriais: Boolean(d.levaMateriais),
        avulso: precoDe(d, duracao, 'avulso', 0, regiao),
        pacote: { ...precoDe(d, duracao, 'pacote', 0, regiao), quantidade: parametros.pacote.quantidade,
          validadeMeses: parametros.pacote.validadeMeses, desconto: d.precos.descontoPacote },
        proximosHorarios: await horariosLivres(d, 6),
      };
    },

    async simularReserva({ diaristaId, clienteId, duracao = 'diaria', codigoCupom }) {
      const d = await dep.diaristas.obter(diaristaId);
      if (!d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
      const pacote = await pacoteDisponivel(clienteId, diaristaId, duracao);
      if (pacote) {
        // atendimento pelo pacote: preço e política de cancelamento travados na compra, já pago; cupom não se aplica
        return { modalidade: 'pacote', pacoteAtivo: pacote, valores: { ...pacote.unitario },
          politicaCancelamento: { ...(pacote.politicaCancelamento ?? parametros.cancelamento) } };
      }
      const politicaCancelamento = { ...parametros.cancelamento };
      // RF06: validade, limite por cliente, primeiro atendimento e orçamento do mês
      let desconto = 0;
      const cupomCodigo = codigoCupom ? normalizarCodigo(codigoCupom) : null;
      if (cupomCodigo) {
        const [cupom, doCliente, todos] = await Promise.all([dep.cupons.obter(cupomCodigo),
          clienteId ? dep.atendimentos.listarPorCliente(clienteId) : [], dep.atendimentos.listarTodos()]);
        desconto = validarUsoDoCupom(cupom, { clienteId, agora: dep.relogio.agora(), doCliente, todos });
      }
      const regiao = await regiaoDe({ clienteId });
      return { modalidade: 'avulso', pacoteAtivo: null, valores: precoDe(d, duracao, 'avulso', desconto, regiao), politicaCancelamento,
        cupomCodigo: desconto ? cupomCodigo : null };
    },

    async solicitarReserva(p) {
      const d = await dep.diaristas.obter(p.diaristaId);
      const c = await dep.clientes.obter(p.clienteId);
      if (!d || !c) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Cadastro não encontrado.');
      const restrito = await restricaoDe('cliente', c.id);
      if (restrito) throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Sua conta está com uma medida em vigor e não pode fazer pedidos agora. Veja os detalhes no app.');
      if (!(await atendivel(d.id, c.id))) throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
      const horaFim = p.horaInicio + HORAS[p.duracao] + (p.duracao === 'diaria' ? 1 : 0); // 1h de intervalo na diária
      verificarJanela(p.horaInicio, horaFim, parametros);
      const janela = agendaDe(d)[p.data];
      if (!janela || p.horaInicio < janela.inicio || horaFim > janela.fim) {
        throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
      }
      const daDupla = (await dep.atendimentos.listarPorCliente(c.id))
        .filter((a) => a.diaristaId === d.id && STATUS_ATIVOS.includes(a.status));
      const inicio = deChave(p.data, p.horaInicio);
      verificarLimiteSemanal(inicio, daDupla.map((a) => a.inicio), parametros);
      const ocupado = (await dep.atendimentos.listarPorDiarista(d.id))
        .some((a) => chaveDia(a.inicio) === p.data && [STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status));
      if (ocupado) throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional já tem um pedido nesse dia.');

      // RF02: como é o imóvel (lembrado do último pedido) e o que precisa ser feito; RF01: onde, à parte
      const imovel = novoImovel(p.imovel ?? c.imovel ?? {});
      const escopo = novoEscopo({ tarefas: p.tarefas ?? d.tarefas, materiais: p.materiais }, d);
      const local = novoLocal({ endereco: c.endereco, instrucoes: p.instrucoes });
      const sim = await casos.simularReserva({ diaristaId: d.id, clienteId: c.id, duracao: p.duracao, codigoCupom: p.codigoCupom });
      if (p.modalidade === 'pacote' && sim.modalidade !== 'pacote') {
        throw new RegraDeNegocioViolada('SEM_PACOTE', 'Você não tem pacote com saldo com esta profissional para esta duração. Compre o pacote antes de agendar por ele.');
      }
      const atendimento = novoAtendimento({
        id: dep.ids.novo(), clienteId: c.id, diaristaId: d.id, inicio, horaInicio: p.horaInicio, horaFim,
        duracao: p.duracao, modalidade: sim.modalidade, valores: sim.valores, metodo: sim.pacoteAtivo?.metodo ?? p.metodo,
        observacoes: (p.observacoes ?? '').slice(0, 500), codigoConfirmacao: dep.ids.codigo(),
        pacoteId: sim.pacoteAtivo?.id ?? null, autorizacao: sim.pacoteAtivo?.autorizacao ?? undefined,
        politicaCancelamento: sim.politicaCancelamento, taxaCancelamento: 0,
        imovel, tarefas: escopo.tarefas, materiais: escopo.materiais, repasse: null,
        cupomCodigo: sim.cupomCodigo ?? null, criadoEm: dep.relogio.agora(), recorrenciaId: p.recorrenciaId ?? null,
      });
      await dep.atendimentos.salvar(atendimento);
      await dep.locais.salvar(atendimento.id, local);
      if (p.imovel) await dep.clientes.salvar({ ...c, imovel });
      await dep.notificador.enviar({ para: d.id, canal: 'whatsapp', texto: `Novo pedido de ${c.nome} para ${p.data}.` });
      return atendimento;
    },

    /** A cobrança só acontece depois do aceite da diarista. */
    async responderPedido({ atendimentoId, diaristaId, aceitar }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a || a.diaristaId !== diaristaId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pedido não encontrado.');
      if (aceitar && (await restricaoDe('diarista', diaristaId))) {
        throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Seu cadastro está com uma medida em vigor e não pode aceitar pedidos agora.');
      }
      if (!aceitar) {
        const recusado = mudarStatus(a, STATUS.RECUSADO);
        // remarcação recusada: a cobrança já autorizada volta inteira (no pacote, o atendimento volta ao saldo)
        if (a.autorizacao && !a.pacoteId) await dep.pagamento.estornar({ autorizacao: a.autorizacao, valor: a.valores.totalCliente, motivo: `recusa:${a.id}` });
        await dep.atendimentos.salvar(recusado);
        await dep.notificador.enviar({ para: a.clienteId, canal: 'whatsapp', texto: 'A profissional não pode atender nessa data.' });
        return recusado;
      }
      // pacote (já pago) ou remarcação (já autorizada): não cobra de novo
      const autorizacao = a.autorizacao
        ?? (await dep.pagamento.autorizar({ atendimentoId: a.id, valor: a.valores.totalCliente, metodo: a.metodo })).autorizacao;
      const aceito = { ...mudarStatus(a, STATUS.ACEITO), autorizacao };
      await dep.atendimentos.salvar(aceito);
      await dep.notificador.enviar({ para: a.clienteId, canal: 'whatsapp', texto: 'Pedido aceito.' });
      return aceito;
    },

    async confirmarChegada({ atendimentoId, codigo }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      const atualizado = confirmarChegada(a, codigo);
      await dep.atendimentos.salvar(atualizado);
      return atualizado;
    },

    /** A profissional marca a conclusão; o cliente tem o prazo para confirmar ou contestar (RF03). */
    async concluirAtendimento({ atendimentoId }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
      const concluido = concluirPelaDiarista(a, dep.relogio.agora(), horasParaContestar);
      await dep.atendimentos.salvar(concluido);
      await dep.notificador.enviar({ para: a.clienteId, canal: 'whatsapp',
        texto: `A profissional marcou o atendimento como concluído. Confirme ou conte o que aconteceu em até ${horasParaContestar} horas.` });
      return concluido;
    },

    /** Atendimentos concluídos esperando o cliente confirmar ou contestar. */
    async conclusoesParaConfirmar({ clienteId }) {
      const lista = await comRepassesEmDia(dep, await dep.atendimentos.listarPorCliente(clienteId));
      const agora = dep.relogio.agora();
      const saida = [];
      for (const a of lista.filter((x) => prazoDeContestacaoAberto(x, agora)).sort((x, y) => x.inicio - y.inicio)) {
        saida.push({ id: a.id, inicio: a.inicio, horaInicio: a.horaInicio, horaFim: a.horaFim, concluidoEm: a.concluidoEm,
          liberarEm: a.repasse.liberarEm, com: (await dep.diaristas.obter(a.diaristaId))?.nome ?? '?', tarefas: a.tarefas ?? [] });
      }
      return saida;
    },

    async confirmarConclusao({ atendimentoId, clienteId }) {
      const a = await doCliente(atendimentoId, clienteId);
      const confirmado = confirmarConclusao(a, dep.relogio.agora());
      await pagarRepasse(dep, a);
      await dep.atendimentos.salvar(confirmado);
      return confirmado;
    },

    /** Contestação: vira ocorrência e segura o repasse até a operação decidir. */
    async contestarConclusao({ atendimentoId, clienteId, tipo = 'qualidade', descricao }) {
      if (!dep.ocorrencias) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Contestação indisponível.');
      const a = await doCliente(atendimentoId, clienteId);
      const agora = dep.relogio.agora();
      const contestado = contestarConclusao(a, agora);
      if (tipo === 'falta_diarista') throw new RegraDeNegocioViolada('TIPO', 'A chegada da profissional foi confirmada com o seu código. Escolha outro motivo.');
      const o = novaOcorrencia({ id: dep.ids.novo(), atendimentoId: a.id, tipo, gravidade: 'moderada', abertoPor: 'cliente', descricao, abertaEm: agora, contestacao: true });
      await dep.ocorrencias.salvar(o);
      await dep.atendimentos.salvar(contestado);
      await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Conclusão contestada no atendimento ${a.id}: repasse em análise.` });
      await dep.notificador.enviar({ para: a.diaristaId, canal: 'whatsapp', texto: 'O cliente relatou um problema no atendimento. O repasse fica em análise até a operação ouvir vocês.' });
      return { atendimento: contestado, ocorrencia: o };
    },

    /** Libera os repasses com prazo vencido (também roda sozinha quando as telas consultam). */
    async liberarRepassesVencidos() {
      const antes = await dep.atendimentos.listarTodos();
      const depois = await comRepassesEmDia(dep, antes);
      return depois.filter((a, i) => a !== antes[i]).map((a) => a.id);
    },

    /** O que acontece se o cliente cancelar agora (sem cancelar). */
    async simularCancelamento({ atendimentoId, clienteId }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a || a.clienteId !== clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Reserva não encontrada.');
      if (![STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status)) throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'Esta reserva não pode mais ser cancelada.');
      const calc = a.status === STATUS.SOLICITADO
        ? { gratuito: true, reembolsoCliente: a.valores.totalCliente, devidoDiarista: 0 }
        : calcularCancelamentoPeloCliente({ inicio: a.inicio, totalCliente: a.valores.totalCliente, recebeDiarista: a.valores.recebeDiarista,
          politicaCancelamento: a.politicaCancelamento }, dep.relogio.agora(), parametros);
      // pelo pacote, o cancelamento sem custo devolve o atendimento ao saldo, não dinheiro
      return a.pacoteId && calc.gratuito ? { ...calc, reembolsoCliente: 0, voltaAoPacote: true } : { ...calc, voltaAoPacote: false };
    },

    async remarcarAtendimento({ atendimentoId, clienteId, data, horaInicio }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a || a.clienteId !== clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Reserva não encontrada.');
      const d = await dep.diaristas.obter(a.diaristaId);
      const horaFim = horaInicio + HORAS[a.duracao] + (a.duracao === 'diaria' ? 1 : 0);
      verificarJanela(horaInicio, horaFim, parametros);
      const janela = agendaDe(d)[data];
      if (!janela || horaInicio < janela.inicio || horaFim > janela.fim) {
        throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional não tem esse horário livre.');
      }
      if ((await diasOcupados(d.id)).has(data) && chaveDia(a.inicio) !== data) {
        throw new RegraDeNegocioViolada('INDISPONIVEL', 'A profissional já tem um pedido nesse dia.');
      }
      const novoInicio = deChave(data, horaInicio);
      const daDupla = (await dep.atendimentos.listarPorCliente(clienteId))
        .filter((x) => x.id !== a.id && x.diaristaId === d.id && STATUS_ATIVOS.includes(x.status));
      verificarLimiteSemanal(novoInicio, daDupla.map((x) => x.inicio), parametros);
      const remarcado = remarcarAtendimento(a, { inicio: novoInicio, horaInicio, horaFim, agora: dep.relogio.agora() });
      await dep.atendimentos.salvar(remarcado);
      await dep.notificador.enviar({ para: d.id, canal: 'whatsapp', texto: `Pedido remarcado para ${data}. Confirme se pode atender.` });
      return remarcado;
    },

    /** Atendimentos recentes e próximos de quem pede ajuda (cliente ou diarista). */
    async meusAtendimentos({ clienteId, diaristaId }) {
      const lista = clienteId ? await dep.atendimentos.listarPorCliente(clienteId) : await dep.atendimentos.listarPorDiarista(diaristaId);
      const limite = deChave(chaveDia(dep.relogio.agora())).getTime() - 30 * 864e5;
      const saida = [];
      for (const a of lista.filter((x) => x.inicio.getTime() >= limite && x.status !== STATUS.RECUSADO).sort((x, y) => y.inicio - x.inicio)) {
        const outro = clienteId ? await dep.diaristas.obter(a.diaristaId) : await dep.clientes.obter(a.clienteId);
        saida.push({ id: a.id, inicio: a.inicio, horaInicio: a.horaInicio, horaFim: a.horaFim, status: a.status, com: outro?.nome ?? '?' });
      }
      return saida;
    },

    async cancelarPeloCliente({ atendimentoId, clienteId }) {
      const calc = await casos.simularCancelamento({ atendimentoId, clienteId });
      const a = await dep.atendimentos.obter(atendimentoId);
      const cancelado = { ...canceladoPeloCliente(a, dep.relogio.agora(), !calc.gratuito), taxaCancelamento: calc.devidoDiarista };
      await acertarCancelamento(a, calc.reembolsoCliente, calc.devidoDiarista, 'cancelamento');
      await dep.atendimentos.salvar(cancelado);
      await dep.notificador.enviar({ para: a.diaristaId, canal: 'whatsapp', texto: 'Um atendimento foi cancelado pelo cliente.' });
      return { ...cancelado, ...calc };
    },

    /** A profissional desiste de um atendimento aceito: o cliente recebe tudo de volta (RF04). */
    async cancelarPelaDiarista({ atendimentoId, diaristaId, motivo }) {
      const a = await daDiarista(atendimentoId, diaristaId);
      const cancelado = cancelarPelaDiarista(a, dep.relogio.agora(), motivo, parametros);
      await acertarCancelamento(a, a.pacoteId ? 0 : a.valores.totalCliente, 0, 'cancelamento-profissional');
      await dep.atendimentos.salvar(cancelado);
      const nome = (await dep.diaristas.obter(a.diaristaId))?.nome ?? 'A profissional';
      await dep.notificador.enviar({ para: a.clienteId, canal: 'whatsapp',
        texto: `${nome} cancelou o atendimento de ${chaveDia(a.inicio).split('-').reverse().join('/')}. ${a.pacoteId ? 'O atendimento volta para o saldo do seu pacote.' : 'Você recebe tudo de volta.'} No app, veja quem está livre no mesmo dia.` });
      if (cancelado.cancelamento.tardio) {
        await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Cancelamento da profissional com menos de ${parametros.cancelamento.horasGratuitas}h: atendimento ${a.id}.` });
      }
      return cancelado;
    },

    /** O cliente registra que a profissional não veio: reembolso integral e falta registrada (RF04). */
    async registrarFaltaDaDiarista({ atendimentoId, clienteId }) {
      const a = await doCliente(atendimentoId, clienteId);
      const agora = dep.relogio.agora();
      const cancelado = registrarFalta(a, agora);
      const reembolso = a.pacoteId ? 0 : a.valores.totalCliente;
      await acertarCancelamento(a, reembolso, 0, 'falta-profissional');
      await dep.atendimentos.salvar(cancelado);
      if (dep.ocorrencias) {
        const o = novaOcorrencia({ id: dep.ids.novo(), atendimentoId: a.id, tipo: 'falta_diarista', gravidade: 'moderada', abertoPor: 'cliente',
          descricao: 'A profissional não compareceu (registrado pelo cliente no app).', abertaEm: agora });
        await dep.ocorrencias.salvar(resolverOcorrencia(o, { agora, totalPago: a.valores.totalCliente, reembolso,
          resolucao: a.pacoteId ? 'Automático: o atendimento voltou ao saldo do pacote.' : 'Automático: reembolso integral ao cliente.' }));
      }
      await dep.notificador.enviar({ para: a.diaristaId, canal: 'whatsapp', texto: 'O cliente registrou que você não compareceu ao atendimento de hoje. Se não foi isso, fale com a operação.' });
      await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Falta da profissional registrada no atendimento ${a.id}.` });
      return cancelado;
    },

    /** A profissional registra que ninguém abriu: ela recebe a parte da política; o resto volta ao cliente (RF04). */
    async registrarAusenciaDoCliente({ atendimentoId, diaristaId }) {
      const a = await daDiarista(atendimentoId, diaristaId);
      const cancelado = registrarAusencia(a, dep.relogio.agora(), parametros);
      await acertarCancelamento(a, a.valores.totalCliente - cancelado.taxaCancelamento, cancelado.taxaCancelamento, 'ausencia-cliente');
      await dep.atendimentos.salvar(cancelado);
      await dep.notificador.enviar({ para: a.clienteId, canal: 'whatsapp',
        texto: 'A profissional chegou e registrou que não havia ninguém no local. Ela recebe parte do valor; o resto volta para você. Se não foi isso, peça ajuda no app.' });
      await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Ausência do cliente registrada no atendimento ${a.id}.` });
      return cancelado;
    },

    /** Atendimentos cancelados pela profissional (ou com falta) com sugestões de substituta (RF05). */
    async substituicoesPendentes({ clienteId }) {
      const agora = dep.relogio.agora();
      const saida = [];
      for (const a of (await dep.atendimentos.listarPorCliente(clienteId)).filter((x) => substituicaoAberta(x, agora))) {
        saida.push({ id: a.id, inicio: a.inicio, horaInicio: a.horaInicio, horaFim: a.horaFim, duracao: a.duracao,
          motivo: CANCELADO_POR[a.cancelamento.por], com: (await dep.diaristas.obter(a.diaristaId))?.nome ?? '?',
          pacote: Boolean(a.pacoteId), sugestoes: await sugestoesPara(a) });
      }
      return saida;
    },

    /** O cliente escolhe a substituta: vira um pedido novo, que ela precisa aceitar (RF05). */
    async pedirSubstituta({ atendimentoId, clienteId, diaristaId }) {
      const a = await doCliente(atendimentoId, clienteId);
      if (!substituicaoAberta(a, dep.relogio.agora())) throw new RegraDeNegocioViolada('SEM_SUBSTITUICAO', 'Não há substituição pendente para este atendimento.');
      const sugestao = (await sugestoesPara(a)).find((x) => x.id === diaristaId);
      if (!sugestao) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Esta profissional não está mais livre nesse horário.');
      const d = await dep.diaristas.obter(diaristaId);
      const escopo = escopoParaSubstituta(a, d);
      const local = await dep.locais.obter(a.id);
      const novo = await casos.solicitarReserva({
        clienteId, diaristaId, data: chaveDia(a.inicio), horaInicio: sugestao.horaInicio, duracao: a.duracao, modalidade: 'avulso',
        metodo: a.metodo, observacoes: a.observacoes, imovel: a.imovel ?? undefined, tarefas: escopo.tarefas, materiais: escopo.materiais,
        instrucoes: local?.instrucoes ?? '',
      });
      await dep.atendimentos.salvar({ ...a, substitutoId: novo.id });
      return novo;
    },

    async recusarSubstituicao({ atendimentoId, clienteId }) {
      const a = await doCliente(atendimentoId, clienteId);
      if (!substituicaoAberta(a, dep.relogio.agora())) throw new RegraDeNegocioViolada('SEM_SUBSTITUICAO', 'Não há substituição pendente para este atendimento.');
      await dep.atendimentos.salvar({ ...a, substituicaoRecusada: true });
      return { ok: true };
    },

    /** Compra explícita do pacote: paga de uma vez, preço travado, validade a partir de hoje. */
    async comprarPacote({ clienteId, diaristaId, duracao = 'diaria', metodo = 'pix' }) {
      const [c, d] = await Promise.all([dep.clientes.obter(clienteId), dep.diaristas.obter(diaristaId)]);
      if (!c || !d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Cadastro não encontrado.');
      if (await restricaoDe('cliente', clienteId)) throw new RegraDeNegocioViolada('CONTA_RESTRITA', 'Sua conta está com uma medida em vigor e não pode fazer compras agora.');
      if (!(await atendivel(diaristaId, clienteId))) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Esta profissional não está disponível para pacotes agora.');
      if (await pacoteDisponivel(clienteId, diaristaId, duracao)) {
        throw new RegraDeNegocioViolada('PACOTE_ATIVO', 'Você já tem um pacote com saldo com esta profissional. Use esse antes de comprar outro.');
      }
      const pacote = novoPacote({ id: dep.ids.novo(), clienteId, diaristaId, duracao, precos: d.precos, regiao: c?.regiao, metodo, agora: dep.relogio.agora() }, parametros);
      const { autorizacao } = await dep.pagamento.autorizar({ pacoteId: pacote.id, valor: pacote.totalPago, metodo: pacote.metodo });
      const comprado = { ...pacote, autorizacao };
      await dep.pacotes.salvar(comprado);
      await dep.notificador.enviar({ para: d.id, canal: 'whatsapp', texto: `${c.nome} comprou um pacote de ${pacote.total} atendimentos com você.` });
      return situacaoDoPacote(comprado, [], dep.relogio.agora());
    },

    async meusPacotes({ clienteId }) {
      const lista = await pacotesDoCliente(clienteId);
      const saida = [];
      for (const p of lista) saida.push({ ...p, diaristaNome: (await dep.diaristas.obter(p.diaristaId))?.nome ?? '?' });
      const peso = (p) => (p.status === 'ativo' && !p.vencido ? 0 : p.status === 'ativo' ? 1 : 2);
      return saida.sort((a, b) => peso(a) - peso(b) || new Date(b.compradoEm) - new Date(a.compradoEm));
    },

    /** Encerra e devolve o saldo; em até 7 dias sem uso, é a desistência (tudo volta). */
    async encerrarPacote({ pacoteId, clienteId }) {
      const p = (await pacotesDoCliente(clienteId)).find((x) => x.id === pacoteId);
      if (!p) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pacote não encontrado.');
      const encerrado = fecharPacote(p, dep.relogio.agora());
      await dep.pagamento.estornar({ autorizacao: p.autorizacao, valor: encerrado.reembolso, motivo: `${p.desistencia ? 'desistencia' : 'saldo'}-pacote:${p.id}` });
      await dep.pacotes.salvar(encerrado);
      return { ...encerrado, desistencia: p.desistencia };
    },

    async minhasDiaristas(clienteId) {
      const lista = await dep.atendimentos.listarPorCliente(clienteId);
      const hoje = deChave(chaveDia(dep.relogio.agora()));
      const porDiarista = new Map();
      for (const a of lista) {
        if (!porDiarista.has(a.diaristaId)) porDiarista.set(a.diaristaId, []);
        porDiarista.get(a.diaristaId).push(a);
      }
      const saida = [];
      const avisos = dep.interesses ? new Set((await dep.interesses.doCliente(clienteId)).map((i) => i.diaristaId)) : new Set();
      for (const [id, ats] of porDiarista) {
        const d = await dep.diaristas.obter(id);
        const concluidos = ats.filter((a) => a.status === STATUS.CONCLUIDO).sort((x, y) => y.inicio - x.inicio);
        const seguinte = ats.filter((a) => [STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status) && a.inicio >= hoje)
          .sort((x, y) => x.inicio - y.inicio)[0] ?? null;
        const proximo = seguinte && { ...seguinte, local: await dep.locais.obter(seguinte.id), instrucoesEditaveis: instrucoesEditaveis(seguinte) };
        const pacote = await pacoteDisponivel(clienteId, id);
        const livres = await horariosLivres(d, 2);
        saida.push({ diarista: { id: d.id, nome: d.nome, iniciais: d.iniciais }, vezes: concluidos.length,
          ultima: concluidos[0]?.inicio ?? null, proximo, pacote, proximosLivres: livres, avisoDeAgenda: avisos.has(id) });
      }
      return saida.sort((x, y) => y.vezes - x.vezes);
    },

    async painelDiarista(diaristaId) {
      const d = await dep.diaristas.obter(diaristaId);
      const series = dep.recorrencias ? (await dep.recorrencias.listarAtivas()).filter((r) => r.diaristaId === diaristaId) : [];
      for (const r of series) await manterRecorrencia(r);
      const frequenciaDa = new Map(series.map((r) => [r.id, FREQUENCIAS[r.frequencia]]));
      const ats = await comRepassesEmDia(dep, await dep.atendimentos.listarPorDiarista(diaristaId));
      const agora = dep.relogio.agora();
      const clientes = new Map();
      for (const a of ats) if (!clientes.has(a.clienteId)) clientes.set(a.clienteId, await dep.clientes.obter(a.clienteId));
      // RF13: antes de aceitar, a profissional vê a média das avaliações e quantos atendimentos o cliente já teve
      const reputacao = new Map();
      for (const id of clientes.keys()) {
        const notas = dep.avaliacoes?.notasDoCliente ? await dep.avaliacoes.notasDoCliente(id) : [];
        const feitos = (await dep.atendimentos.listarPorCliente(id)).filter((a) => a.status === STATUS.CONCLUIDO).length;
        reputacao.set(id, { media: notas.length ? Math.round((notas.reduce((x, n) => x + n, 0) / notas.length) * 10) / 10 : null, avaliacoes: notas.length, atendimentos: feitos });
      }
      const comNome = (a) => ({ ...a, clienteNome: clientes.get(a.clienteId)?.nome ?? 'Cliente', clienteRegiao: clientes.get(a.clienteId)?.regiao ?? '',
        clienteReputacao: reputacao.get(a.clienteId) });
      // RF01: endereço e instruções só depois do aceite e até o fim do dia do atendimento
      const locais = new Map();
      for (const a of ats.filter((x) => localVisivelParaDiarista(x, agora))) locais.set(a.id, await dep.locais.obter(a.id));
      const comLocal = (a) => ({ ...comNome(a), local: locais.get(a.id) ?? null });
      const doMes = (data) => data && new Date(data).getMonth() === agora.getMonth() && new Date(data).getFullYear() === agora.getFullYear();
      const liberados = ats.filter((a) => a.repasse?.status === REPASSE.LIBERADO)
        .sort((x, y) => new Date(y.repasse.decididoEm) - new Date(x.repasse.decididoEm));
      const noMes = liberados.filter((a) => doMes(a.repasse.decididoEm));
      return {
        diarista: d,
        preferenciaisMaximo: (parametros.regioes ?? PARAMETROS_PADRAO.regioes).preferenciaisMaximo,
        pendentes: ats.filter((a) => a.status === STATUS.SOLICITADO).sort((x, y) => x.inicio - y.inicio)
          .map((a) => ({ ...comNome(a), serie: a.recorrenciaId ? frequenciaDa.get(a.recorrenciaId) ?? 'Recorrente' : null })),
        agenda: agendaDe(d),
        agendados: ats.filter((a) => a.status === STATUS.ACEITO).sort((x, y) => x.inicio - y.inicio).map(comLocal),
        emAndamento: ats.filter((a) => a.status === STATUS.EM_ANDAMENTO).sort((x, y) => x.inicio - y.inicio).map(comLocal),
        recebidoNoMes: noMes.reduce((s, a) => s + a.valores.recebeDiarista, 0),
        atendimentosNoMes: noMes.length,
        ultimosRecebimentos: liberados.slice(0, 5).map(comNome),
        aLiberar: ats.filter((a) => a.repasse?.status === REPASSE.AGUARDANDO).sort((x, y) => new Date(x.repasse.liberarEm) - new Date(y.repasse.liberarEm)).map(comNome),
        emAnalise: ats.filter((a) => a.repasse?.status === REPASSE.CONTESTADO).map(comNome),
        simulacao: { avulso: precoDe(d, 'diaria', 'avulso'), pacote: precoDe(d, 'diaria', 'pacote') },
        piso: parametros.piso, janela: parametros.janela, comissao: { ...parametros.comissao },
        pacote: { quantidade: parametros.pacote.quantidade, descontoMaximo: parametros.pacote.descontoMaximo },
        horasParaContestar,
      };
    },

    /** RF13: a profissional bloqueia um cliente com quem já teve pedido, sem justificar; o pedido pendente é recusado. */
    async bloquearCliente({ diaristaId, clienteId }) {
      const doCliente = (await dep.atendimentos.listarPorDiarista(diaristaId)).filter((a) => a.clienteId === clienteId);
      if (!doCliente.length) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cliente não encontrado nos seus pedidos.');
      await dep.bloqueios.salvar({ diaristaId, clienteId, criadoEm: dep.relogio.agora() });
      for (const a of doCliente.filter((x) => x.status === STATUS.SOLICITADO)) await casos.responderPedido({ atendimentoId: a.id, diaristaId, aceitar: false });
      return { bloqueado: true, mantidos: doCliente.filter((x) => x.status === STATUS.ACEITO).length };
    },

    async desbloquearCliente({ diaristaId, clienteId }) {
      await dep.bloqueios.remover(diaristaId, clienteId);
      return { bloqueado: false };
    },

    async meusBloqueios(diaristaId) {
      const lista = await dep.bloqueios.daDiarista(diaristaId);
      return Promise.all(lista.map(async (b) => ({ clienteId: b.clienteId, nome: (await dep.clientes.obter(b.clienteId))?.nome ?? '?', criadoEm: b.criadoEm })));
    },

    /** RF12: medida em vigor para mostrar no painel de quem está restrito. */
    async minhaRestricao({ pessoa }) { return restricaoDe(pessoa.tipo, pessoa.id); },

    /** Preferências da profissional (RF02: se leva os produtos de limpeza quando o cliente pede). */
    async atualizarPreferencias(diaristaId, { levaMateriais }) {
      const d = await dep.diaristas.obter(diaristaId);
      if (!d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
      await dep.diaristas.salvar({ ...d, levaMateriais: Boolean(levaMateriais) });
      return { levaMateriais: Boolean(levaMateriais) };
    },

    /** Dados do cliente para preencher os pedidos (endereço do cadastro e o imóvel do último pedido). */
    async meusDados({ clienteId }) {
      const c = await dep.clientes.obter(clienteId);
      if (!c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
      return { id: c.id, nome: c.nome, endereco: c.endereco, regiao: c.regiao, celular: c.celular ?? null, imovel: c.imovel ?? null };
    },

    /** O cliente muda as instruções de acesso até o atendimento começar (RF01). */
    async atualizarInstrucoesDeAcesso({ atendimentoId, clienteId, instrucoes }) {
      const a = await doCliente(atendimentoId, clienteId);
      if (!instrucoesEditaveis(a)) throw new RegraDeNegocioViolada('NAO_EDITAVEL', 'As instruções só podem mudar antes do atendimento começar.');
      const atual = (await dep.locais.obter(a.id)) ?? novoLocal({ endereco: (await dep.clientes.obter(clienteId)).endereco });
      const local = { ...atual, instrucoes: normalizarInstrucoes(instrucoes) };
      await dep.locais.salvar(a.id, local);
      if (a.status === STATUS.ACEITO) {
        await dep.notificador.enviar({ para: a.diaristaId, canal: 'whatsapp', texto: 'O cliente atualizou as instruções de acesso de um atendimento.' });
      }
      return local;
    },

    /** A profissional escolhe até N regiões preferenciais entre as que atende (N é parâmetro). */
    async definirRegioesPreferenciais(diaristaId, preferenciais) {
      const d = await dep.diaristas.obter(diaristaId);
      if (!d) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
      const lista = normalizarPreferenciais(preferenciais, d.regioes, (parametros.regioes ?? PARAMETROS_PADRAO.regioes).preferenciaisMaximo);
      await dep.diaristas.salvar({ ...d, regioesPreferenciais: lista });
      return lista;
    },

    async atualizarPrecos(diaristaId, entrada) {
      const d = await dep.diaristas.obter(diaristaId);
      const precos = { ...entrada, transportePorRegiao: normalizarTransportePorRegiao(entrada.transportePorRegiao, d.regioes, entrada.transporte) };
      validarPrecosDaDiarista(precos, parametros);
      await dep.diaristas.salvar({ ...d, precos });
      return { avulso: precoDe({ ...d, precos }, 'diaria', 'avulso'), pacote: precoDe({ ...d, precos }, 'diaria', 'pacote') };
    },

    async definirDisponibilidade(diaristaId, data, janela) {
      const d = await dep.diaristas.obter(diaristaId);
      const disp = { ...d.disponibilidade };
      if (janela) { verificarJanela(janela.inicio, janela.fim, parametros); disp[data] = janela; } else delete disp[data];
      const folgas = janela ? (d.folgas ?? []).filter((k) => k !== data) : d.folgas ?? [];
      await salvarAgenda(d, { ...d, disponibilidade: disp, folgas });
      return agendaDe({ ...d, disponibilidade: disp, folgas });
    },

    /** RF09: horário de cada dia da semana (dia sem horário fica fechado). */
    async definirAgendaSemanal(diaristaId, semana) {
      const d = await dep.diaristas.obter(diaristaId);
      const agendaSemanal = validarAgendaSemanal(semana, parametros);
      await salvarAgenda(d, { ...d, agendaSemanal });
      return agendaSemanal;
    },

    /** RF09: folga num dia (fecha mesmo que a semana padrão abra) ou desfaz a folga. */
    async marcarFolga(diaristaId, data, folga = true) {
      const d = await dep.diaristas.obter(diaristaId);
      if (folga && (await diasOcupados(diaristaId)).has(data)) {
        throw new RegraDeNegocioViolada('OCUPADO', 'Há pedido ou atendimento marcado nesse dia. Responda ou cancele antes de marcar folga.');
      }
      const folgas = new Set(d.folgas ?? []);
      if (folga) folgas.add(data); else folgas.delete(data);
      await salvarAgenda(d, { ...d, folgas: [...folgas].sort() });
      return { data, folga };
    },

    /** RF09: pausa o perfil (some da busca e não recebe pedidos) até a data, ou retoma com null. */
    async pausarPerfil(diaristaId, ate) {
      const d = await dep.diaristas.obter(diaristaId);
      const pausadoAte = validarPausa(ate, dep.relogio.agora());
      await salvarAgenda(d, { ...d, pausadoAte });
      const marcados = (await dep.atendimentos.listarPorDiarista(diaristaId))
        .filter((a) => [STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status) && pausadoAte && chaveDia(a.inicio) <= pausadoAte).length;
      return { pausadoAte, marcados };
    },

    /** RF08: série com a mesma profissional; o primeiro pedido valida horário, limite semanal e escopo. */
    async criarRecorrencia(p) {
      if (!FREQUENCIAS[p.frequencia]) throw new RegraDeNegocioViolada('FREQUENCIA', 'Escolha toda semana ou a cada 15 dias.');
      if (!dep.recorrencias) throw new RegraDeNegocioViolada('INDISPONIVEL', 'Recorrência indisponível.');
      const r = novaRecorrencia({ ...p, id: dep.ids.novo(), inicio: p.data, agora: dep.relogio.agora() });
      const primeiro = await casos.solicitarReserva({ ...p, modalidade: p.modalidade ?? 'avulso', recorrenciaId: r.id });
      const c = await dep.clientes.obter(p.clienteId);
      const comEscopo = { ...r, imovel: primeiro.imovel ?? c?.imovel ?? null, tarefas: primeiro.tarefas, materiais: primeiro.materiais };
      await dep.recorrencias.salvar(comEscopo);
      const gerados = await manterRecorrencia(comEscopo);
      return { recorrencia: await dep.recorrencias.obter(r.id), primeiro, gerados };
    },

    async minhasRecorrencias({ clienteId }) {
      if (!dep.recorrencias) return [];
      const saida = [];
      for (const r of (await dep.recorrencias.listarPorCliente(clienteId)).filter((x) => x.ativa)) {
        await manterRecorrencia(r);
        const atual = await dep.recorrencias.obter(r.id);
        const proximos = (await dep.atendimentos.listarPorCliente(clienteId))
          .filter((a) => a.recorrenciaId === r.id && [STATUS.SOLICITADO, STATUS.ACEITO].includes(a.status)).sort((x, y) => x.inicio - y.inicio)
          .map((a) => ({ id: a.id, inicio: a.inicio, status: a.status }));
        saida.push({ ...atual, diaristaNome: (await dep.diaristas.obter(r.diaristaId))?.nome ?? '?', proximos });
      }
      return saida;
    },

    /** Encerra a série: pedidos ainda não aceitos são cancelados sem custo; os aceitos continuam. */
    async encerrarRecorrencia({ recorrenciaId, clienteId }) {
      const r = await dep.recorrencias.obter(recorrenciaId);
      if (!r || r.clienteId !== clienteId) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Recorrência não encontrada.');
      await dep.recorrencias.salvar({ ...r, ativa: false, encerradaEm: dep.relogio.agora() });
      const pendentes = (await dep.atendimentos.listarPorCliente(clienteId)).filter((a) => a.recorrenciaId === r.id && a.status === STATUS.SOLICITADO);
      for (const a of pendentes) await casos.cancelarPeloCliente({ atendimentoId: a.id, clienteId });
      await dep.notificador.enviar({ para: r.diaristaId, canal: 'whatsapp', texto: 'Um cliente encerrou um agendamento recorrente com você. Os atendimentos já aceitos continuam marcados.' });
      return { cancelados: pendentes.length };
    },

    /** A profissional responde de uma vez todos os pedidos pendentes de uma série. */
    async responderSerie({ recorrenciaId, diaristaId, aceitar }) {
      const pendentes = (await dep.atendimentos.listarPorDiarista(diaristaId)).filter((a) => a.recorrenciaId === recorrenciaId && a.status === STATUS.SOLICITADO);
      if (!pendentes.length) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Não há pedidos pendentes desta série.');
      for (const a of pendentes) await casos.responderPedido({ atendimentoId: a.id, diaristaId, aceitar });
      return { respondidos: pendentes.length };
    },
  };
  return casos;
}
