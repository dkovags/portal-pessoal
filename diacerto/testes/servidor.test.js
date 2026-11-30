// Servidor: casos de uso sobre Postgres real (local) e a API com login e permissões.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { conexaoTeste, prepararBanco, executorPsql, psql } from './postgres-local.js';
import { criarInfraestruturaPostgres } from '../src/infraestrutura/postgres/index.js';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarServidor } from '../src/apresentacao/api/servidor.js';
import { verificadorJwt, TokenInvalido } from '../src/apresentacao/api/jwt.js';
import { reais } from '../src/dominio/index.js';

const pular = !conexaoTeste && 'defina DIACERTO_PG para rodar contra um Postgres local';
const BANCO = 'diacerto_teste';
let dep; let casos; let api;

const PERFIS = { 'op@x.com': 'operacao', 'ana@x.com': 'cliente', 'marlene@x.com': 'diarista' };
const pedir = (caminho, { token, args, metodo = 'POST', origem = 'https://pessoal.kovags.com' } = {}) => api.fetch(new Request(`https://api.teste${caminho}`, {
  method: metodo, headers: { origin: origem, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  ...(metodo === 'POST' ? { body: JSON.stringify({ args }) } : {}),
}));
const corpo = async (r) => ({ status: r.status, ...(await r.json()) });

before(() => {
  if (pular) return;
  prepararBanco(BANCO);
  psql(BANCO, `insert into diacerto.perfis (email, papel, cliente_id, diarista_id) values
    ('op@x.com','operacao',null,null), ('ana@x.com','cliente','c1',null), ('marlene@x.com','diarista',null,'d1')`);
  dep = criarInfraestruturaPostgres(executorPsql(BANCO));
  casos = criarCasosDeUso(dep);
  api = criarServidor({ casos, dep, origens: ['https://pessoal.kovags.com'], registrar: () => {},
    verificarToken: async (t) => { if (!PERFIS[t] && t !== 'sem@x.com') throw new TokenInvalido('token de teste inválido'); return { sub: t, email: t }; } });
});

test('postgres: busca, perfil e reserva com cupom gravada com valores coerentes', { skip: pular }, async () => {
  const lista = await casos.buscarProfissionais({ regiao: 'Asa Norte' });
  assert.equal(lista.find((p) => p.id === 'd1').totalAvulso, reais(235));
  const perfil = await casos.obterPerfil('d3');
  assert.equal(perfil.avaliacoes.length, 0);
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd3', data: perfil.proximosHorarios[0].data, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix', codigoCupom: 'lancamento' });
  const [linha] = await executorPsql(BANCO).consultar('select * from diacerto.atendimentos where id = $1', [a.id]);
  assert.equal(linha.total_cliente, reais(180));
  await casos.responderPedido({ atendimentoId: a.id, diaristaId: 'd3', aceitar: true });
  await casos.confirmarChegada({ atendimentoId: a.id, codigo: a.codigoConfirmacao });
  await casos.concluirAtendimento({ atendimentoId: a.id });
  await casos.confirmarConclusao({ atendimentoId: a.id, clienteId: 'c2' });
  const eventos = await executorPsql(BANCO).consultar("select tipo from diacerto.eventos where tipo like 'pagamento%' order by id");
  assert.deepEqual(eventos.map((e) => e.tipo), ['pagamento.autorizacao', 'pagamento.captura']);
  const [gravado] = await executorPsql(BANCO).consultar('select repasse_status, repasse_origem, tarefas, imovel from diacerto.atendimentos where id = $1', [a.id]);
  assert.deepEqual([gravado.repasse_status, gravado.repasse_origem, gravado.imovel.tipo], ['liberado', 'cliente', 'apartamento']);
  assert.ok(gravado.tarefas.length > 0);
});

