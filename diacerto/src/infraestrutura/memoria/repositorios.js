// Adaptadores em memória das portas da aplicação. Servem ao protótipo e aos testes;
// serão substituídos por adaptadores de banco (Neon/Postgres) sem mudar as camadas acima.

const clonar = (v) => structuredClone(v);

/** @param {any[]} iniciais @returns {import('../../aplicacao/portas.js').RepositorioDiaristas} */
export function repositorioDiaristasEmMemoria(iniciais) {
  const dados = new Map(iniciais.map((d) => [d.id, clonar(d)]));
  return {
    async listar(filtro = {}) {
      return [...dados.values()]
        .filter((d) => !filtro.regiao || d.regioes.some((r) => r.toLowerCase() === filtro.regiao.toLowerCase()))
        .map(clonar);
    },
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async salvar(d) { dados.set(d.id, clonar(d)); },
    async criar(d) { if (dados.has(d.id)) throw new Error('Diarista já existe.'); dados.set(d.id, clonar(d)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioCandidaturas} */
export function repositorioCandidaturasEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((c) => [c.id, clonar(c)]));
  return {
    async listar() { return [...dados.values()].map(clonar); },
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async salvar(c) { dados.set(c.id, clonar({ ...dados.get(c.id), ...c })); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioClientes} */
export function repositorioClientesEmMemoria(iniciais) {
  const dados = new Map(iniciais.map((c) => [c.id, clonar(c)]));
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listar() { return [...dados.values()].map(clonar); },
    async criar(c) { dados.set(c.id, clonar(c)); },
    async salvar(c) { dados.set(c.id, clonar(c)); },
  };
}

/** Endereço e instruções de acesso por atendimento (RF01). @returns {import('../../aplicacao/portas.js').RepositorioLocais} */
export function repositorioLocaisEmMemoria(iniciais = {}) {
  const dados = new Map(Object.entries(iniciais).map(([id, l]) => [id, clonar(l)]));
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async salvar(id, l) { dados.set(id, clonar(l)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioPerfis} */
export function repositorioPerfisEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((p) => [p.email, clonar(p)]));
  return {
    async porEmail(email) { const p = dados.get(String(email).toLowerCase()); return p ? clonar(p) : null; },
    async listar() { return [...dados.values()].map(clonar); },
    async salvar(p) { dados.set(p.email, clonar(p)); },
    async remover(email) { dados.delete(email); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioAtendimentos} */
export function repositorioAtendimentosEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((a) => [a.id, clonar(a)]));
  const todos = () => [...dados.values()].map(clonar);
  return {
    async salvar(a) { dados.set(a.id, clonar(a)); },
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listarPorCliente(id) { return todos().filter((a) => a.clienteId === id); },
    async listarPorDiarista(id) { return todos().filter((a) => a.diaristaId === id); },
    async listarTodos() { return todos(); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioPacotes} */
export function repositorioPacotesEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((p) => [p.id, clonar(p)]));
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listarPorCliente(clienteId) { return [...dados.values()].filter((p) => p.clienteId === clienteId).map(clonar); },
    async salvar(p) { dados.set(p.id, clonar(p)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioAceites} */
export function repositorioAceitesEmMemoria(iniciais = []) {
  const dados = iniciais.map(clonar);
  return {
    async listar(email) { return dados.filter((a) => a.email === String(email).toLowerCase()).map(({ email: _, ...a }) => clonar(a)); },
    async registrar(a) {
      if (!dados.some((x) => x.email === a.email && x.documento === a.documento && x.versao === a.versao)) dados.push(clonar(a));
    },
  };
}

/** Versões dos parâmetros comerciais; a mais recente já em vigor é a vigente. @returns {import('../../aplicacao/portas.js').RepositorioParametros} */
export function repositorioParametrosEmMemoria(iniciais = [], relogio) {
  const versoes = iniciais.map(clonar);
  const ordenadas = () => versoes.map((v, i) => ({ ...clonar(v), id: i + 1 }))
    .sort((a, b) => new Date(b.vigenteDesde) - new Date(a.vigenteDesde) || b.id - a.id);
  return {
    async vigente() { return ordenadas().find((v) => new Date(v.vigenteDesde) <= relogio.agora()) ?? null; },
    async historico() { return ordenadas(); },
    async salvar(v) { versoes.push(clonar(v)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioCupons} */
export function repositorioCuponsEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((c) => [c.codigo, clonar(c)]));
  return {
    async obter(codigo) { const k = String(codigo ?? '').trim().toUpperCase(); return dados.has(k) ? clonar(dados.get(k)) : null; },
    async listar() { return [...dados.values()].map(clonar); },
    async salvar(c) { dados.set(c.codigo, clonar(c)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioInteresses} */
export function repositorioInteressesEmMemoria() {
  let dados = [];
  return {
    async listarPorDiarista(id) { return dados.filter((i) => i.diaristaId === id).map(clonar); },
    async doCliente(id) { return dados.filter((i) => i.clienteId === id).map(clonar); },
    async salvar(i) { if (!dados.some((x) => x.clienteId === i.clienteId && x.diaristaId === i.diaristaId)) dados.push(clonar(i)); },
    async remover(c, d) { dados = dados.filter((x) => !(x.clienteId === c && x.diaristaId === d)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioOcorrencias} */
export function repositorioOcorrenciasEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((o) => [o.id, clonar(o)]));
  return {
    async listar() { return [...dados.values()].map(clonar); },
    async salvar(o) { dados.set(o.id, clonar(o)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioAvaliacoes} */
export function repositorioAvaliacoesEmMemoria(diaristas) {
  const porAtendimento = new Map();
  return {
    async doAtendimento(id) { const r = porAtendimento.get(id) ?? {}; return { doCliente: r.cliente ? clonar(r.cliente) : null, daDiarista: r.diarista ? clonar(r.diarista) : null }; },
    async notasDoCliente(clienteId) {
      return [...porAtendimento.values()].filter((r) => r.diarista && r.diaristaClienteId === clienteId).map((r) => r.diarista.nota);
    },
    async salvar(av, ctx) {
      porAtendimento.set(av.atendimentoId, { ...(porAtendimento.get(av.atendimentoId) ?? {}), [av.lado]: clonar(av),
        ...(av.lado === 'diarista' ? { diaristaClienteId: ctx.clienteId } : {}) });
      if (ctx.publica) {
        const d = await diaristas.obter(ctx.diaristaId);
        await diaristas.salvar({ ...d, avaliacoes: [ctx.publica, ...d.avaliacoes] });
      }
    },
  };
}

/** Séries de atendimento recorrente (RF08). @returns {import('../../aplicacao/portas.js').RepositorioRecorrencias} */
export function repositorioRecorrenciasEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((r) => [r.id, clonar(r)]));
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listarPorCliente(id) { return [...dados.values()].filter((r) => r.clienteId === id).map(clonar); },
    async listarAtivas() { return [...dados.values()].filter((r) => r.ativa).map(clonar); },
    async salvar(r) { dados.set(r.id, clonar(r)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioMedidas} */
export function repositorioMedidasEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((m) => [m.id, clonar(m)]));
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listar() { return [...dados.values()].map(clonar); },
    async daPessoa(tipo, id) { return [...dados.values()].filter((m) => m.pessoa.tipo === tipo && m.pessoa.id === id).map(clonar); },
    async salvar(m) { dados.set(m.id, clonar(m)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioBloqueios} */
export function repositorioBloqueiosEmMemoria() {
  let dados = [];
  return {
    async existe(d, c) { return dados.some((b) => b.diaristaId === d && b.clienteId === c); },
    async daDiarista(d) { return dados.filter((b) => b.diaristaId === d).map(clonar); },
    async salvar(b) { if (!dados.some((x) => x.diaristaId === b.diaristaId && x.clienteId === b.clienteId)) dados.push(clonar(b)); },
    async remover(d, c) { dados = dados.filter((b) => !(b.diaristaId === d && b.clienteId === c)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioAuditoria} */
export function repositorioAuditoriaEmMemoria() {
  const dados = [];
  return {
    async registrar(r) { dados.push(clonar({ ...r, id: dados.length + 1 })); },
    async listar(limite) { return dados.slice().reverse().slice(0, limite).map(clonar); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioSolicitacoes} */
export function repositorioSolicitacoesEmMemoria() {
  const dados = new Map();
  return {
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async listar() { return [...dados.values()].map(clonar); },
    async daPessoa(tipo, id) { return [...dados.values()].filter((s) => s.pessoa.tipo === tipo && s.pessoa.id === id).map(clonar); },
    async salvar(s) { dados.set(s.id, clonar(s)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioCodigosDeIndicacao} */
export function repositorioCodigosDeIndicacaoEmMemoria() {
  const dados = new Map();
  return {
    async porDiarista(id) { const c = [...dados.values()].find((x) => x.diaristaId === id); return c ? clonar(c) : null; },
    async porCodigo(codigo) { return dados.has(codigo) ? clonar(dados.get(codigo)) : null; },
    async salvar(c) { dados.set(c.codigo, clonar(c)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioIndicacoesProfissionais} */
export function repositorioIndicacoesProfissionaisEmMemoria() {
  const dados = new Map();
  return {
    async listar() { return [...dados.values()].map(clonar); },
    async porCandidatura(id) { const i = [...dados.values()].find((x) => x.candidaturaId === id); return i ? clonar(i) : null; },
    async salvar(i) { dados.set(i.id, clonar(i)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioRespostasDeAjuda} */
export function repositorioRespostasDeAjudaEmMemoria(iniciais = []) {
  const dados = new Map(iniciais.map((r) => [r.id, clonar(r)]));
  return {
    async listar() { return [...dados.values()].map(clonar); },
    async obter(id) { return dados.has(id) ? clonar(dados.get(id)) : null; },
    async salvar(r) { dados.set(r.id, clonar(r)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioDuvidas} */
export function repositorioDuvidasEmMemoria() {
  const dados = new Map();
  return {
    async listar() { return [...dados.values()].map(clonar); },
    async salvar(d) { dados.set(d.id, clonar(d)); },
  };
}

/** @returns {import('../../aplicacao/portas.js').RepositorioMensagens} */
export function repositorioMensagensEmMemoria() {
  const dados = new Map();
  return {
    async doAtendimento(id) { return [...dados.values()].filter((m) => m.atendimentoId === id).map(clonar); },
    async doAtendimentos(ids) { const s = new Set(ids); return [...dados.values()].filter((m) => s.has(m.atendimentoId)).map(clonar); },
    async salvar(m) { dados.set(m.id, clonar(m)); },
  };
}
