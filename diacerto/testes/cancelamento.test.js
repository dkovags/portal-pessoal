// RF04: cancelamento pela profissional, falta dela e ausência do cliente. RF05: substituição.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { cancelarPelaDiarista, registrarFalta, registrarAusencia, substituicaoAberta, escopoParaSubstituta, reais } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10); // terça, 1º/12/2026
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
const em = (infra, agora) => criarCasosDeUso({ ...infra, relogio: { agora: () => new Date(agora) } });
const livres = async (casos, id) => (await casos.obterPerfil(id)).proximosHorarios.map((h) => h.data);

/** Pedido aceito de Carlos (c2) com a diarista indicada, no 1º dia livre dela. */
async function aceito(casos, diaristaId = 'd3', extra = {}) {
  const [dia] = await livres(casos, diaristaId);
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId, data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix', ...extra });
  return casos.responderPedido({ atendimentoId: a.id, diaristaId, aceitar: true });
}

test('domínio: quem pode cancelar ou registrar o não comparecimento, e quando', () => {
  const a = { status: 'aceito', inicio: new Date(2026, 11, 3, 10), valores: { recebeDiarista: reais(180), totalCliente: reais(235) } };
  assert.throws(() => cancelarPelaDiarista(a, HOJE, 'curto'), { codigo: 'MOTIVO' });
  assert.equal(cancelarPelaDiarista(a, HOJE, 'Problema de saúde na família').cancelamento.tardio, false);
  assert.equal(cancelarPelaDiarista(a, new Date(2026, 11, 2, 20), 'Problema de saúde na família').cancelamento.tardio, true);
  assert.throws(() => cancelarPelaDiarista(a, new Date(2026, 11, 3, 10, 5), 'Problema de saúde'), { codigo: 'NAO_CANCELAVEL' });
  assert.throws(() => registrarFalta(a, new Date(2026, 11, 3, 10, 30)), { codigo: 'CEDO' });
  assert.equal(registrarFalta(a, new Date(2026, 11, 3, 11, 5)).cancelamento.por, 'falta_diarista');
  assert.throws(() => registrarAusencia(a, new Date(2026, 11, 3, 10, 10)), { codigo: 'CEDO' });
  assert.equal(registrarAusencia(a, new Date(2026, 11, 3, 10, 40)).taxaCancelamento, reais(90));
  assert.throws(() => registrarAusencia({ ...a, status: 'em_andamento' }, new Date(2026, 11, 3, 11)), { codigo: 'NAO_PERMITIDO' });
  const c = cancelarPelaDiarista(a, HOJE, 'Problema de saúde na família');
  assert.equal(substituicaoAberta(c, HOJE), true);
  assert.equal(substituicaoAberta({ ...c, substituicaoRecusada: true }, HOJE), false);
  assert.equal(substituicaoAberta(c, new Date(2026, 11, 4)), false, 'depois do dia, não');
  const e = escopoParaSubstituta({ tarefas: ['Cozinha', 'Banheiros'], materiais: 'profissional' }, { tarefas: ['Banheiros'], levaMateriais: false });
  assert.deepEqual(e, { tarefas: ['Banheiros'], materiais: 'cliente', faltam: ['Cozinha'] });
});

test('RF04: a profissional cancela; o cliente recebe tudo de volta e o pedido fica registrado', async () => {
  const { casos, infra } = montar();
  const a = await aceito(casos);
  await assert.rejects(casos.cancelarPelaDiarista({ atendimentoId: a.id, diaristaId: 'd1', motivo: 'Não vou conseguir ir' }), { codigo: 'NAO_ENCONTRADO' });
  const c = await casos.cancelarPelaDiarista({ atendimentoId: a.id, diaristaId: 'd3', motivo: 'Problema de saúde na família' });
  assert.deepEqual([c.status, c.cancelamento.por, c.cancelamento.tardio], ['cancelado', 'diarista', false]);
  const estorno = infra.pagamento.registro.at(-1);
  assert.deepEqual([estorno.tipo, estorno.valor], ['estorno', a.valores.totalCliente]);
  assert.match(infra.notificador.enviadas.find((m) => m.para === 'c2' && /cancelou/.test(m.texto)).texto, /tudo de volta/);
});

