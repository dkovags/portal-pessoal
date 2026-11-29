import {
  novoCupom, validarUsoDoCupom, relatorioDoCupom, normalizarCodigo, RECOMPENSA_INDICACAO, RegraDeNegocioViolada,
} from '../dominio/index.js';

/**
 * RF06 (cupons controlados pela operação) e RF10 (indicação e aviso de agenda aberta).
 * @param {{cupons:import('./portas.js').RepositorioCupons, atendimentos:import('./portas.js').RepositorioAtendimentos,
 *   clientes:import('./portas.js').RepositorioClientes, diaristas:import('./portas.js').RepositorioDiaristas,
 *   interesses:import('./portas.js').RepositorioInteresses, relogio:import('./portas.js').Relogio,
 *   ids:import('./portas.js').GeradorDeIds}} dep
 */
export function criarCasosDeCupons(dep) {
  const visaoPublica = (c) => ({ codigo: c.codigo, descricao: c.descricao, valor: c.valor, validoAte: c.validoAte,
    limitePorCliente: c.limitePorCliente, apenasNovosClientes: c.apenasNovosClientes });

  return {
    /** Operação: todos os cupons com o relatório de retorno. */
    async listarCupons() {
      const [cupons, todos] = await Promise.all([dep.cupons.listar(), dep.atendimentos.listarTodos()]);
      const agora = dep.relogio.agora();
      return cupons.map((c) => ({ ...c, relatorio: relatorioDoCupom(c, todos, agora) }))
        .sort((a, b) => (a.tipo === 'campanha' ? 0 : 1) - (b.tipo === 'campanha' ? 0 : 1) || new Date(b.validoAte) - new Date(a.validoAte));
    },

    /** Operação cria ou altera uma campanha (o código não muda; indicação e crédito são criados pelo sistema). */
    async salvarCupom(dados) {
      const existente = await dep.cupons.obter(normalizarCodigo(dados.codigo));
      if (existente && existente.tipo !== 'campanha') throw new RegraDeNegocioViolada('CUPOM', 'Cupons de indicação e crédito não são editados aqui.');
      if (!existente && dados.novo === false) throw new RegraDeNegocioViolada('CUPOM', 'Cupom não encontrado.');
      if (existente && dados.novo) throw new RegraDeNegocioViolada('CUPOM', 'Já existe um cupom com esse código.');
      const cupom = novoCupom({ ...existente, ...dados, tipo: 'campanha', clienteId: null, indicadorId: null });
      await dep.cupons.salvar(cupom);
      return cupom;
    },

    /** Campanhas abertas a todos, para a tela inicial (público). */
    async cuponsVigentes() {
      const agora = dep.relogio.agora();
      return (await dep.cupons.listar())
        .filter((c) => c.tipo === 'campanha' && c.ativo && new Date(c.validoDe) <= agora && new Date(c.validoAte) >= agora)
        .map(visaoPublica);
    },

    /** Cupons que o cliente pode usar agora (créditos de indicação e campanhas) e o código dele para indicar. */
    async meusCupons({ clienteId }) {
      const agora = dep.relogio.agora();
      const [cupons, doCliente, todos] = await Promise.all([dep.cupons.listar(), dep.atendimentos.listarPorCliente(clienteId), dep.atendimentos.listarTodos()]);
      const usaveis = [];
      for (const c of cupons.filter((x) => x.tipo !== 'indicacao')) {
        try { validarUsoDoCupom(c, { clienteId, agora, doCliente, todos }); usaveis.push(visaoPublica(c)); } catch { /* não serve agora */ }
      }
      const indicacao = cupons.find((c) => c.tipo === 'indicacao' && c.indicadorId === clienteId) ?? null;
      const creditosRecebidos = cupons.filter((c) => c.tipo === 'credito' && c.clienteId === clienteId).length;
      return { usaveis: usaveis.sort((a, b) => b.valor - a.valor), indicacao: indicacao && visaoPublica(indicacao), creditosRecebidos, recompensa: RECOMPENSA_INDICACAO };
    },

    /** Código de indicação do cliente (criado na primeira vez que ele pede). */
    async minhaIndicacao({ clienteId }) {
      const existente = (await dep.cupons.listar()).find((c) => c.tipo === 'indicacao' && c.indicadorId === clienteId);
      if (existente) return visaoPublica(existente);
      const c = await dep.clientes.obter(clienteId);
      if (!c) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Cadastro não encontrado.');
      const base = c.nome.split(' ')[0].normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 6) || 'AMIGO';
      let codigo;
      do { codigo = `${base}${dep.ids.codigo()}`; } while (await dep.cupons.obter(codigo));
      const agora = dep.relogio.agora();
      const ate = new Date(agora); ate.setFullYear(ate.getFullYear() + 2);
      const cupom = novoCupom({ codigo, descricao: `Indicação de ${c.nome}`, tipo: 'indicacao', valor: RECOMPENSA_INDICACAO,
        validoDe: agora, validoAte: ate, limitePorCliente: 1, apenasNovosClientes: true, indicadorId: clienteId });
      await dep.cupons.salvar(cupom);
      return visaoPublica(cupom);
    },

    /** RF10: avisar o cliente quando a profissional abrir dias na agenda. */
    async avisarQuandoAbrir({ clienteId, diaristaId }) {
      if (!(await dep.diaristas.obter(diaristaId))) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Profissional não encontrada.');
      await dep.interesses.salvar({ clienteId, diaristaId, criadoEm: dep.relogio.agora() });
      return { ok: true };
    },

    async cancelarAvisoDeAgenda({ clienteId, diaristaId }) {
      await dep.interesses.remover(clienteId, diaristaId);
      return { ok: true };
    },
  };
}