test('postgres: agenda, preços, cadastro aprovado e ocorrência com reembolso', { skip: pular }, async () => {
  await casos.atualizarPrecos('d1', { diaria: reais(210), meiaDiaria: reais(115), transporte: reais(20), descontoPacote: 0.1 });
  assert.equal((await dep.diaristas.obter('d1')).precos.diaria, reais(210));
  const painel = await casos.painelDiarista('d1');
  const dia = Object.keys(painel.diarista.disponibilidade).sort().at(-1);
  await casos.definirDisponibilidade('d1', dia, null);
  assert.ok(!(await dep.diaristas.obter('d1')).disponibilidade[dia]);
  await casos.atualizarCandidatura('k2', { cpf: '52998224725', verificacao: { referencia_2: 'ok', conversa: 'ok' } });
  await casos.registrarAceiteDaConduta('k2');
  const { diarista } = await casos.aprovarCandidatura('k2');
  assert.equal((await dep.diaristas.obter(diarista.id)).nome, 'Benedita L.');
  const r = await casos.resolverOcorrencia({ ocorrenciaId: 'o1', resolucao: 'Ouvidas as duas partes; reembolso aprovado.', reembolso: reais(150) });
  assert.equal(r.status, 'resolvida');
  const ind = await casos.indicadoresDoPiloto();
  assert.equal(ind.indicadores.length, 9);
});

test('postgres: o banco recusa valores incoerentes mesmo vindos do servidor', { skip: pular }, async () => {
  const a = await dep.atendimentos.obter('a8');
  await assert.rejects(dep.atendimentos.salvar({ ...a, valores: { ...a.valores, totalCliente: 100 } }));
});

test('api: sem login só o pedido de contato é público', { skip: pular }, async () => {
  assert.equal((await pedir('/casos/buscarProfissionais', { args: [{}] })).status, 403);
  const r = await corpo(await pedir('/casos/solicitarContato', { args: [{ nome: 'Rita Gomes', celular: '61977776666', regiao: 'Asa Sul' }] }));
  assert.equal(r.status, 200);
  assert.equal(r.resultado.status, 'contato');
});

test('api: cliente só age como ele mesmo', { skip: pular }, async () => {
  const eu = await corpo(await pedir('/eu', { token: 'ana@x.com', metodo: 'GET' }));
  assert.deepEqual([eu.resultado.papel, eu.resultado.clienteId], ['cliente', 'c1']);
  const minhas = await corpo(await pedir('/casos/minhasDiaristas', { token: 'ana@x.com', args: ['c2'] }));
  assert.ok(minhas.resultado.every((x) => x.diarista.id !== 'd3' || x.vezes >= 0)); // trocou c2 por c1
  assert.equal(minhas.resultado[0].diarista.id, 'd1');
  assert.equal((await pedir('/casos/listarCandidaturas', { token: 'ana@x.com', args: [] })).status, 403);
  assert.equal((await pedir('/casos/painelDiarista', { token: 'ana@x.com', args: ['d1'] })).status, 403);
});

test('api: diarista só responde aos próprios pedidos; regras viram 422', { skip: pular }, async () => {
  const r = await corpo(await pedir('/casos/atualizarPrecos', { token: 'marlene@x.com', args: ['d2', { diaria: reais(100), meiaDiaria: reais(100), transporte: 0, descontoPacote: 0 }] }));
  assert.equal(r.status, 422);
  assert.equal(r.erro.codigo, 'PISO_DIARIA');
  const alheio = await pedir('/casos/concluirAtendimento', { token: 'marlene@x.com', args: [{ atendimentoId: 'a9' }] });
  assert.equal(alheio.status, 403);
});

test('api: origem, rota, token e operação desconhecida', { skip: pular }, async () => {
  assert.equal((await pedir('/casos/buscarProfissionais', { origem: 'https://malicioso.example', args: [] })).status, 403);
  assert.equal((await pedir('/casos/constructor', { token: 'op@x.com', args: [] })).status, 404);
  assert.equal((await pedir('/casos/buscarProfissionais', { token: 'falso', args: [] })).status, 401);
  const semPerfil = await corpo(await pedir('/eu', { token: 'sem@x.com', metodo: 'GET' }));
  assert.equal(semPerfil.resultado.papel, null);
  const datas = await corpo(await pedir('/casos/minhasDiaristas', { token: 'op@x.com', args: ['c1'] }));
  assert.match(datas.resultado[0].ultima, /^\d{4}-\d{2}-\d{2}T/);
});