test('RF04: falta da profissional vira reembolso integral e conta nos indicadores', async () => {
  const { casos, infra } = montar();
  const a = await aceito(casos);
  const tarde = em(infra, new Date(a.inicio.getTime() + 65 * 6e4));
  await assert.rejects(em(infra, a.inicio).registrarFaltaDaDiarista({ atendimentoId: a.id, clienteId: 'c2' }), { codigo: 'CEDO' });
  const c = await tarde.registrarFaltaDaDiarista({ atendimentoId: a.id, clienteId: 'c2' });
  assert.equal(c.cancelamento.por, 'falta_diarista');
  assert.equal(infra.pagamento.registro.at(-1).valor, a.valores.totalCliente);
  const falta = (await infra.ocorrencias.listar()).find((o) => o.atendimentoId === a.id);
  assert.deepEqual([falta.tipo, falta.status, falta.reembolso], ['falta_diarista', 'resolvida', a.valores.totalCliente]);
});

test('RF04: ausência do cliente paga a parte da profissional e devolve o resto', async () => {
  const { casos, infra } = montar();
  const a = await aceito(casos);
  const c = await em(infra, new Date(a.inicio.getTime() + 40 * 6e4)).registrarAusenciaDoCliente({ atendimentoId: a.id, diaristaId: 'd3' });
  assert.equal(c.taxaCancelamento, a.valores.recebeDiarista / 2); // 50% do valor dela
  const [, estorno, captura] = infra.pagamento.registro;
  assert.deepEqual([estorno.tipo, estorno.valor], ['estorno', a.valores.totalCliente - c.taxaCancelamento]);
  assert.deepEqual([captura.tipo, captura.repasseDiarista], ['captura', c.taxaCancelamento]);
  assert.equal((await em(infra, new Date(a.inicio.getTime() + 40 * 6e4)).substituicoesPendentes({ clienteId: 'c2' })).length, 0, 'ausência do cliente não abre substituição');
});

test('RF05: depois do cancelamento, o cliente escolhe a substituta e vira pedido novo', async () => {
  const { casos, infra } = montar();
  // Ana (Asa Norte), meia diária com a Marlene na quarta 2/12; a Joana tem a manhã livre nesse dia
  const a = await aceito(casos, 'd1', { clienteId: 'c1', data: '2026-12-02', horaInicio: 8, duracao: 'meiaDiaria', tarefas: ['Cozinha', 'Banheiros'], instrucoes: 'Interfone 210.' });
  await casos.cancelarPelaDiarista({ atendimentoId: a.id, diaristaId: 'd1', motivo: 'Problema de saúde na família' });
  const [pend] = await casos.substituicoesPendentes({ clienteId: 'c1' });
  assert.equal(pend.id, a.id);
  assert.deepEqual(pend.sugestoes.map((s) => s.id), ['d2']);
  const novo = await casos.pedirSubstituta({ atendimentoId: a.id, clienteId: 'c1', diaristaId: 'd2' });
  assert.deepEqual([novo.status, novo.diaristaId, novo.horaInicio, novo.duracao], ['solicitado', 'd2', 8, 'meiaDiaria']);
  assert.equal((await infra.locais.obter(novo.id)).instrucoes, 'Interfone 210.');
  assert.equal((await infra.atendimentos.obter(a.id)).substitutoId, novo.id);
  assert.deepEqual(await casos.substituicoesPendentes({ clienteId: 'c1' }), []);
  await assert.rejects(casos.pedirSubstituta({ atendimentoId: a.id, clienteId: 'c1', diaristaId: 'd2' }), { codigo: 'SEM_SUBSTITUICAO' });
});

test('RF05: o cliente pode dispensar a substituição', async () => {
  const { casos } = montar();
  const a = await aceito(casos);
  await casos.cancelarPelaDiarista({ atendimentoId: a.id, diaristaId: 'd3', motivo: 'Problema de saúde na família' });
  await casos.recusarSubstituicao({ atendimentoId: a.id, clienteId: 'c2' });
  assert.deepEqual(await casos.substituicoesPendentes({ clienteId: 'c2' }), []);
});

test('servidor: cada lado só registra pelo próprio perfil', async () => {
  const [p] = await autorizar('cancelarPelaDiarista', [{ atendimentoId: 'x', diaristaId: 'd9' }], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.equal(p.diaristaId, 'd1');
  const [q] = await autorizar('registrarFaltaDaDiarista', [{ atendimentoId: 'x', clienteId: 'c9' }], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {});
  assert.equal(q.clienteId, 'c1');
  await assert.rejects(autorizar('registrarAusenciaDoCliente', [{}], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {}), { name: 'SemPermissao' });
});
