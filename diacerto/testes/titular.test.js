// RF16: direitos do titular. RF17: recibos, extratos e receita da plataforma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { informeAnual, extratoDoMes, REMOVIDO, reais } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10);
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
const ana = { tipo: 'cliente', id: 'c1' };

test('RF16: o cliente vê e baixa tudo o que existe sobre ele', async () => {
  const { casos } = montar();
  await casos.concederAcesso({ email: 'ana@x.com', papel: 'cliente', clienteId: 'c1' });
  const d = await casos.meusDadosCompletos({ pessoa: ana });
  assert.equal(d.titular.email, 'ana@x.com');
  assert.equal(d.cadastro.nome, 'Ana R.');
  assert.ok(d.atendimentos.length > 0 && d.atendimentos.every((a) => a.clienteId === 'c1'));
  assert.ok(d.atendimentos[0].local, 'inclui o endereço de cada atendimento');
  assert.ok(Array.isArray(d.pacotes) && d.pacotes.length === 1);
  const m = await casos.meusDadosCompletos({ pessoa: { tipo: 'diarista', id: 'd1' } });
  assert.ok(m.atendimentos.every((a) => !('clienteId' in a) && !('codigoConfirmacao' in a)), 'dados de clientes ficam de fora');
});

test('RF16: correção do cadastro atualiza o endereço dos atendimentos que não começaram', async () => {
  const { casos, infra } = montar();
  const [dia] = (await casos.obterPerfil('d3')).proximosHorarios.map((h) => h.data);
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd3', data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix', instrucoes: 'Interfone.' });
  await assert.rejects(casos.atualizarMeusDados({ clienteId: 'c2', nome: 'Carlos M.', celular: '123', endereco: 'SQS 102, Bloco A, apto 1', regiao: 'Asa Sul' }), { codigo: 'CELULAR' });
  await casos.atualizarMeusDados({ clienteId: 'c2', nome: 'Carlos Moura', celular: '61 98888-1234', endereco: 'SQS 102, Bloco A, apto 1', regiao: 'Asa Sul' });
  assert.deepEqual(await infra.locais.obter(a.id), { endereco: 'SQS 102, Bloco A, apto 1', instrucoes: 'Interfone.' });
  assert.equal((await infra.clientes.obter('c2')).celular, '61988881234');
});

test('RF16: exclusão vira pedido com prazo; atendida, anonimiza e tira o acesso', async () => {
  const { casos, infra } = montar();
  await casos.concederAcesso({ email: 'paula@x.com', papel: 'cliente', clienteId: 'c3' });
  await assert.rejects(casos.solicitarDireito({ pessoa: ana, tipo: 'correcao', detalhes: 'x' }), { codigo: 'SOLICITACAO' });
  const s = await casos.solicitarDireito({ pessoa: { tipo: 'cliente', id: 'c3' }, tipo: 'exclusao', detalhes: '' });
  assert.equal(Math.round((s.prazo - HOJE) / 864e5), 15);
  const [lista] = await casos.listarSolicitacoesTitular({ status: 'aberta' });
  assert.deepEqual([lista.pessoaNome, lista.tipoNome], ['Paula T.', 'Exclusão dos meus dados']);
  const r = await casos.responderSolicitacaoTitular({ solicitacaoId: s.id, status: 'atendida', resposta: 'Dados removidos; guardamos só o exigido por lei.', anonimizar: true, autor: 'op@x.com' });
  assert.equal(r.respondidaPor, 'op@x.com');
  const c = await infra.clientes.obter('c3');
  assert.deepEqual([c.nome, c.endereco, c.celular], ['Cliente removido', REMOVIDO, null]);
  assert.equal(await infra.perfis.porEmail('paula@x.com'), null);
  const at = (await infra.atendimentos.listarPorCliente('c3'))[0];
  assert.equal((await infra.locais.obter(at.id)).endereco, REMOVIDO);
  assert.ok(at.valores.totalCliente > 0, 'os registros financeiros ficam');
});

