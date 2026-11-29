// RF12: regulamento com direito de manifestação. RF13: bloqueio e reputação do cliente. RF15: auditoria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { comAuditoria } from '../src/aplicacao/auditoria.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { novaMedida, manifestar, decidir, restricaoVigente } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10);
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
const em = (infra, agora) => criarCasosDeUso({ ...infra, relogio: { agora: () => new Date(agora) } });
const MOTIVO = 'Três cancelamentos com menos de 24h em novembro, contra o item 5 dos termos.';

test('domínio: manifestação antes da decisão; efeito só depois de aplicada', () => {
  const m = novaMedida({ id: 'm', pessoa: { tipo: 'diarista', id: 'd1' }, tipo: 'suspensao', suspensaoDias: 7, motivo: MOTIVO, autor: 'op', agora: HOJE });
  assert.throws(() => novaMedida({ ...m, pessoa: m.pessoa, tipo: 'suspensao', suspensaoDias: 0, motivo: MOTIVO, autor: 'op', agora: HOJE }), { codigo: 'MEDIDA' });
  assert.throws(() => decidir(m, { decisao: 'aplicar', fundamentacao: 'x'.repeat(30), autor: 'op', agora: HOJE }), { codigo: 'PRAZO' });
  assert.equal(restricaoVigente([m], HOJE), null, 'aberta não restringe');
  const comVersao = manifestar(m, 'Tive problema de saúde comprovado.', HOJE);
  const aplicada = decidir(comVersao, { decisao: 'aplicar', fundamentacao: 'Atestado só cobre um dos três cancelamentos.', autor: 'op', agora: HOJE });
  assert.equal(restricaoVigente([aplicada], HOJE).tipo, 'suspensao');
  assert.equal(restricaoVigente([aplicada], new Date(2026, 11, 9)), null, 'suspensão acaba');
  const semResposta = decidir(m, { decisao: 'arquivar', fundamentacao: 'Sem manifestação; fatos não confirmados.', autor: 'op', agora: new Date(2026, 11, 7) });
  assert.equal(semResposta.status, 'arquivada');
  assert.throws(() => manifestar(m, 'Tarde demais para responder.', new Date(2026, 11, 7)), { codigo: 'PRAZO' });
});

test('RF12: suspensão aplicada tira a profissional da busca e impede aceitar; acaba sozinha', async () => {
  const { casos, infra } = montar();
  const m = await casos.abrirMedida({ pessoa: { tipo: 'diarista', id: 'd3' }, tipo: 'suspensao', suspensaoDias: 7, motivo: MOTIVO, autor: 'op@x.com' });
  assert.match(infra.notificador.enviadas.at(-1).texto, /contar a sua versão/);
  assert.ok((await casos.buscarProfissionais({})).some((d) => d.id === 'd3'), 'ainda não decidida');
  await casos.manifestarMedida({ medidaId: m.id, pessoa: { tipo: 'diarista', id: 'd3' }, texto: 'Tive problema de saúde comprovado.' });
  await assert.rejects(casos.manifestarMedida({ medidaId: m.id, pessoa: { tipo: 'diarista', id: 'd1' }, texto: 'Não sou eu, mas quero responder.' }), { codigo: 'NAO_ENCONTRADA' });
  await casos.decidirMedida({ medidaId: m.id, decisao: 'aplicar', fundamentacao: 'Atestado cobre só um dos três cancelamentos.', autor: 'op@x.com' });
  assert.ok(!(await casos.buscarProfissionais({})).some((d) => d.id === 'd3'));
  const [dia] = Object.keys((await infra.diaristas.obter('d3')).disponibilidade).sort();
  await assert.rejects(casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd3', data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' }), { codigo: 'INDISPONIVEL' });
  assert.equal((await casos.minhaRestricao({ pessoa: { tipo: 'diarista', id: 'd3' } })).tipo, 'suspensao');
  assert.ok((await em(infra, new Date(2026, 11, 9)).buscarProfissionais({})).some((d) => d.id === 'd3'));
});

