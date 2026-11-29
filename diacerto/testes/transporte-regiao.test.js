// Regiões do piloto (núcleo + Águas Claras) e transporte por região, sempre inteiro para a profissional.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { criarInfraestruturaPostgres } from '../src/infraestrutura/postgres/index.js';
import {
  REGIOES_PILOTO, REGIOES_NUCLEO, transporteParaRegiao, normalizarTransportePorRegiao, validarPrecosDaDiarista,
  calcularAtendimento, PARAMETROS_PADRAO, reais,
} from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';
import { conexaoTeste, prepararBanco, executorPsql } from './postgres-local.js';

const HOJE = new Date(2026, 11, 1, 10);
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
// d1 atende Asa Norte, Asa Sul e Noroeste; c1 mora na Asa Norte e c2 na Asa Sul
const PRECOS = { diaria: reais(200), meiaDiaria: reais(110), transporte: reais(20), descontoPacote: 0.1,
  transportePorRegiao: { 'Asa Sul': reais(35), 'Asa Norte': reais(20), 'Lago Sul': reais(90) } };

test('domínio: regiões do piloto incluem Cruzeiro e Águas Claras; Águas Claras fica fora do núcleo', () => {
  assert.ok(REGIOES_PILOTO.includes('Cruzeiro') && REGIOES_PILOTO.includes('Águas Claras'));
  assert.ok(!REGIOES_NUCLEO.includes('Águas Claras'));
  assert.ok(!REGIOES_PILOTO.includes('Guará'));
});

test('domínio: transporte da região, padrão quando não definido; comissão nunca incide', () => {
  const precos = { transporte: reais(20), transportePorRegiao: { 'Lago Sul': reais(40) } };
  assert.equal(transporteParaRegiao(precos, 'Lago Sul'), reais(40));
  assert.equal(transporteParaRegiao(precos, 'Asa Norte'), reais(20));
  assert.equal(transporteParaRegiao(precos), reais(20));
  assert.equal(transporteParaRegiao({ transporte: reais(20) }, 'Lago Sul'), reais(20));
  const v = calcularAtendimento({ servico: reais(200), transporte: reais(40), modalidade: 'avulso' }, PARAMETROS_PADRAO);
  assert.equal(v.comissao, reais(40)); // 20% de R$ 200, nada sobre o transporte
  assert.equal(v.recebeDiarista, reais(200) - reais(40) + reais(40));
  assert.deepEqual(normalizarTransportePorRegiao({ 'Asa Sul': 3500, 'Asa Norte': 2000, 'Lago Sul': 9000 }, ['Asa Norte', 'Asa Sul'], 2000), { 'Asa Sul': 3500 });
  assert.throws(() => validarPrecosDaDiarista({ ...PRECOS, transportePorRegiao: { Guará: 100 } }), { codigo: 'TRANSPORTE_REGIAO' });
  assert.throws(() => validarPrecosDaDiarista({ ...PRECOS, transportePorRegiao: { 'Asa Sul': -1 } }), { codigo: 'TRANSPORTE_NEGATIVO' });
});

test('preços: guarda só regiões atendidas e diferentes do padrão', async () => {
  const { casos, infra } = montar();
  await casos.atualizarPrecos('d1', PRECOS);
  assert.deepEqual((await infra.diaristas.obter('d1')).precos.transportePorRegiao, { 'Asa Sul': reais(35) });
});