test('jwt: verifica assinatura Ed25519, validade e emissor', async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
  const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const assinar = async (payload) => {
    const base = `${b64({ alg: 'EdDSA', kid: 'k1' })}.${b64(payload)}`;
    const sig = Buffer.from(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, new TextEncoder().encode(base))).toString('base64url');
    return `${base}.${sig}`;
  };
  const verificar = verificadorJwt({ jwksUrl: 'https://auth/jwks', emissor: 'https://auth.example/neondb/auth',
    fetch: async () => new Response(JSON.stringify({ keys: [jwk] })) });
  const agora = Math.floor(Date.now() / 1000);
  const p = await verificar(await assinar({ sub: 'u1', email: 'a@b.c', exp: agora + 600, iss: 'https://auth.example' }));
  assert.equal(p.sub, 'u1');
  await assert.rejects(verificar(await assinar({ sub: 'u1', exp: agora - 600 })), /expirada/);
  await assert.rejects(verificar(await assinar({ sub: 'u1', exp: agora + 600, iss: 'https://outro.example' })), /Emissor/);
  const valido = await assinar({ sub: 'u1', exp: agora + 600 });
  const adulterado = valido.replace(/\.([^.]+)\./, (_, c) => `.${b64({ sub: 'admin', exp: agora + 600 })}.`);
  await assert.rejects(verificar(adulterado), /Assinatura/);
});

test('api: operação cadastra cliente com acesso, vincula diarista e não remove a si mesma', { skip: pular }, async () => {
  const novo = await corpo(await pedir('/casos/cadastrarCliente', { token: 'op@x.com', args: [{ nome: 'Fernanda Reis', endereco: 'SQN 312, Bloco A, apto 101', regiao: 'Asa Norte', email: 'Fernanda@X.com' }] }));
  assert.equal(novo.status, 200);
  assert.equal((await dep.perfis.porEmail('fernanda@x.com')).clienteId, novo.resultado.id);
  const dup = await corpo(await pedir('/casos/concederAcesso', { token: 'op@x.com', args: [{ email: 'fernanda@x.com', papel: 'diarista', diaristaId: 'd2' }] }));
  assert.equal(dup.erro.codigo, 'EMAIL_EM_USO');
  const vinc = await corpo(await pedir('/casos/concederAcesso', { token: 'op@x.com', args: [{ email: 'joana@x.com', papel: 'diarista', diaristaId: 'd2' }] }));
  assert.equal(vinc.status, 200);
  const lista = await corpo(await pedir('/casos/listarAcessos', { token: 'op@x.com', args: [] }));
  assert.ok(lista.resultado.perfis.some((p) => p.email === 'joana@x.com' && p.nome === 'Joana P.'));
  assert.ok(!lista.resultado.diaristasSemAcesso.some((d) => d.id === 'd2'));
  const proprio = await corpo(await pedir('/casos/removerAcesso', { token: 'op@x.com', args: [{ email: 'op@x.com' }] }));
  assert.equal(proprio.erro.codigo, 'PROPRIO');
  assert.equal((await pedir('/casos/cadastrarCliente', { token: 'ana@x.com', args: [{}] })).status, 403);
  const rem = await corpo(await pedir('/casos/removerAcesso', { token: 'op@x.com', args: [{ email: 'joana@x.com' }] }));
  assert.equal(rem.status, 200);
});

test('api: avaliações gravadas no Postgres e restritas a quem participou', { skip: pular }, async () => {
  const pend = await corpo(await pedir('/casos/pendentesDeAvaliacao', { token: 'ana@x.com', args: [{ clienteId: 'c2' }] }));
  const alvo = pend.resultado.find((x) => x.com === 'Marlene S.');
  assert.ok(alvo);
  const ok = await corpo(await pedir('/casos/avaliarProfissional', { token: 'ana@x.com', args: [{ atendimentoId: alvo.atendimentoId, clienteId: 'c2', nota: 4, comentario: 'Muito boa' }] }));
  assert.equal(ok.status, 200);
  const perfil = await casos.obterPerfil('d1');
  assert.equal(perfil.avaliacoes[0].texto, 'Muito boa');
  const de_novo = await corpo(await pedir('/casos/avaliarProfissional', { token: 'ana@x.com', args: [{ atendimentoId: alvo.atendimentoId, nota: 5 }] }));
  assert.equal(de_novo.erro.codigo, 'JA_AVALIADO');
  const alheio = await corpo(await pedir('/casos/avaliarCliente', { token: 'marlene@x.com', args: [{ atendimentoId: 'a5', nota: 3 }] }));
  assert.equal(alheio.erro.codigo, 'NAO_ENCONTRADO'); // a5 é da Joana
  const daMarlene = await corpo(await pedir('/casos/avaliarCliente', { token: 'marlene@x.com', args: [{ atendimentoId: alvo.atendimentoId, nota: 5 }] }));
  assert.equal(daMarlene.status, 200);
  const lados = await casos.avaliacoesDoAtendimento(alvo.atendimentoId);
  assert.deepEqual([lados.doCliente.nota, lados.daDiarista.nota], [4, 5]);
});