test('RF12: cliente descredenciado não faz pedidos', async () => {
  const { casos, infra } = montar();
  const m = await casos.abrirMedida({ pessoa: { tipo: 'cliente', id: 'c2' }, tipo: 'descredenciamento', motivo: 'Assédio relatado por duas profissionais, confirmado pela operação.', autor: 'op@x.com' });
  await em(infra, new Date(2026, 11, 7)).decidirMedida({ medidaId: m.id, decisao: 'aplicar', fundamentacao: 'Sem manifestação no prazo; relatos coincidentes.', autor: 'op@x.com' });
  await assert.rejects(casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2' }).then(() => casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd1', data: '2026-12-08', horaInicio: 8, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' })), { codigo: 'CONTA_RESTRITA' });
});

test('RF13: bloqueio recusa o pedido pendente, esconde a profissional e não revela o motivo', async () => {
  const { casos } = montar();
  const painel = await casos.painelDiarista('d1');
  const pedido = painel.pendentes[0];
  assert.ok(pedido.clienteReputacao && 'media' in pedido.clienteReputacao && pedido.clienteReputacao.atendimentos >= 0);
  await assert.rejects(casos.bloquearCliente({ diaristaId: 'd2', clienteId: 'c9' }), { codigo: 'NAO_ENCONTRADO' }, 'só quem teve pedido');
  const r = await casos.bloquearCliente({ diaristaId: 'd1', clienteId: pedido.clienteId });
  assert.equal(r.bloqueado, true);
  assert.equal((await casos.painelDiarista('d1')).pendentes.filter((a) => a.clienteId === pedido.clienteId).length, 0);
  assert.ok(!(await casos.buscarProfissionais({ clienteId: pedido.clienteId })).some((d) => d.id === 'd1'));
  await assert.rejects(casos.solicitarReserva({ clienteId: pedido.clienteId, diaristaId: 'd1', data: '2026-12-08', horaInicio: 8, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' }), { message: 'A profissional não tem esse horário livre.' });
  assert.deepEqual((await casos.meusBloqueios('d1')).map((b) => b.clienteId), [pedido.clienteId]);
  await casos.desbloquearCliente({ diaristaId: 'd1', clienteId: pedido.clienteId });
  assert.ok((await casos.buscarProfissionais({ clienteId: pedido.clienteId })).some((d) => d.id === 'd1'));
});

test('RF13: reputação do cliente usa as notas das profissionais', async () => {
  const { casos, infra } = montar();
  await infra.avaliacoes.salvar({ atendimentoId: 'a1', lado: 'diarista', nota: 4, comentario: '', criadaEm: HOJE }, { clienteId: 'c2', diaristaId: 'd1', publica: null });
  await infra.avaliacoes.salvar({ atendimentoId: 'a2', lado: 'diarista', nota: 5, comentario: '', criadaEm: HOJE }, { clienteId: 'c2', diaristaId: 'd1', publica: null });
  const p = (await casos.painelDiarista('d1')).pendentes.find((a) => a.clienteId === 'c2');
  assert.deepEqual([p.clienteReputacao.media, p.clienteReputacao.avaliacoes], [4.5, 2]);
});

test('RF15: ações da operação ficam na trilha com autor e alvo; consultas não', async () => {
  const { casos, infra } = montar();
  const op = comAuditoria(casos, infra, 'op@x.com');
  await op.concederAcesso({ email: 'nova@x.com', papel: 'cliente', clienteId: 'c3' });
  await op.listarAtendimentosOperacao({ status: 'todos' });
  await assert.rejects(op.removerAcesso({ email: 'ninguem@x.com' }, 'op@x.com'));
  const trilha = await casos.listarAuditoria({});
  assert.equal(trilha.length, 1, 'só o que deu certo e mudou algo');
  assert.deepEqual([trilha[0].autor, trilha[0].acao, trilha[0].alvo, trilha[0].acaoNome], ['op@x.com', 'concederAcesso', 'nova@x.com', 'Concedeu acesso']);
});

test('servidor: medida é aberta e decidida em nome de quem está logado; manifestação é da própria pessoa', async () => {
  const op = { email: 'op@x.com', papel: 'operacao' };
  const [a] = await autorizar('abrirMedida', [{ autor: 'outra@x.com' }], op, {});
  assert.equal(a.autor, 'op@x.com');
  const [m] = await autorizar('manifestarMedida', [{ medidaId: 'x', texto: 't', pessoa: { tipo: 'diarista', id: 'd2' } }], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.deepEqual(m.pessoa, { tipo: 'diarista', id: 'd1' });
  const [b] = await autorizar('buscarProfissionais', [{ clienteId: 'c9' }], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {});
  assert.equal(b.clienteId, 'c1');
  await assert.rejects(autorizar('listarAuditoria', [{}], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {}), { name: 'SemPermissao' });
});