test('cliente vê e paga o transporte da região do endereço dele (busca, perfil, reserva e pacote)', async () => {
  const { casos } = montar();
  await casos.atualizarPrecos('d1', PRECOS);
  const naAsaSul = await casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2', duracao: 'diaria' });
  const noNoroeste = await casos.simularReserva({ diaristaId: 'd1', clienteId: 'c3', duracao: 'diaria' }); // c3 mora no Noroeste: transporte padrão
  assert.equal(naAsaSul.valores.transporte, reais(35));
  assert.equal(noNoroeste.valores.transporte, reais(20));
  assert.equal(naAsaSul.valores.comissao, noNoroeste.valores.comissao, 'a comissão não muda com o transporte');
  assert.equal(naAsaSul.valores.recebeDiarista - noNoroeste.valores.recebeDiarista, reais(15));

  const perfil = await casos.obterPerfil('d1', 'diaria', { clienteId: 'c2' });
  assert.equal(perfil.avulso.transporte, reais(35));
  assert.equal(perfil.regiaoDoPreco, 'Asa Sul');
  assert.equal((await casos.obterPerfil('d1', 'diaria', { regiao: 'Asa Sul' })).avulso.transporte, reais(35));
  assert.equal((await casos.obterPerfil('d1')).avulso.transporte, reais(20));

  const busca = await casos.buscarProfissionais({ regiao: 'Asa Sul', duracao: 'diaria', clienteId: 'c2' });
  assert.equal(busca.find((p) => p.id === 'd1').totalAvulso, naAsaSul.valores.totalCliente);

  const [dia] = perfil.proximosHorarios.map((h) => h.data);
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd1', data: dia, horaInicio: 8, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' });
  assert.equal(a.valores.transporte, reais(35));

  const pacote = await casos.comprarPacote({ clienteId: 'c2', diaristaId: 'd1', duracao: 'meiaDiaria' });
  assert.equal(pacote.unitario.transporte, reais(35), 'o transporte fica travado no pacote');
  await casos.atualizarPrecos('d1', { ...PRECOS, transportePorRegiao: { 'Asa Sul': reais(50) } });
  const pelo = await casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2', duracao: 'meiaDiaria' });
  assert.equal(pelo.modalidade, 'pacote');
  assert.equal(pelo.valores.transporte, reais(35));
});

test('cadastro: transporte por região segue as regiões marcadas e vai para a profissional aprovada', async () => {
  const { casos, infra } = montar();
  await casos.atualizarCandidatura('k2', { precos: { diaria: reais(190), meiaDiaria: reais(105), transporte: reais(18), descontoPacote: 0.1,
    transportePorRegiao: { Sudoeste: reais(25), 'Lago Norte': reais(60) } } });
  assert.deepEqual((await infra.candidaturas.obter('k2')).precos.transportePorRegiao, { Sudoeste: reais(25) });
  await casos.atualizarCandidatura('k2', { regioes: ['Asa Sul'] });
  assert.deepEqual((await infra.candidaturas.obter('k2')).precos.transportePorRegiao, {}, 'região desmarcada sai do mapa');
});

test('api: cliente sempre vê o preço da própria região; diarista não escolhe cliente', async () => {
  const [, , onde] = await autorizar('obterPerfil', ['d1', 'diaria', { clienteId: 'c9', regiao: 'Lago Sul' }], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {});
  assert.deepEqual(onde, { clienteId: 'c1' });
  const [, , daDiarista] = await autorizar('obterPerfil', ['d1', 'diaria', { clienteId: 'c2', regiao: 'Asa Sul' }], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.deepEqual(daDiarista, { regiao: 'Asa Sul' });
});

const pular = !conexaoTeste && 'defina DIACERTO_PG para rodar contra um Postgres local';
let pg;
before(() => {
  if (pular) return;
  prepararBanco('diacerto_teste_transporte');
  const dep = criarInfraestruturaPostgres(executorPsql('diacerto_teste_transporte'));
  pg = { dep, casos: criarCasosDeUso(dep) };
});

test('postgres: transporte por região gravado e usado na simulação', { skip: pular }, async () => {
  await pg.casos.atualizarPrecos('d1', PRECOS);
  assert.deepEqual((await pg.dep.diaristas.obter('d1')).precos.transportePorRegiao, { 'Asa Sul': reais(35) });
  const sim = await pg.casos.simularReserva({ diaristaId: 'd1', clienteId: 'c2', duracao: 'diaria' });
  assert.equal(sim.valores.transporte, reais(35));
  await pg.casos.atualizarCandidatura('k2', { precos: { diaria: reais(190), meiaDiaria: reais(105), transporte: reais(18), descontoPacote: 0.1, transportePorRegiao: { Sudoeste: reais(25) } } });
  assert.deepEqual((await pg.dep.candidaturas.obter('k2')).precos.transportePorRegiao, { Sudoeste: reais(25) });
});
