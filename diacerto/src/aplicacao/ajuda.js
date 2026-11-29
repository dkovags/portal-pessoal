// Casos de uso das perguntas frequentes, da base de respostas e do registro de dúvidas.
import {
  RegraDeNegocioViolada, salvarResposta, aprovarResposta, aposentarResposta, perguntasPublicadas, novaDuvida, resumoDasDuvidas,
} from '../dominio/index.js';

const DIA = 864e5;

export function criarCasosDeAjuda(dep) {
  async function respostaExistente(id) {
    const r = await dep.respostasDeAjuda.obter(id);
    if (!r) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Resposta não encontrada.');
    return r;
  }

  return {
    /** Página pública: só respostas aprovadas, com busca. `publico` filtra cliente ou profissional. */
    async perguntasFrequentes({ termo = '', publico = null } = {}) {
      const lista = perguntasPublicadas(await dep.respostasDeAjuda.listar(), { termo: String(termo).slice(0, 100), publico });
      return lista.map(({ id, categoria, publico: p, pergunta, resposta, fonte, atualizadaEm }) => ({ id, categoria, publico: p, pergunta, resposta, fonte, atualizadaEm }));
    },

    /** Operação: a base inteira, com rascunhos e aposentadas, e quantas dúvidas cada resposta já atendeu. */
    async respostasDaBase() {
      const [respostas, duvidas] = await Promise.all([dep.respostasDeAjuda.listar(), dep.duvidas.listar()]);
      const usos = duvidas.reduce((m, d) => (d.respostaId ? { ...m, [d.respostaId]: (m[d.respostaId] ?? 0) + 1 } : m), {});
      const ordem = { rascunho: 0, aprovada: 1, aposentada: 2 };
      return respostas.map((r) => ({ ...r, duvidasAtendidas: usos[r.id] ?? 0 }))
        .sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.categoria.localeCompare(b.categoria) || a.ordem - b.ordem);
    },

    /** Cria ou edita uma resposta; toda edição volta para rascunho e precisa de nova aprovação. */
    async salvarRespostaDeAjuda({ id = null, por = 'operacao', ...campos }) {
      const anterior = id ? await respostaExistente(id) : null;
      const r = salvarResposta(anterior, { ...campos, id: id ?? dep.ids.novo(), autor: por, agora: dep.relogio.agora() });
      await dep.respostasDeAjuda.salvar(r);
      return r;
    },

    async aprovarRespostaDeAjuda({ id, por = 'operacao' }) {
      const r = aprovarResposta(await respostaExistente(id), { autor: por, agora: dep.relogio.agora() });
      await dep.respostasDeAjuda.salvar(r);
      return r;
    },

    async aposentarRespostaDeAjuda({ id, por = 'operacao' }) {
      const r = aposentarResposta(await respostaExistente(id), { autor: por, agora: dep.relogio.agora() });
      await dep.respostasDeAjuda.salvar(r);
      return r;
    },

    /** Registra uma dúvida recebida fora do sistema (WhatsApp, e-mail, telefone). */
    async registrarDuvida({ por = 'operacao', respostaId = null, ...campos }) {
      if (respostaId) await respostaExistente(respostaId);
      const d = novaDuvida({ ...campos, respostaId, id: dep.ids.novo(), atendente: por, agora: dep.relogio.agora() });
      await dep.duvidas.salvar(d);
      return d;
    },

    /** Dúvidas dos últimos `dias` (padrão 30), mais recentes primeiro, com o resumo do período. */
    async duvidasRegistradas({ dias = 30 } = {}) {
      const desde = dep.relogio.agora().getTime() - Math.min(Math.max(Number(dias) || 30, 1), 366) * DIA;
      const duvidas = (await dep.duvidas.listar()).filter((d) => new Date(d.recebidaEm).getTime() >= desde)
        .sort((a, b) => new Date(b.recebidaEm) - new Date(a.recebidaEm));
      return { duvidas, resumo: resumoDasDuvidas(duvidas) };
    },
  };
}
