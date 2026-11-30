// Adaptadores das portas sobre Postgres (schema diacerto), para rodar no servidor.
// `db` = { consultar(sql, params) -> linhas, executar(sql, params) }.
import {
  diaristaDeLinha, linhaDeDiarista, atendimentoDeLinha, linhaDeAtendimento, pacoteDeLinha, linhaDePacote, parametroDeLinha, cupomDeLinha, linhaDeCupom, recorrenciaDeLinha, linhaDeRecorrencia, medidaDeLinha, linhaDeMedida, solicitacaoDeLinha, linhaDeSolicitacao, mensagemDeLinha, respostaDeAjudaDeLinha, linhaDeRespostaDeAjuda, codigoDeIndicacaoDeLinha, linhaDeCodigoDeIndicacao, indicacaoDeLinha, linhaDeIndicacao, duvidaDeLinha, linhaDeDuvida, linhaDeMensagem,
  candidaturaDeLinha, linhaDeCandidatura, ocorrenciaDeLinha, linhaDeOcorrencia, chaveDia,
} from '../mapeamento-sql.js';

const linhaDeCliente = (c) => ({ id: c.id, nome: c.nome, endereco: c.endereco, regiao: c.regiao, celular: c.celular ?? null, imovel: c.imovel ?? null });

const TABELAS = new Set(['diaristas', 'atendimentos', 'pacotes', 'candidaturas', 'ocorrencias', 'disponibilidade', 'eventos', 'clientes', 'perfis', 'cupons', 'recorrencias', 'medidas', 'solicitacoes_titular', 'mensagens', 'respostas_ajuda', 'duvidas', 'codigos_indicacao_profissional', 'indicacoes_profissionais']);
const coluna = (c) => { if (!/^[a-z_]+$/.test(c)) throw new Error(`coluna inválida: ${c}`); return c; };

function gravar(db, tabela, linha, chave = 'id') {
  if (!TABELAS.has(tabela)) throw new Error(`tabela inválida: ${tabela}`);
  const cols = Object.keys(linha).map(coluna);
  const atualiza = cols.filter((c) => c !== chave).map((c) => `${c} = excluded.${c}`).join(', ');
  return db.executar(
    `insert into diacerto.${tabela} (${cols.join(', ')}) select ${cols.join(', ')} from json_populate_record(null::diacerto.${tabela}, $1::json)
     on conflict (${coluna(chave)}) do ${atualiza ? `update set ${atualiza}` : 'nothing'}`, [linha]);
}

function inserirVarias(db, tabela, linhas) {
  if (!linhas.length) return Promise.resolve();
  const cols = Object.keys(linhas[0]).map(coluna);
  return db.executar(`insert into diacerto.${tabela} (${cols.join(', ')}) select ${cols.join(', ')} from json_populate_recordset(null::diacerto.${tabela}, $1::json)`, [linhas]);
}

async function completarDiaristas(db, linhas) {
  if (!linhas.length) return [];
  const ids = linhas.map((l) => l.id);
  const disp = await db.consultar('select * from diacerto.disponibilidade where diarista_id in (select json_array_elements_text($1::json))', [ids]);
  const aval = await db.consultar('select diarista_id, nota, texto, autor, mes from diacerto.avaliacoes where diarista_id in (select json_array_elements_text($1::json)) order by id desc', [ids]);
  return linhas.map((l) => diaristaDeLinha({ ...l, disponibilidade: disp.filter((x) => x.diarista_id === l.id), avaliacoes: aval.filter((x) => x.diarista_id === l.id) }));
}

const disponibilidadeEmLinhas = (d, aPartirDe) => Object.entries(d.disponibilidade)
  .filter(([data]) => !aPartirDe || data >= aPartirDe)
  .map(([data, j]) => ({ diarista_id: d.id, data, hora_inicio: j.inicio, hora_fim: j.fim }));

