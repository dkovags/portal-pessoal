// RF08: agendamento recorrente. RF09: agenda semanal, folgas e pausa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { agendaEfetiva, validarAgendaSemanal, datasDaRecorrencia, novaRecorrencia } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10); // terça, 1º/12/2026
function montar(agora = HOJE) {
  const infra = criarInfraestruturaEmMemoria({ agora });
  return { infra, casos: criarCasosDeUso(infra) };
}
const em = (infra, agora) => criarCasosDeUso({ ...infra, relogio: { agora: () => new Date(agora) } });

test('domínio: semana padrão, dias avulsos, folgas e pausa', () => {
  const d = { agendaSemanal: { 1: { inicio: 8, fim: 17 } }, disponibilidade: { '2026-12-05': { inicio: 9, fim: 13 } }, folgas: ['2026-12-14'], pausadoAte: null };
  const a = agendaEfetiva(d, HOJE, 20);
  assert.deepEqual(Object.keys(a).sort(), ['2026-12-05', '2026-12-07', '2026-12-21']);
  assert.deepEqual(Object.keys(agendaEfetiva({ ...d, pausadoAte: '2026-12-10' }, HOJE, 20)).sort(), ['2026-12-21']);
  assert.throws(() => validarAgendaSemanal({ 2: { inicio: 6, fim: 12 } }), { codigo: 'FORA_DA_JANELA' });
  assert.throws(() => validarAgendaSemanal({ 2: { inicio: 8, fim: 10 } }), { codigo: 'AGENDA' });
  const r = novaRecorrencia({ id: 'r', clienteId: 'c', diaristaId: 'd', inicio: '2026-12-03', horaInicio: 8, duracao: 'diaria', frequencia: 'quinzenal', agora: HOJE });
  assert.deepEqual(datasDaRecorrencia(r, HOJE), ['2026-12-03', '2026-12-17']);
  assert.equal(r.diaDaSemana, 4);
});

test('RF09: a profissional define a semana, marca folga e pausa o perfil', async () => {
  const { casos, infra } = montar();
  await casos.definirAgendaSemanal('d2', { 2: { inicio: 8, fim: 12 }, 6: { inicio: 9, fim: 15 } });
  const datas = (await casos.obterPerfil('d2', 'meiaDiaria')).proximosHorarios.map((h) => h.data);
  assert.ok(datas.includes('2026-12-05') && datas.includes('2026-12-08'), 'sábado e terça da semana padrão');
  await casos.marcarFolga('d2', '2026-12-05', true);
  assert.ok(!(await casos.obterPerfil('d2', 'meiaDiaria')).proximosHorarios.some((h) => h.data === '2026-12-05'));
  await casos.marcarFolga('d2', '2026-12-05', false);
  assert.ok((await casos.obterPerfil('d2', 'meiaDiaria')).proximosHorarios.some((h) => h.data === '2026-12-05'));
  const p = await casos.pausarPerfil('d2', '2026-12-20');
  assert.equal(p.pausadoAte, '2026-12-20');
  assert.ok(!(await casos.buscarProfissionais({})).some((x) => x.id === 'd2'), 'pausada some da busca');
  await assert.rejects(casos.solicitarReserva({ clienteId: 'c1', diaristaId: 'd2', data: '2026-12-08', horaInicio: 8, duracao: 'meiaDiaria', modalidade: 'avulso', metodo: 'pix' }), { codigo: 'INDISPONIVEL' });
  await assert.rejects(casos.pausarPerfil('d2', '2027-06-01'), { codigo: 'PAUSA' });
  await casos.avisarQuandoAbrir({ clienteId: 'c1', diaristaId: 'd2' });
  await casos.pausarPerfil('d2', null);
  assert.ok((await casos.buscarProfissionais({})).some((x) => x.id === 'd2'));
  assert.equal(infra.notificador.enviadas.filter((m) => m.para === 'c1' && /abriu/.test(m.texto)).length, 1, 'retomar avisa quem pediu');
});

