// RF06: cupons controlados pela operação. RF10: indicação e aviso de agenda aberta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { novoCupom, validarUsoDoCupom, relatorioDoCupom, reais } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10);
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
const em = (infra, agora) => criarCasosDeUso({ ...infra, relogio: { agora: () => new Date(agora) } });
const livres = async (casos, id) => (await casos.obterPerfil(id)).proximosHorarios.map((h) => h.data);
const campanha = (extra = {}) => ({ codigo: 'VERAO', descricao: 'Verão', valor: reais(20), validoDe: new Date(2026, 10, 1), validoAte: new Date(2027, 0, 31),
  limitePorCliente: 1, orcamentoMensal: reais(40), ...extra });

test('domínio: validade, limite, primeiro atendimento e orçamento', () => {
  const c = novoCupom(campanha());
  assert.throws(() => novoCupom(campanha({ codigo: 'v r' })), { codigo: 'CUPOM' });
  assert.throws(() => novoCupom(campanha({ validoAte: new Date(2026, 9, 1) })), { codigo: 'CUPOM' });
  assert.throws(() => novoCupom(campanha({ orcamentoMensal: reais(10) })), { codigo: 'CUPOM' });
  const uso = (clienteId, status = 'concluido') => ({ clienteId, status, cupomCodigo: 'VERAO', inicio: HOJE, criadoEm: HOJE, valores: { cupom: reais(20), receitaPlataforma: reais(30) } });
  assert.equal(validarUsoDoCupom(c, { clienteId: 'c1', agora: HOJE, doCliente: [], todos: [] }), reais(20));
  assert.throws(() => validarUsoDoCupom(c, { clienteId: 'c1', agora: new Date(2027, 1, 1), doCliente: [], todos: [] }), /expirado/);
  assert.throws(() => validarUsoDoCupom(c, { clienteId: 'c1', agora: HOJE, doCliente: [uso('c1')], todos: [uso('c1')] }), /número de vezes/);
  assert.equal(validarUsoDoCupom(c, { clienteId: 'c1', agora: HOJE, doCliente: [uso('c1', 'recusado')], todos: [] }), reais(20), 'recusado devolve o uso');
  assert.throws(() => validarUsoDoCupom(c, { clienteId: 'c3', agora: HOJE, doCliente: [], todos: [uso('c1'), uso('c2')] }), /esgotou/);
  const novos = novoCupom(campanha({ apenasNovosClientes: true, orcamentoMensal: null }));
  assert.throws(() => validarUsoDoCupom(novos, { clienteId: 'c1', agora: HOJE, doCliente: [{ status: 'concluido' }], todos: [] }), /primeiro/);
  const r = relatorioDoCupom(c, [uso('c1'), { clienteId: 'c1', status: 'concluido', inicio: new Date(2026, 11, 20), valores: {} }, uso('c2')], HOJE);
  assert.deepEqual([r.usos, r.clientes, r.gasto, r.voltaram, r.taxaRetorno], [2, 2, reais(40), 1, 0.5]);
});

test('RF06: operação cria e edita a campanha; reserva respeita o limite e o relatório mostra o uso', async () => {
  const { casos } = montar();
  await casos.salvarCupom({ ...campanha(), novo: true });
  await assert.rejects(casos.salvarCupom({ ...campanha(), novo: true }), /Já existe/);
  const [dia] = await livres(casos, 'd3');
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd3', data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix', codigoCupom: 'verao' });
  assert.deepEqual([a.cupomCodigo, a.valores.cupom], ['VERAO', reais(20)]);
  await assert.rejects(casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2', codigoCupom: 'VERAO' }), /número de vezes/);
  const lista = await casos.listarCupons();
  assert.equal(lista.find((c) => c.codigo === 'VERAO').relatorio.usos, 1);
  await casos.salvarCupom({ ...campanha(), ativo: false, novo: false });
  assert.ok(!(await casos.cuponsVigentes()).some((c) => c.codigo === 'VERAO'));
  assert.ok((await casos.cuponsVigentes()).some((c) => c.codigo === 'LANCAMENTO'));
});