test('api: autocadastro com o e-mail do login; aceite dos termos antes de reservar', { skip: pular }, async () => {
  const { DOCUMENTOS_LEGAIS } = await import('../src/dominio/index.js');
  const versoes = { 'termos-cliente': DOCUMENTOS_LEGAIS['termos-cliente'].versao, privacidade: DOCUMENTOS_LEGAIS.privacidade.versao };
  const antes = await corpo(await pedir('/eu', { token: 'sem@x.com', metodo: 'GET' }));
  assert.deepEqual([antes.resultado.papel, antes.resultado.aceitesPendentes], [null, []]);
  assert.equal((await pedir('/casos/buscarProfissionais', { token: 'sem@x.com', args: [{}] })).status, 403);
  const cad = await corpo(await pedir('/casos/autocadastrarCliente', { token: 'sem@x.com', args: [{
    email: 'outra@x.com', nome: 'Sem Perfil da Silva', celular: '61 98888-7777', endereco: 'SQN 312, Bloco [X], apto [Y]', regiao: 'Asa Norte', aceites: versoes }] }));
  assert.equal(cad.status, 200);
  assert.equal(cad.resultado.perfil.email, 'sem@x.com');
  const [cli] = await executorPsql(BANCO).consultar('select celular from diacerto.clientes where id = $1', [cad.resultado.cliente.id]);
  assert.equal(cli.celular, '61988887777');
  const depois = await corpo(await pedir('/eu', { token: 'sem@x.com', metodo: 'GET' }));
  assert.deepEqual([depois.resultado.papel, depois.resultado.aceitesPendentes], ['cliente', []]);
  assert.equal((await pedir('/casos/autocadastrarCliente', { token: 'sem@x.com', args: [{}] })).status, 403, 'só quem ainda não tem acesso');

  const ana = await corpo(await pedir('/eu', { token: 'ana@x.com', metodo: 'GET' }));
  assert.deepEqual(ana.resultado.aceitesPendentes.map((d) => d.documento), ['termos-cliente', 'privacidade']);
  const bloqueada = await corpo(await pedir('/casos/comprarPacote', { token: 'ana@x.com', args: [{ diaristaId: 'd2' }] }));
  assert.equal(bloqueada.status, 403);
  assert.match(bloqueada.erro.mensagem, /Termos de uso para clientes/);
  const aceitou = await corpo(await pedir('/casos/registrarAceites', { token: 'ana@x.com', args: [{ email: 'op@x.com', papel: 'operacao', aceites: versoes }] }));
  assert.deepEqual(aceitou.resultado, []);
  const registrados = await executorPsql(BANCO).consultar('select email, documento from diacerto.aceites order by email, documento');
  assert.ok(registrados.some((r) => r.email === 'ana@x.com' && r.documento === 'privacidade'));
  assert.ok(!registrados.some((r) => r.email === 'op@x.com'), 'o aceite é de quem está logado');
});

