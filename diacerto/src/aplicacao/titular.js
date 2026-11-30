import {
  novaSolicitacao, responderSolicitacao, novoCliente, normalizarCelular, situacaoDoPacote, TIPOS_SOLICITACAO, REMOVIDO,
  RegraDeNegocioViolada,
} from '../dominio/index.js';

const ABERTOS = ['solicitado', 'aceito', 'em_andamento'];

/**
 * RF16: direitos do titular. @param {any} dep (clientes, diaristas, perfis, aceites, atendimentos, locais, pacotes,
 * recorrencias, cupons, medidas, ocorrencias, avaliacoes, bloqueios, solicitacoes, notificador, relogio, ids)
 */
export function criarCasosDeTitular(dep) {
  const perfilDe = async (p) => (await dep.perfis.listar()).find((x) => (p.tipo === 'cliente' ? x.clienteId : x.diaristaId) === p.id) ?? null;
  const atendimentosDe = (p) => (p.tipo === 'cliente' ? dep.atendimentos.listarPorCliente(p.id) : dep.atendimentos.listarPorDiarista(p.id));

  async function exigirSemPendencias(p) {
    const abertos = (await atendimentosDe(p)).filter((a) => ABERTOS.includes(a.status));
    if (abertos.length) throw new RegraDeNegocioViolada('PENDENCIAS', `Há ${abertos.length} atendimento(s) em aberto. Conclua ou cancele antes de excluir os dados.`);
    if (p.tipo === 'cliente') {
      const agora = dep.relogio.agora();
      const ats = await dep.atendimentos.listarPorCliente(p.id);
      const comSaldo = (await dep.pacotes.listarPorCliente(p.id)).map((x) => situacaoDoPacote(x, ats, agora)).filter((x) => x.status === 'ativo' && x.saldo > 0);
      if (comSaldo.length) throw new RegraDeNegocioViolada('PENDENCIAS', 'Há pacote com saldo. Encerre o pacote (o saldo é devolvido) antes de excluir os dados.');
    }
  }

  /** Anonimiza: some o que identifica a pessoa; fica o que a lei manda guardar, sem nome nem contato. */
  async function anonimizar(p) {
    await exigirSemPendencias(p);
    if (p.tipo === 'cliente') {
      const c = await dep.clientes.obter(p.id);
      await dep.clientes.salvar({ ...c, nome: 'Cliente removido', endereco: REMOVIDO, celular: null, imovel: null });
      for (const a of await dep.atendimentos.listarPorCliente(p.id)) {
        if (await dep.locais.obter(a.id)) await dep.locais.salvar(a.id, { endereco: REMOVIDO, instrucoes: '' });
      }
      for (const r of (await dep.recorrencias?.listarPorCliente(p.id)) ?? []) await dep.recorrencias.salvar({ ...r, ativa: false, instrucoes: '', imovel: null });
    } else {
      const d = await dep.diaristas.obter(p.id);
      await dep.diaristas.salvar({ ...d, nome: 'Profissional removida', iniciais: '--', verificacao: null, disponibilidade: {}, agendaSemanal: {}, folgas: [], pausadoAte: '2999-12-31' });
    }
    if (dep.mensagens) {
      const ats = await atendimentosDe(p);
      for (const m of await dep.mensagens.doAtendimentos(ats.map((a) => a.id))) {
        if (m.autor.tipo === p.tipo && m.autor.id === p.id) await dep.mensagens.salvar({ ...m, texto: REMOVIDO });
      }
    }
    const perfil = await perfilDe(p);
    if (perfil) await dep.perfis.remover(perfil.email);
  }

  return {
    /** Tudo o que o DiaCerto guarda sobre a pessoa, para ver e baixar. */
    async meusDadosCompletos({ pessoa }) {
      const perfil = await perfilDe(pessoa);
      const ats = await atendimentosDe(pessoa);
      const base = { geradoEm: dep.relogio.agora(), titular: { tipo: pessoa.tipo, id: pessoa.id, email: perfil?.email ?? null },
        aceites: perfil ? await dep.aceites.listar(perfil.email) : [],
        medidas: dep.medidas ? await dep.medidas.daPessoa(pessoa.tipo, pessoa.id) : [],
        solicitacoes: await dep.solicitacoes.daPessoa(pessoa.tipo, pessoa.id),
        // RF18: só as mensagens que a pessoa escreveu (as da outra parte são dados de terceiro)
        mensagensQueEnviei: dep.mensagens ? (await dep.mensagens.doAtendimentos(ats.map((a) => a.id)))
          .filter((m) => m.autor.tipo === pessoa.tipo && m.autor.id === pessoa.id).map(({ id, atendimentoId, texto, enviadaEm }) => ({ id, atendimentoId, texto, enviadaEm })) : [] };
      if (pessoa.tipo === 'cliente') {
        const ids = new Set(ats.map((a) => a.id));
        const atendimentos = [];
        for (const a of ats) {
          const av = dep.avaliacoes ? await dep.avaliacoes.doAtendimento(a.id) : {};
          atendimentos.push({ ...a, local: await dep.locais.obter(a.id), avaliacaoQueFiz: av.doCliente ?? null, avaliacaoQueRecebi: av.daDiarista ?? null });
        }
        return { ...base, cadastro: await dep.clientes.obter(pessoa.id), atendimentos,
          pacotes: await dep.pacotes.listarPorCliente(pessoa.id), recorrencias: (await dep.recorrencias?.listarPorCliente(pessoa.id)) ?? [],
          cupons: (await dep.cupons.listar()).filter((c) => c.clienteId === pessoa.id || c.indicadorId === pessoa.id),
          ocorrencias: (await dep.ocorrencias.listar()).filter((o) => ids.has(o.atendimentoId) && o.abertoPor === 'cliente') };
      }
      const { avaliacoes, ...cadastro } = await dep.diaristas.obter(pessoa.id);
      return { ...base, cadastro, avaliacoesRecebidas: avaliacoes,
        // dados de clientes são de terceiros: ficam de fora, menos o que é dela (datas, valores, tarefas)
        atendimentos: ats.map(({ clienteId, codigoConfirmacao, autorizacao, ...a }) => a),
        bloqueios: dep.bloqueios ? (await dep.bloqueios.daDiarista(pessoa.id)).length : 0,
        // indicações feitas por ela: só a situação e o bônus (os dados da indicada são dela)
        codigoDeIndicacao: dep.codigosDeIndicacao ? (await dep.codigosDeIndicacao.porDiarista(pessoa.id))?.codigo ?? null : null,
        indicacoesFeitas: dep.indicacoesProfissionais ? (await dep.indicacoesProfissionais.listar()).filter((i) => i.indicadoraId === pessoa.id)
          .map(({ situacao, criadaEm, bonus, bonusPagoEm }) => ({ situacao, criadaEm, bonus, bonusPagoEm })) : [] };
    },

    /** O cliente corrige o próprio cadastro; o novo endereço vale para os atendimentos que ainda não começaram. */
    async atualizarMeusDados({ clienteId, nome, celular, endereco, regiao }) {
      const c = await dep.clientes.obter(clienteId);
      if (!c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
      const novo = novoCliente({ id: c.id, nome, endereco, regiao, celular: celular ? normalizarCelular(celular) : null });
      await dep.clientes.salvar({ ...c, ...novo });
      if (novo.endereco !== c.endereco) {
        for (const a of (await dep.atendimentos.listarPorCliente(clienteId)).filter((x) => ['solicitado', 'aceito'].includes(x.status))) {
          const l = await dep.locais.obter(a.id);
          await dep.locais.salvar(a.id, { endereco: novo.endereco, instrucoes: l?.instrucoes ?? '' });
        }
      }
      return { ...c, ...novo };
    },

    async solicitarDireito({ pessoa, tipo, detalhes }) {
      const s = novaSolicitacao({ id: dep.ids.novo(), pessoa, tipo, detalhes, agora: dep.relogio.agora() });
      await dep.solicitacoes.salvar(s);
      await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Pedido LGPD (${TIPOS_SOLICITACAO[tipo]}) com prazo até ${new Date(s.prazo).toLocaleDateString('pt-BR')}.` });
      return s;
    },

    async minhasSolicitacoes({ pessoa }) {
      return (await dep.solicitacoes.daPessoa(pessoa.tipo, pessoa.id)).sort((a, b) => new Date(b.criadaEm) - new Date(a.criadaEm));
    },

    async listarSolicitacoesTitular({ status = 'todas' } = {}) {
      const lista = (await dep.solicitacoes.listar()).filter((s) => status === 'todas' || s.status === status)
        .sort((a, b) => new Date(a.prazo) - new Date(b.prazo));
      const saida = [];
      for (const s of lista) {
        const nome = s.pessoa.tipo === 'cliente' ? (await dep.clientes.obter(s.pessoa.id))?.nome : (await dep.diaristas.obter(s.pessoa.id))?.nome;
        saida.push({ ...s, pessoaNome: nome ?? '?', tipoNome: TIPOS_SOLICITACAO[s.tipo] });
      }
      return saida;
    },

    /** A operação responde; num pedido de exclusão atendido, pode anonimizar na hora. */
    async responderSolicitacaoTitular({ solicitacaoId, status, resposta, anonimizar: fazer = false, autor }) {
      const s = await dep.solicitacoes.obter(solicitacaoId);
      if (!s) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Pedido não encontrado.');
      const respondida = responderSolicitacao(s, { status, resposta, autor: String(autor ?? 'operacao'), agora: dep.relogio.agora() });
      if (fazer && s.tipo === 'exclusao' && status === 'atendida') await anonimizar(s.pessoa);
      await dep.solicitacoes.salvar(respondida);
      await dep.notificador.enviar({ para: s.pessoa.id, canal: 'whatsapp', texto: `Seu pedido sobre dados pessoais foi respondido: ${respondida.resposta}` });
      return respondida;
    },
  };
}