export function criarRepositoriosPostgres(db, relogio) {
  return {
    diaristas: {
      async listar(filtro = {}) {
        const linhas = await db.consultar('select * from diacerto.diaristas where $1::text is null or $1 = any(regioes) order by id', [filtro.regiao ?? null]);
        return completarDiaristas(db, linhas);
      },
      async obter(id) {
        const [d] = await completarDiaristas(db, await db.consultar('select * from diacerto.diaristas where id = $1', [id]));
        return d ?? null;
      },
      async salvar(d) {
        await gravar(db, 'diaristas', linhaDeDiarista(d));
        const hoje = chaveDia(relogio.agora());
        await db.executar('delete from diacerto.disponibilidade where diarista_id = $1 and data >= $2::date', [d.id, hoje]);
        await inserirVarias(db, 'disponibilidade', disponibilidadeEmLinhas(d, hoje));
      },
      async criar(d) {
        await db.executar(`insert into diacerto.diaristas select * from json_populate_record(null::diacerto.diaristas, $1::json)`, [linhaDeDiarista(d)]);
        await inserirVarias(db, 'disponibilidade', disponibilidadeEmLinhas(d));
      },
    },
    clientes: {
      async obter(id) {
        const [c] = await db.consultar('select id, nome, endereco, regiao, celular, imovel from diacerto.clientes where id = $1', [id]);
        return c ?? null;
      },
      async listar() { return db.consultar('select id, nome, endereco, regiao, celular, imovel from diacerto.clientes order by nome'); },
      async criar(c) { await gravar(db, 'clientes', linhaDeCliente(c)); },
      async salvar(c) { await gravar(db, 'clientes', linhaDeCliente(c)); },
    },
    locais: {
      async obter(id) {
        const [l] = await db.consultar('select endereco, instrucoes from diacerto.locais_atendimento where atendimento_id = $1', [id]);
        return l ?? null;
      },
      async salvar(id, l) {
        await db.executar(`insert into diacerto.locais_atendimento (atendimento_id, endereco, instrucoes) values ($1, $2, $3)
          on conflict (atendimento_id) do update set endereco = excluded.endereco, instrucoes = excluded.instrucoes, atualizado_em = now()`,
        [id, l.endereco, l.instrucoes ?? '']);
      },
    },
    atendimentos: {
      async salvar(a) { await gravar(db, 'atendimentos', linhaDeAtendimento(a)); },
      async obter(id) { const [l] = await db.consultar('select * from diacerto.atendimentos where id = $1', [id]); return l ? atendimentoDeLinha(l) : null; },
      async listarPorCliente(id) { return (await db.consultar('select * from diacerto.atendimentos where cliente_id = $1', [id])).map(atendimentoDeLinha); },
      async listarPorDiarista(id) { return (await db.consultar('select * from diacerto.atendimentos where diarista_id = $1', [id])).map(atendimentoDeLinha); },
      async listarTodos() { return (await db.consultar('select * from diacerto.atendimentos')).map(atendimentoDeLinha); },
    },
    pacotes: {
      async obter(id) { const [l] = await db.consultar('select * from diacerto.pacotes where id = $1', [id]); return l ? pacoteDeLinha(l) : null; },
      async listarPorCliente(id) { return (await db.consultar('select * from diacerto.pacotes where cliente_id = $1', [id])).map(pacoteDeLinha); },
      async salvar(p) { await gravar(db, 'pacotes', linhaDePacote(p)); },
    },
    aceites: {
      async listar(email) {
        return (await db.consultar('select documento, versao, aceito_em from diacerto.aceites where email = lower($1) order by aceito_em', [email]))
          .map((l) => ({ documento: l.documento, versao: l.versao, aceitoEm: new Date(l.aceito_em) }));
      },
      async registrar(a) {
        await db.executar(`insert into diacerto.aceites (email, documento, versao, aceito_em) values (lower($1), $2, $3, $4::timestamptz)
          on conflict do nothing`, [a.email, a.documento, a.versao, new Date(a.aceitoEm).toISOString()]);
      },
    },
    configuracao: {
      async vigente() {
        const [l] = await db.consultar(`select * from diacerto.parametros where vigente_desde <= $1::timestamptz
          order by vigente_desde desc, id desc limit 1`, [relogio.agora().toISOString()]);
        return l ? parametroDeLinha(l) : null;
      },
      async historico() { return (await db.consultar('select * from diacerto.parametros order by vigente_desde desc, id desc limit 50')).map(parametroDeLinha); },
      async salvar(v) {
        await db.executar('insert into diacerto.parametros (vigente_desde, valores, motivo, alterado_por) values ($1::timestamptz, $2::jsonb, $3, $4)',
          [new Date(v.vigenteDesde).toISOString(), v.valores, v.motivo, v.alteradoPor]);
      },
    },
    cupons: {
      async obter(codigo) {
        const [l] = await db.consultar('select * from diacerto.cupons where codigo = upper(trim($1))', [String(codigo ?? '')]);
        return l ? cupomDeLinha(l) : null;
      },
      async listar() { return (await db.consultar('select * from diacerto.cupons')).map(cupomDeLinha); },
      async salvar(c) { await gravar(db, 'cupons', linhaDeCupom(c), 'codigo'); },
    },
    recorrencias: {
      async obter(id) { const [l] = await db.consultar('select * from diacerto.recorrencias where id = $1', [id]); return l ? recorrenciaDeLinha(l) : null; },
      async listarPorCliente(id) { return (await db.consultar('select * from diacerto.recorrencias where cliente_id = $1', [id])).map(recorrenciaDeLinha); },
      async listarAtivas() { return (await db.consultar('select * from diacerto.recorrencias where ativa')).map(recorrenciaDeLinha); },
      async salvar(r) { await gravar(db, 'recorrencias', linhaDeRecorrencia(r)); },
    },
    medidas: {
      async obter(id) { const [l] = await db.consultar('select * from diacerto.medidas where id = $1', [id]); return l ? medidaDeLinha(l) : null; },
      async listar() { return (await db.consultar('select * from diacerto.medidas')).map(medidaDeLinha); },
      async daPessoa(tipo, id) {
        return (await db.consultar('select * from diacerto.medidas where pessoa_tipo = $1 and pessoa_id = $2', [tipo, id])).map(medidaDeLinha);
      },
      async salvar(m) { await gravar(db, 'medidas', linhaDeMedida(m)); },
    },
    codigosDeIndicacao: {
      async porDiarista(id) { const [l] = await db.consultar('select * from diacerto.codigos_indicacao_profissional where diarista_id = $1', [id]); return l ? codigoDeIndicacaoDeLinha(l) : null; },
      async porCodigo(codigo) { const [l] = await db.consultar('select * from diacerto.codigos_indicacao_profissional where codigo = $1', [codigo]); return l ? codigoDeIndicacaoDeLinha(l) : null; },
      async salvar(c) { await gravar(db, 'codigos_indicacao_profissional', linhaDeCodigoDeIndicacao(c), 'codigo'); },
    },
    indicacoesProfissionais: {
      async listar() { return (await db.consultar('select * from diacerto.indicacoes_profissionais')).map(indicacaoDeLinha); },
      async porCandidatura(id) { const [l] = await db.consultar('select * from diacerto.indicacoes_profissionais where candidatura_id = $1', [id]); return l ? indicacaoDeLinha(l) : null; },
      async salvar(i) { await gravar(db, 'indicacoes_profissionais', linhaDeIndicacao(i)); },
    },
    respostasDeAjuda: {
      async listar() { return (await db.consultar('select * from diacerto.respostas_ajuda')).map(respostaDeAjudaDeLinha); },
      async obter(id) { const [l] = await db.consultar('select * from diacerto.respostas_ajuda where id = $1', [id]); return l ? respostaDeAjudaDeLinha(l) : null; },
      async salvar(r) { await gravar(db, 'respostas_ajuda', linhaDeRespostaDeAjuda(r)); },
    },
    duvidas: {
      async listar() { return (await db.consultar('select * from diacerto.duvidas')).map(duvidaDeLinha); },
      async salvar(d) { await gravar(db, 'duvidas', linhaDeDuvida(d)); },
    },
    mensagens: {
      async doAtendimento(id) { return (await db.consultar('select * from diacerto.mensagens where atendimento_id = $1', [id])).map(mensagemDeLinha); },
      async doAtendimentos(ids) {
        if (!ids.length) return [];
        return (await db.consultar('select * from diacerto.mensagens where atendimento_id = any(string_to_array($1, $2))', [ids.join(','), ','])).map(mensagemDeLinha);
      },
      async salvar(m) { await gravar(db, 'mensagens', linhaDeMensagem(m)); },
    },
    solicitacoes: {
      async obter(id) { const [l] = await db.consultar('select * from diacerto.solicitacoes_titular where id = $1', [id]); return l ? solicitacaoDeLinha(l) : null; },
      async listar() { return (await db.consultar('select * from diacerto.solicitacoes_titular')).map(solicitacaoDeLinha); },
      async daPessoa(tipo, id) {
        return (await db.consultar('select * from diacerto.solicitacoes_titular where pessoa_tipo = $1 and pessoa_id = $2', [tipo, id])).map(solicitacaoDeLinha);
      },
      async salvar(s) { await gravar(db, 'solicitacoes_titular', linhaDeSolicitacao(s)); },
    },
    bloqueios: {
      async existe(d, c) {
        return (await db.consultar('select 1 as x from diacerto.bloqueios where diarista_id = $1 and cliente_id = $2', [d, c])).length > 0;
      },
      async daDiarista(d) {
        return (await db.consultar('select cliente_id, criado_em from diacerto.bloqueios where diarista_id = $1 order by criado_em desc', [d]))
          .map((l) => ({ clienteId: l.cliente_id, criadoEm: new Date(l.criado_em) }));
      },
      async salvar(b) { await db.executar('insert into diacerto.bloqueios (diarista_id, cliente_id) values ($1, $2) on conflict do nothing', [b.diaristaId, b.clienteId]); },
      async remover(d, c) { await db.executar('delete from diacerto.bloqueios where diarista_id = $1 and cliente_id = $2', [d, c]); },
    },
    auditoria: {
      async registrar(r) {
        await db.executar('insert into diacerto.auditoria (em, autor, acao, alvo, detalhes) values ($1::timestamptz, $2, $3, $4, $5)',
          [new Date(r.em).toISOString(), r.autor, r.acao, r.alvo ?? null, r.detalhes]);
      },
      async listar(limite) {
        return (await db.consultar(`select * from diacerto.auditoria order by id desc limit ${Math.max(1, Math.min(500, Number(limite) || 100))}`))
          .map((l) => ({ id: Number(l.id), em: new Date(l.em), autor: l.autor, acao: l.acao, alvo: l.alvo, detalhes: l.detalhes }));
      },
    },
    interesses: {
      async listarPorDiarista(id) {
        return (await db.consultar('select cliente_id, diarista_id from diacerto.interesses_agenda where diarista_id = $1', [id]))
          .map((l) => ({ clienteId: l.cliente_id, diaristaId: l.diarista_id }));
      },
      async doCliente(id) {
        return (await db.consultar('select cliente_id, diarista_id from diacerto.interesses_agenda where cliente_id = $1', [id]))
          .map((l) => ({ clienteId: l.cliente_id, diaristaId: l.diarista_id }));
      },
      async salvar(i) {
        await db.executar('insert into diacerto.interesses_agenda (cliente_id, diarista_id) values ($1, $2) on conflict do nothing', [i.clienteId, i.diaristaId]);
      },
      async remover(c, d) { await db.executar('delete from diacerto.interesses_agenda where cliente_id = $1 and diarista_id = $2', [c, d]); },
    },
    candidaturas: {
      async listar() { return (await db.consultar('select * from diacerto.candidaturas')).map(candidaturaDeLinha); },
      async obter(id) { const [l] = await db.consultar('select * from diacerto.candidaturas where id = $1', [id]); return l ? candidaturaDeLinha(l) : null; },
      async salvar(c) {
        const atual = await db.consultar('select criada_em from diacerto.candidaturas where id = $1', [c.id]);
        const linha = linhaDeCandidatura(c);
        if (atual.length) delete linha.criada_em;
        await gravar(db, 'candidaturas', linha);
      },
    },
    ocorrencias: {
      async listar() { return (await db.consultar('select * from diacerto.ocorrencias')).map(ocorrenciaDeLinha); },
      async salvar(o) { await gravar(db, 'ocorrencias', linhaDeOcorrencia(o)); },
    },
    avaliacoes: {
      async doAtendimento(id) {
        const [c] = await db.consultar('select nota, texto as comentario, criada_em from diacerto.avaliacoes where atendimento_id = $1', [id]);
        const [d] = await db.consultar('select nota, comentario, criada_em from diacerto.avaliacoes_cliente where atendimento_id = $1', [id]);
        const conv = (x, lado) => (x ? { atendimentoId: id, lado, nota: Number(x.nota), comentario: x.comentario, criadaEm: new Date(x.criada_em) } : null);
        return { doCliente: conv(c, 'cliente'), daDiarista: conv(d, 'diarista') };
      },
      async notasDoCliente(clienteId) {
        return (await db.consultar('select nota from diacerto.avaliacoes_cliente where cliente_id = $1', [clienteId])).map((l) => Number(l.nota));
      },
      async salvar(av, ctx) {
        if (av.lado === 'cliente') {
          await db.executar(`insert into diacerto.avaliacoes (diarista_id, nota, texto, autor, mes, atendimento_id, criada_em)
            values ($1, $2, $3, $4, $5, $6, $7::timestamptz)`,
          [ctx.diaristaId, av.nota, ctx.publica.texto, ctx.publica.autor, ctx.publica.mes, av.atendimentoId, new Date(av.criadaEm).toISOString()]);
        } else {
          await db.executar(`insert into diacerto.avaliacoes_cliente (atendimento_id, cliente_id, nota, comentario, criada_em)
            values ($1, $2, $3, $4, $5::timestamptz)`, [av.atendimentoId, ctx.clienteId, av.nota, av.comentario, new Date(av.criadaEm).toISOString()]);
        }
      },
    },
    perfis: {
      async porEmail(email) {
        const [p] = await db.consultar('select email, papel, cliente_id, diarista_id from diacerto.perfis where email = lower($1)', [email]);
        return p ? { email: p.email, papel: p.papel, clienteId: p.cliente_id, diaristaId: p.diarista_id } : null;
      },
      async listar() {
        return (await db.consultar('select email, papel, cliente_id, diarista_id from diacerto.perfis'))
          .map((p) => ({ email: p.email, papel: p.papel, clienteId: p.cliente_id, diaristaId: p.diarista_id }));
      },
      async salvar(p) { await gravar(db, 'perfis', { email: p.email, papel: p.papel, cliente_id: p.clienteId, diarista_id: p.diaristaId }, 'email'); },
      async remover(email) { await db.executar('delete from diacerto.perfis where email = $1', [email]); },
      async emailDoUsuario(id) {
        const [u] = await db.consultar('select email from neon_auth."user" where id::text = $1 and coalesce(banned, false) = false', [id]);
        return u?.email ?? null;
      },
    },
  };
}

/** Pagamento e avisos ainda simulados, registrados na tabela de eventos. */
export function servicosRegistrados(db) {
  const registrar = (tipo, dados) => db.executar('insert into diacerto.eventos (tipo, dados) values ($1, $2::jsonb)', [tipo, dados]);
  return {
    pagamento: {
      async autorizar(p) { const autorizacao = `sim-${crypto.randomUUID()}`; await registrar('pagamento.autorizacao', { ...p, autorizacao }); return { autorizacao }; },
      async capturarComSplit(p) { await registrar('pagamento.captura', p); },
      async estornar(p) { await registrar('pagamento.estorno', p); },
      async transferirBonus(p) { await registrar('pagamento.bonus', p); },
    },
    notificador: { async enviar(m) { await registrar('notificacao', m); } },
  };
}