test('postgres: pacote comprado, agendado, cancelado e encerrado com valores coerentes', { skip: pular }, async () => {
  const comprado = await corpo(await pedir('/casos/comprarPacote', { token: 'ana@x.com', args: [{ clienteId: 'c2', diaristaId: 'd2', duracao: 'meiaDiaria', metodo: 'pix' }] }));
  assert.equal(comprado.status, 200);
  const p = comprado.resultado;
  assert.equal(p.clienteId, 'c1', 'o cliente é sempre o do login');
  const [linha] = await executorPsql(BANCO).consultar('select * from diacerto.pacotes where id = $1', [p.id]);
  assert.deepEqual([linha.duracao, linha.total_pago, linha.status], ['meiaDiaria', p.unitario.totalCliente * 4, 'ativo']);
  const livre = (await casos.obterPerfil('d2', 'meiaDiaria')).proximosHorarios.at(-1);
  const a = await corpo(await pedir('/casos/solicitarReserva', { token: 'ana@x.com', args: [{ diaristaId: 'd2', data: livre.data, horaInicio: livre.inicio, duracao: 'meiaDiaria', modalidade: 'pacote', metodo: 'pix' }] }));
  assert.equal(a.status, 200);
  const [at] = await executorPsql(BANCO).consultar('select pacote_id, total_cliente, politica_cancelamento from diacerto.atendimentos where id = $1', [a.resultado.id]);
  assert.deepEqual([at.pacote_id, at.total_cliente, at.politica_cancelamento.horasGratuitas], [p.id, p.unitario.totalCliente, 24]);
  const saldo = async () => (await corpo(await pedir('/casos/meusPacotes', { token: 'ana@x.com', args: [] }))).resultado.find((x) => x.id === p.id);
  assert.equal((await saldo()).saldo, 3);
  await pedir('/casos/cancelarPeloCliente', { token: 'ana@x.com', args: [{ atendimentoId: a.resultado.id }] });
  assert.equal((await saldo()).saldo, 4);
  const alheio = await corpo(await pedir('/casos/encerrarPacote', { token: 'marlene@x.com', args: [{ pacoteId: p.id }] }));
  assert.equal(alheio.status, 403);
  const enc = await corpo(await pedir('/casos/encerrarPacote', { token: 'ana@x.com', args: [{ pacoteId: p.id }] }));
  assert.deepEqual([enc.resultado.status, enc.resultado.desistencia, enc.resultado.reembolso], ['encerrado', true, p.totalPago]);
  const [ev] = await executorPsql(BANCO).consultar("select dados from diacerto.eventos where tipo = 'pagamento.estorno' order by id desc limit 1");
  assert.equal(ev.dados.valor, p.totalPago);
});

test('postgres: parâmetros com vigência e histórico; só a operação altera', { skip: pular }, async () => {
  const { parteEditavel, PARAMETROS_PADRAO } = await import('../src/dominio/index.js');
  const valores = structuredClone(parteEditavel(PARAMETROS_PADRAO));
  valores.comissao.avulso = 0.18;
  valores.cancelamento.horasGratuitas = 48;
  const negado = await pedir('/casos/alterarParametros', { token: 'ana@x.com', args: [{ valores, motivo: 'Tentativa de cliente' }] });
  assert.equal(negado.status, 403);
  const r = await corpo(await pedir('/casos/alterarParametros', { token: 'op@x.com', args: [{ valores, motivo: 'Teste de comissão no avulso', alteradoPor: 'outra@x.com' }] }));
  assert.equal(r.status, 200);
  const hist = (await corpo(await pedir('/casos/historicoParametros', { token: 'op@x.com', args: [] }))).resultado;
  assert.equal(hist.length, 2);
  assert.equal(hist[0].alteradoPor, 'op@x.com');
  assert.deepEqual(hist[0].mudancas.map((m) => m.campo).sort(), ['cancelamento.horasGratuitas', 'comissao.avulso']);
  const pub = await corpo(await pedir('/casos/parametrosVigentes', { args: [] }));
  assert.equal(pub.resultado.valores.comissao.avulso, 0.18);
  const sim = await casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2' });
  assert.equal(sim.valores.comissao, Math.round(sim.valores.servico * 0.18));
  assert.equal(sim.politicaCancelamento.horasGratuitas, 48);
});

