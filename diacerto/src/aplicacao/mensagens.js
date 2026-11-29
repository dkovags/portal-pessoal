import { novaMensagem, conversaAberta, participa, RegraDeNegocioViolada } from '../dominio/index.js';

/**
 * RF18: mensagens dentro do atendimento, sem trocar telefone.
 * @param {{atendimentos:any, mensagens:import('./portas.js').RepositorioMensagens, clientes:any, diaristas:any,
 *   notificador:any, relogio:any, ids:any}} dep
 */
export function criarCasosDeMensagens(dep) {
  async function doParticipante(atendimentoId, pessoa) {
    const a = await dep.atendimentos.obter(atendimentoId);
    if (!a || !pessoa || !participa(a, pessoa)) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
    return a;
  }
  const quando = (a) => a.inicio.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

  return {
    /** Conversa de um atendimento; marca como lidas as mensagens da outra parte. */
    async mensagensDoAtendimento({ atendimentoId, pessoa }) {
      const a = await doParticipante(atendimentoId, pessoa);
      const agora = dep.relogio.agora();
      const lista = (await dep.mensagens.doAtendimento(a.id)).sort((x, y) => x.enviadaEm - y.enviadaEm);
      for (const m of lista) {
        if (m.autor.tipo !== pessoa.tipo && !m.lidaEm) { m.lidaEm = agora; await dep.mensagens.salvar(m); }
      }
      const outro = pessoa.tipo === 'cliente' ? await dep.diaristas.obter(a.diaristaId) : await dep.clientes.obter(a.clienteId);
      return {
        atendimento: { id: a.id, inicio: a.inicio, horaInicio: a.horaInicio, horaFim: a.horaFim, status: a.status },
        com: outro?.nome ?? '', aberta: conversaAberta(a, agora),
        mensagens: lista.map((m) => ({ id: m.id, minha: m.autor.tipo === pessoa.tipo, texto: m.texto, enviadaEm: m.enviadaEm,
          lida: Boolean(m.lidaEm), contatoOculto: m.contatoOculto })),
      };
    },

    async enviarMensagem({ atendimentoId, pessoa, texto }) {
      const a = await doParticipante(atendimentoId, pessoa);
      const m = novaMensagem({ id: dep.ids.novo(), atendimento: a, autor: pessoa, texto, agora: dep.relogio.agora() });
      await dep.mensagens.salvar(m);
      const para = pessoa.tipo === 'cliente' ? a.diaristaId : a.clienteId;
      // o aviso não leva o conteúdo: quem recebe lê no app
      await dep.notificador.enviar({ para, canal: 'whatsapp', texto: `Nova mensagem no DiaCerto sobre o atendimento de ${quando(a)}. Abra o app para ler.` });
      return { id: m.id, minha: true, texto: m.texto, enviadaEm: m.enviadaEm, lida: false, contatoOculto: m.contatoOculto };
    },

    /** Quantas mensagens não lidas há em cada atendimento da pessoa. */
    async mensagensNaoLidas({ pessoa }) {
      const ats = pessoa.tipo === 'cliente' ? await dep.atendimentos.listarPorCliente(pessoa.id) : await dep.atendimentos.listarPorDiarista(pessoa.id);
      const saida = {};
      for (const m of await dep.mensagens.doAtendimentos(ats.map((a) => a.id))) {
        if (m.autor.tipo !== pessoa.tipo && !m.lidaEm) saida[m.atendimentoId] = (saida[m.atendimentoId] ?? 0) + 1;
      }
      return saida;
    },

    /** A operação lê a conversa inteira numa disputa, sem marcar como lida. */
    async mensagensParaOperacao({ atendimentoId }) {
      const a = await dep.atendimentos.obter(atendimentoId);
      if (!a) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Atendimento não encontrado.');
      return (await dep.mensagens.doAtendimento(a.id)).sort((x, y) => x.enviadaEm - y.enviadaEm)
        .map((m) => ({ id: m.id, autor: m.autor.tipo, texto: m.texto, enviadaEm: m.enviadaEm, lidaEm: m.lidaEm, contatoOculto: m.contatoOculto }));
    },
  };
}