test('RF10: indicação dá desconto no primeiro atendimento e crédito a quem indicou depois da conclusão', async () => {
  const { casos, infra } = montar();
  const cod = await casos.minhaIndicacao({ clienteId: 'c1' });
  assert.match(cod.codigo, /^ANA\d{4}$/);
  assert.deepEqual(await casos.minhaIndicacao({ clienteId: 'c1' }), cod, 'sempre o mesmo código');
  await assert.rejects(casos.simularReserva({ diaristaId: 'd1', clienteId: 'c1', duracao: 'meiaDiaria', codigoCupom: cod.codigo }), /seu código/);
  await assert.rejects(casos.simularReserva({ diaristaId: 'd3', clienteId: 'c2', codigoCupom: cod.codigo }), /primeiro atendimento/);
  const nova = await casos.cadastrarCliente({ nome: 'Beatriz N.', endereco: 'SQN 312, Bloco [X], apto [Y]', regiao: 'Asa Norte' });
  await infra.clientes.salvar({ ...nova, imovel: { tipo: 'apartamento', quartos: 1, banheiros: 1, animais: '' } });
  const [dia] = await livres(casos, 'd3');
  const a = await casos.solicitarReserva({ clienteId: nova.id, diaristaId: 'd3', data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix', codigoCupom: cod.codigo });
  assert.equal(a.valores.cupom, reais(30));
  await casos.responderPedido({ atendimentoId: a.id, diaristaId: 'd3', aceitar: true });
  const noDia = em(infra, new Date(a.inicio.getTime() + 8 * 36e5));
  await noDia.confirmarChegada({ atendimentoId: a.id, codigo: a.codigoConfirmacao });
  await noDia.concluirAtendimento({ atendimentoId: a.id });
  assert.equal((await noDia.meusCupons({ clienteId: 'c1' })).usaveis.filter((c) => /indicação/.test(c.descricao)).length, 0, 'só depois de confirmado');
  await noDia.confirmarConclusao({ atendimentoId: a.id, clienteId: nova.id });
  const meus = await noDia.meusCupons({ clienteId: 'c1' });
  const credito = meus.usaveis.find((c) => c.descricao === 'Crédito por indicação');
  assert.equal(credito.valor, reais(30));
  assert.equal(meus.creditosRecebidos, 1);
  assert.match(infra.notificador.enviadas.at(-1).texto, new RegExp(credito.codigo));
  assert.ok(!(await noDia.meusCupons({ clienteId: 'c2' })).usaveis.some((c) => c.codigo === credito.codigo), 'crédito é pessoal');
});

test('RF10: aviso quando a profissional abre agenda, uma vez', async () => {
  const { casos, infra } = montar();
  await casos.avisarQuandoAbrir({ clienteId: 'c1', diaristaId: 'd2' });
  assert.equal((await casos.minhasDiaristas('c1')).find((x) => x.diarista.id === 'd2').avisoDeAgenda, true);
  await casos.definirDisponibilidade('d2', '2026-12-02', { inicio: 8, fim: 12 }); // já estava aberto: não avisa
  assert.ok(!infra.notificador.enviadas.some((m) => m.para === 'c1' && /abriu/.test(m.texto)));
  await casos.definirDisponibilidade('d2', '2026-12-03', { inicio: 8, fim: 12 });
  assert.equal(infra.notificador.enviadas.filter((m) => m.para === 'c1' && /abriu/.test(m.texto)).length, 1);
  await casos.definirDisponibilidade('d2', '2026-12-05', { inicio: 8, fim: 12 });
  assert.equal(infra.notificador.enviadas.filter((m) => m.para === 'c1' && /abriu/.test(m.texto)).length, 1, 'o aviso é único');
});

test('servidor: cupom do cliente é sempre o dele; campanhas vigentes são públicas; só a operação cria cupom', async () => {
  const ana = { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' };
  assert.deepEqual(await autorizar('meusCupons', [{ clienteId: 'c2' }], ana, {}), [{ clienteId: 'c1' }]);
  assert.deepEqual(await autorizar('cuponsVigentes', [], null, {}), []);
  await assert.rejects(autorizar('salvarCupom', [{}], ana, {}), { name: 'SemPermissao' });
});