test('api: endereço só depois do aceite; escopo no pedido; conclusão contestada e decidida pela operação', { skip: pular }, async () => {
  const livre = (await casos.obterPerfil('d1')).proximosHorarios.at(-1);
  const pedido = { diaristaId: 'd1', data: livre.data, horaInicio: livre.inicio, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix',
    imovel: { tipo: 'apartamento', quartos: 2, banheiros: 1, animais: '' }, tarefas: ['Cozinha'], materiais: 'profissional', instrucoes: 'Interfone 210.' };
  const a = (await corpo(await pedir('/casos/solicitarReserva', { token: 'ana@x.com', args: [pedido] }))).resultado;
  assert.deepEqual([a.tarefas, a.materiais], [['Cozinha'], 'profissional']);
  const [local] = await executorPsql(BANCO).consultar('select endereco, instrucoes from diacerto.locais_atendimento where atendimento_id = $1', [a.id]);
  assert.equal(local.instrucoes, 'Interfone 210.');
  const painel = async () => (await corpo(await pedir('/casos/painelDiarista', { token: 'marlene@x.com', args: [] }))).resultado;
  const antes = await painel();
  assert.ok(antes.pendentes.some((x) => x.id === a.id && x.tarefas[0] === 'Cozinha'));
  assert.ok(!JSON.stringify(antes).includes('Interfone 210'), 'nada do local antes do aceite');
  const semTermos = await pedir('/casos/responderPedido', { token: 'marlene@x.com', args: [{ atendimentoId: a.id, aceitar: true }] });
  assert.equal(semTermos.status, 403, 'a profissional aceita os termos antes de aceitar pedidos');
  const { DOCUMENTOS_LEGAIS } = await import('../src/dominio/index.js');
  await pedir('/casos/registrarAceites', { token: 'marlene@x.com', args: [{ aceites: {
    'termos-profissional': DOCUMENTOS_LEGAIS['termos-profissional'].versao, privacidade: DOCUMENTOS_LEGAIS.privacidade.versao } }] });
  assert.equal((await pedir('/casos/responderPedido', { token: 'marlene@x.com', args: [{ atendimentoId: a.id, aceitar: true }] })).status, 200);
  const depois = await painel();
  assert.equal(depois.agendados.find((x) => x.id === a.id).local.instrucoes, 'Interfone 210.');

  await pedir('/casos/confirmarChegada', { token: 'marlene@x.com', args: [{ atendimentoId: a.id, codigo: a.codigoConfirmacao }] });
  const concluido = await corpo(await pedir('/casos/concluirAtendimento', { token: 'marlene@x.com', args: [{ atendimentoId: a.id }] }));
  assert.equal(concluido.resultado.repasse.status, 'aguardando');
  const pend = (await corpo(await pedir('/casos/conclusoesParaConfirmar', { token: 'ana@x.com', args: [{ clienteId: 'c2' }] }))).resultado;
  assert.ok(pend.some((x) => x.id === a.id));
  const contestou = await corpo(await pedir('/casos/contestarConclusao', { token: 'ana@x.com', args: [{ atendimentoId: a.id, tipo: 'qualidade', descricao: 'A cozinha ficou pela metade.' }] }));
  assert.equal(contestou.status, 200);
  const [oc] = await executorPsql(BANCO).consultar('select id, contestacao from diacerto.ocorrencias where atendimento_id = $1', [a.id]);
  assert.equal(oc.contestacao, true);
  const semDecisao = await corpo(await pedir('/casos/resolverOcorrencia', { token: 'op@x.com', args: [{ ocorrenciaId: oc.id, resolucao: 'Ouvidas as duas partes por telefone.' }] }));
  assert.equal(semDecisao.erro.codigo, 'REPASSE');
  const decidido = await corpo(await pedir('/casos/resolverOcorrencia', { token: 'op@x.com', args: [{ ocorrenciaId: oc.id, resolucao: 'Ouvidas as duas partes; serviço feito.', repasse: 'liberar' }] }));
  assert.equal(decidido.resultado.repasse, 'liberado');
  const [rep] = await executorPsql(BANCO).consultar('select repasse_status, repasse_origem from diacerto.atendimentos where id = $1', [a.id]);
  assert.deepEqual([rep.repasse_status, rep.repasse_origem], ['liberado', 'operacao']);
  const [cap] = await executorPsql(BANCO).consultar("select dados from diacerto.eventos where tipo = 'pagamento.captura' order by id desc limit 1");
  assert.equal(cap.dados.idempotencia, `repasse:${a.id}`);
});

test('postgres: medida, bloqueio e auditoria gravados; operação auditada pela API', { skip: pular }, async () => {
  const motivo = 'Três cancelamentos com menos de 24h em novembro, contra o item 5 dos termos.';
  const m = await corpo(await pedir('/casos/abrirMedida', { token: 'op@x.com', args: [{ pessoa: { tipo: 'diarista', id: 'd2' }, tipo: 'advertencia', motivo }] }));
  assert.equal(m.status, 200);
  assert.equal(m.resultado.abertaPor, 'op@x.com');
  const minhas = (await corpo(await pedir('/casos/minhasMedidas', { token: 'marlene@x.com', args: [] }))).resultado;
  assert.ok(!minhas.some((x) => x.id === m.resultado.id), 'a Marlene não vê a medida da Joana');
  const [aud] = await executorPsql(BANCO).consultar("select autor, acao, alvo from diacerto.auditoria where acao = 'abrirMedida' order by id desc limit 1");
  assert.deepEqual([aud.autor, aud.acao, aud.alvo], ['op@x.com', 'abrirMedida', 'd2']);
  await casos.bloquearCliente({ diaristaId: 'd1', clienteId: 'c2' });
  const busca = (await corpo(await pedir('/casos/buscarProfissionais', { token: 'ana@x.com', args: [{}] }))).resultado;
  assert.ok(busca.some((d) => d.id === 'd1'), 'o bloqueio é só do Carlos');
  await casos.desbloquearCliente({ diaristaId: 'd1', clienteId: 'c2' });
  const trilha = (await corpo(await pedir('/casos/listarAuditoria', { token: 'op@x.com', args: [{}] }))).resultado;
  assert.ok(trilha.length >= 1);
});