test('RF09: folga não fecha dia com pedido marcado', async () => {
  const { casos } = montar();
  const [dia] = (await casos.obterPerfil('d1')).proximosHorarios.map((h) => h.data);
  await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd1', data: dia, horaInicio: 8, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' });
  await assert.rejects(casos.marcarFolga('d1', dia, true), { codigo: 'OCUPADO' });
});

test('RF08: a série gera os pedidos das próximas semanas e pula a folga, com aviso', async () => {
  const { casos, infra } = montar();
  await casos.marcarFolga('d1', '2026-12-16', true); // quarta
  const { recorrencia, primeiro, gerados } = await casos.criarRecorrencia({ clienteId: 'c2', diaristaId: 'd1', data: '2026-12-02', horaInicio: 8,
    duracao: 'meiaDiaria', frequencia: 'semanal', metodo: 'pix', tarefas: ['Cozinha'], instrucoes: 'Interfone 308.' });
  assert.equal(primeiro.recorrenciaId, recorrencia.id);
  assert.deepEqual(gerados.map((a) => a.inicio.getDate()), [9, 23], 'até 28 dias à frente');
  assert.deepEqual(recorrencia.pulos.map((p) => p.data), ['2026-12-16']);
  assert.ok(infra.notificador.enviadas.some((m) => m.para === 'c2' && /16\/12\/2026/.test(m.texto)));
  assert.equal((await infra.locais.obter(gerados[0].id)).instrucoes, 'Interfone 308.');
  assert.deepEqual(gerados[0].tarefas, ['Cozinha']);
  const painel = await casos.painelDiarista('d1');
  assert.equal(painel.pendentes.filter((a) => a.serie === 'Toda semana').length, 3);
  const r = await casos.responderSerie({ recorrenciaId: recorrencia.id, diaristaId: 'd1', aceitar: true });
  assert.equal(r.respondidos, 3);
  // uma semana depois, a série chega a mais uma data
  const depois = em(infra, new Date(2026, 11, 8, 10));
  const [minha] = await depois.minhasRecorrencias({ clienteId: 'c2' });
  assert.ok(minha.proximos.some((p) => p.inicio.getDate() === 30), 'gerou 30/12');
  const fim = await depois.encerrarRecorrencia({ recorrenciaId: recorrencia.id, clienteId: 'c2' });
  assert.equal(fim.cancelados, 1, 'só o pedido novo, ainda não aceito');
  assert.deepEqual(await depois.minhasRecorrencias({ clienteId: 'c2' }), []);
});

test('RF08: série respeita o limite semanal da dupla', async () => {
  const { casos } = montar();
  await casos.solicitarReserva({ clienteId: 'c3', diaristaId: 'd1', data: '2026-12-08', horaInicio: 8, duracao: 'meiaDiaria', modalidade: 'avulso', metodo: 'pix' });
  await casos.solicitarReserva({ clienteId: 'c3', diaristaId: 'd1', data: '2026-12-10', horaInicio: 8, duracao: 'meiaDiaria', modalidade: 'avulso', metodo: 'pix' });
  const { recorrencia } = await casos.criarRecorrencia({ clienteId: 'c3', diaristaId: 'd1', data: '2026-12-02', horaInicio: 8, duracao: 'meiaDiaria', frequencia: 'semanal', metodo: 'pix' });
  assert.ok(recorrencia.pulos.some((p) => p.data === '2026-12-09'), 'semana com 2 atendimentos fica de fora');
});

test('servidor: cada um mexe só na própria agenda e na própria série', async () => {
  const m = { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' };
  assert.deepEqual(await autorizar('pausarPerfil', ['d2', '2026-12-20'], m, {}), ['d1', '2026-12-20']);
  const [r] = await autorizar('criarRecorrencia', [{ clienteId: 'c9' }], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, { aceites: null });
  assert.equal(r.clienteId, 'c1');
  const [s] = await autorizar('responderSerie', [{ recorrenciaId: 'r', diaristaId: 'd9', aceitar: true }], m, {});
  assert.equal(s.diaristaId, 'd1');
});