test('RF16: exclusão espera os atendimentos em aberto e o saldo do pacote', async () => {
  const { casos } = montar();
  const s = await casos.solicitarDireito({ pessoa: ana, tipo: 'exclusao', detalhes: '' });
  await assert.rejects(casos.responderSolicitacaoTitular({ solicitacaoId: s.id, status: 'atendida', resposta: 'Dados removidos conforme pedido.', anonimizar: true, autor: 'op' }), { codigo: 'PENDENCIAS' });
  const n = await casos.responderSolicitacaoTitular({ solicitacaoId: s.id, status: 'negada', resposta: 'Há atendimento marcado; peça de novo depois dele.', autor: 'op' });
  assert.equal(n.status, 'negada');
});

test('RF17: recibo, extrato do mês, informe anual e receita da plataforma', async () => {
  const { casos } = montar();
  const [r] = await casos.meusRecibos({ clienteId: 'c1' });
  const recibo = await casos.reciboDoAtendimento({ atendimentoId: r.id, clienteId: 'c1' });
  assert.equal(recibo.itens.reduce((s, i) => s + i.valor, 0), recibo.total);
  await assert.rejects(casos.reciboDoAtendimento({ atendimentoId: r.id, clienteId: 'c2' }), { codigo: 'NAO_ENCONTRADO' });
  const pedidos = (await casos.minhasDiaristas('c2')).flatMap((x) => (x.proximo ? [x.proximo.id] : []));
  if (pedidos[0]) await assert.rejects(casos.reciboDoAtendimento({ atendimentoId: pedidos[0], clienteId: 'c2' }), { codigo: 'SEM_RECIBO' });
  const inf = await casos.informeAnualDaDiarista({ diaristaId: 'd1', ano: 2026 });
  assert.equal(inf.meses.reduce((s, m) => s + m.recebido, 0), inf.total);
  assert.ok(inf.atendimentos >= 1 && inf.comissaoPaga > 0);
  const nov = await casos.extratoDeRepasses({ diaristaId: 'd1', mes: '2026-11' });
  assert.equal(nov.itens.reduce((s, i) => s + i.valor, 0), nov.total);
  const rec = await casos.receitaDaPlataforma({ mes: '2026-11' });
  assert.equal(rec.itens.reduce((s, i) => s + i.receita, 0), rec.receita);
  assert.ok(rec.itens.length > 0);
});

test('domínio: taxa de cancelamento entra no extrato da profissional', () => {
  const ats = [{ id: 'x', status: 'cancelado', taxaCancelamento: reais(80), cancelamento: { em: new Date(2026, 10, 5) }, inicio: new Date(2026, 10, 6), valores: {} }];
  assert.equal(extratoDoMes(ats, '2026-11').total, reais(80));
  assert.equal(informeAnual(ats, 2026).atendimentos, 0);
});

test('servidor: cada um só vê os próprios dados e recibos; só a operação responde pedidos', async () => {
  const c = { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' };
  assert.deepEqual(await autorizar('meusDadosCompletos', [{ pessoa: { tipo: 'cliente', id: 'c2' } }], c, {}), [{ pessoa: ana }]);
  const [r] = await autorizar('reciboDoAtendimento', [{ atendimentoId: 'a1', clienteId: 'c2' }], c, {});
  assert.equal(r.clienteId, 'c1');
  const [e] = await autorizar('extratoDeRepasses', [{ mes: '2026-11', diaristaId: 'd2' }], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.equal(e.diaristaId, 'd1');
  await assert.rejects(autorizar('responderSolicitacaoTitular', [{}], c, {}), { name: 'SemPermissao' });
  const [o] = await autorizar('responderSolicitacaoTitular', [{ autor: 'x' }], { email: 'op@x.com', papel: 'operacao' }, {});
  assert.equal(o.autor, 'op@x.com');
});