test('postgres: pedido LGPD gravado e respondido pela operação; recibo e extrato pela API', { skip: pular }, async () => {
  const s = await corpo(await pedir('/casos/solicitarDireito', { token: 'ana@x.com', args: [{ tipo: 'informacao', detalhes: 'Com quem vocês compartilham meus dados?', pessoa: { tipo: 'cliente', id: 'c2' } }] }));
  assert.equal(s.status, 200);
  assert.deepEqual(s.resultado.pessoa, { tipo: 'cliente', id: 'c1' });
  const r = await corpo(await pedir('/casos/responderSolicitacaoTitular', { token: 'op@x.com', args: [{ solicitacaoId: s.resultado.id, status: 'atendida', resposta: 'Só com o processador de pagamento e a profissional do atendimento.', autor: 'x' }] }));
  assert.equal(r.resultado.respondidaPor, 'op@x.com');
  const [linha] = await executorPsql(BANCO).consultar('select status, respondida_por from diacerto.solicitacoes_titular where id = $1', [s.resultado.id]);
  assert.deepEqual([linha.status, linha.respondida_por], ['atendida', 'op@x.com']);
  const rd = await corpo(await pedir('/casos/meusDadosCompletos', { token: 'ana@x.com', args: [{}] }));
  assert.equal(rd.status, 200, JSON.stringify(rd));
  const dados = rd.resultado;
  assert.equal(dados.titular.email, 'ana@x.com');
  const [rec] = (await corpo(await pedir('/casos/meusRecibos', { token: 'ana@x.com', args: [] }))).resultado;
  const recibo = (await corpo(await pedir('/casos/reciboDoAtendimento', { token: 'ana@x.com', args: [{ atendimentoId: rec.id }] }))).resultado;
  assert.ok(recibo.total > 0);
  const ext = (await corpo(await pedir('/casos/extratoDeRepasses', { token: 'marlene@x.com', args: [{ mes: '2026-11', diaristaId: 'd2' }] }))).resultado;
  assert.ok(ext.itens.length > 0);
});

test('postgres: mensagens gravadas, lidas e restritas às partes; orçamento do piloto fora do público', { skip: pular }, async () => {
  const [a] = await executorPsql(BANCO).consultar("select id from diacerto.atendimentos where cliente_id = 'c1' and diarista_id = 'd1' order by data desc limit 1");
  const env = await corpo(await pedir('/casos/enviarMensagem', { token: 'ana@x.com', args: [{ atendimentoId: a.id, texto: 'Pode ligar no 61 99999-0000', pessoa: { tipo: 'cliente', id: 'c2' } }] }));
  assert.equal(env.status, 200, JSON.stringify(env));
  assert.equal(env.resultado.contatoOculto, true);
  const nl = (await corpo(await pedir('/casos/mensagensNaoLidas', { token: 'marlene@x.com', args: [] }))).resultado;
  assert.equal(nl[a.id], 1);
  const conv = (await corpo(await pedir('/casos/mensagensDoAtendimento', { token: 'marlene@x.com', args: [{ atendimentoId: a.id }] }))).resultado;
  assert.equal(conv.mensagens.length, 1);
  const [linha] = await executorPsql(BANCO).consultar('select autor_id, contato_oculto, lida_em from diacerto.mensagens where atendimento_id = $1', [a.id]);
  assert.deepEqual([linha.autor_id, linha.contato_oculto, Boolean(linha.lida_em)], ['c1', true, true]);
  const pub = (await corpo(await pedir('/casos/parametrosVigentes', { args: [] }))).resultado;
  assert.equal('piloto' in pub.valores, false);
  const ind = (await corpo(await pedir('/casos/indicadoresDoPiloto', { token: 'op@x.com', args: [] }))).resultado;
  assert.ok(ind.indicadores.some((i) => i.id === 'perda'));
});
