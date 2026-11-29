// Perguntas frequentes, base de respostas (rascunho → aprovada → aposentada) e registro de dúvidas.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { comAuditoria } from '../src/aplicacao/auditoria.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { criarInfraestruturaPostgres } from '../src/infraestrutura/postgres/index.js';
import { salvarResposta, perguntasPublicadas, novaDuvida, resumoDasDuvidas, RESPOSTAS_INICIAIS, respostasIniciais } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';
import { conexaoTeste, prepararBanco, executorPsql } from './postgres-local.js';

const HOJE = new Date(2026, 11, 1, 10);
const DIA = 864e5;
const montar = () => { const infra = criarInfraestruturaEmMemoria({ agora: HOJE }); return { infra, casos: criarCasosDeUso(infra) }; };
const base = { pergunta: 'Posso levar meu cachorro?', resposta: 'Avise no pedido se houver animais em casa, para a profissional decidir.', fonte: 'Regras vigentes, seção 4', categoria: 'como_funciona', autor: 'op', agora: HOJE };

test('domínio: resposta exige fonte e categoria válida; edição volta a rascunho e sobe a versão', () => {
  assert.throws(() => salvarResposta(null, { ...base, id: 'x', fonte: '' }), { codigo: 'FONTE' });
  assert.throws(() => salvarResposta(null, { ...base, id: 'x', categoria: 'nada' }), { codigo: 'CATEGORIA' });
  assert.throws(() => salvarResposta(null, { ...base, id: 'x', resposta: 'curta' }), { codigo: 'RESPOSTA' });
  const r = salvarResposta(null, { ...base, id: 'x', variacoes: 'Tenho gato\n\n Tenho cachorro ' });
  assert.deepEqual(r.variacoes, ['Tenho gato', 'Tenho cachorro']);
  assert.equal(r.situacao, 'rascunho');
  const editada = salvarResposta({ ...r, situacao: 'aprovada', versao: 3 }, { ...base, id: 'x' });
  assert.equal(editada.situacao, 'rascunho');
  assert.equal(editada.versao, 4);
});

test('domínio: busca sem acento, por variações, e só nas aprovadas do público certo', () => {
  const todas = respostasIniciais(HOJE);
  assert.equal(todas.length, RESPOSTAS_INICIAIS.length);
  assert.ok(RESPOSTAS_INICIAIS.length >= 20);
  assert.equal(perguntasPublicadas(todas, { termo: 'REMARCAÇÃO remarcar' })[0].id, 'r08');
  assert.equal(perguntasPublicadas(todas, { termo: 'faltou' })[0].id, 'r09');
  assert.equal(perguntasPublicadas(todas, { termo: 'aguas claras' })[0].id, 'r12');
  const paraCliente = perguntasPublicadas(todas, { publico: 'cliente' });
  assert.ok(paraCliente.every((r) => r.publico !== 'profissional'));
  assert.ok(perguntasPublicadas(todas, { publico: 'profissional' }).some((r) => r.id === 'r18'));
  const comRascunho = todas.map((r) => (r.id === 'r08' ? { ...r, situacao: 'rascunho' } : r));
  assert.ok(!perguntasPublicadas(comRascunho, { termo: 'remarcar' }).some((r) => r.id === 'r08'));
  assert.deepEqual(perguntasPublicadas(todas, { termo: 'xilofone' }), []);
});

test('domínio: dúvida oculta contato, valida minutos e data; resumo conta o que a base não cobre', () => {
  const d = novaDuvida({ id: 'q', canal: 'whatsapp', perfil: 'cliente', categoria: 'preco', pergunta: 'Quanto custa? Me liga no 61 99999-1234', minutos: 4, atendente: 'op', agora: HOJE });
  assert.ok(!d.pergunta.includes('99999'));
  assert.equal(d.contatoOculto, true);
  assert.throws(() => novaDuvida({ ...d, pergunta: 'Pode ser?', minutos: 1.5, agora: HOJE }), { codigo: 'MINUTOS' });
  assert.throws(() => novaDuvida({ ...d, pergunta: 'Pode ser?', recebidaEm: new Date(HOJE.getTime() + DIA), agora: HOJE }), { codigo: 'DATA' });
  assert.throws(() => novaDuvida({ ...d, canal: 'pombo', agora: HOJE }), { codigo: 'CANAL' });
  const r = resumoDasDuvidas([d, { ...d, id: 'q2', categoria: 'preco', minutos: 6, respostaId: 'r05' }]);
  assert.deepEqual([r.total, r.minutos, r.minutosMedios, r.semRespostaNaBase, r.porCategoria.preco], [2, 10, 5, 1, 2]);
});

test('casos de uso: ciclo da base e registro de dúvida ligado a uma resposta', async () => {
  const { casos } = montar();
  assert.equal((await casos.perguntasFrequentes()).length, RESPOSTAS_INICIAIS.length);
  const nova = await casos.salvarRespostaDeAjuda({ ...base, autor: undefined, agora: undefined, por: 'op@x.com' });
  assert.ok(!(await casos.perguntasFrequentes({ termo: 'cachorro' })).length, 'rascunho não aparece');
  await casos.aprovarRespostaDeAjuda({ id: nova.id, por: 'op@x.com' });
  assert.equal((await casos.perguntasFrequentes({ termo: 'cachorro' }))[0].id, nova.id);
  await assert.rejects(casos.aprovarRespostaDeAjuda({ id: nova.id }), { codigo: 'SITUACAO' });
  await casos.salvarRespostaDeAjuda({ ...base, id: nova.id, autor: undefined, agora: undefined, resposta: 'Avise no pedido se houver animais; a profissional decide se aceita.' });
  assert.ok(!(await casos.perguntasFrequentes({ termo: 'cachorro' })).length, 'edição tira da página até aprovar de novo');
  await casos.aposentarRespostaDeAjuda({ id: 'r12' });
  assert.ok(!(await casos.perguntasFrequentes()).some((r) => r.id === 'r12'));

  await assert.rejects(casos.registrarDuvida({ canal: 'email', perfil: 'cliente', categoria: 'pacote', pergunta: 'Posso dividir o pacote?', respostaId: 'nao-existe' }), { codigo: 'NAO_ENCONTRADA' });
  await casos.registrarDuvida({ canal: 'email', perfil: 'cliente', categoria: 'pacote', pergunta: 'Posso dividir o pacote?', minutos: 3, respostaId: 'r10', por: 'op@x.com' });
  await casos.registrarDuvida({ canal: 'whatsapp', perfil: 'visitante', categoria: 'regioes', pergunta: 'Atende no Gama?', recebidaEm: new Date(HOJE.getTime() - 40 * DIA) });
  const { duvidas, resumo } = await casos.duvidasRegistradas({ dias: 30 });
  assert.equal(duvidas.length, 1);
  assert.equal(resumo.minutos, 3);
  assert.equal((await casos.duvidasRegistradas({ dias: 90 })).duvidas.length, 2);
  const daBase = await casos.respostasDaBase();
  assert.equal(daBase[0].situacao, 'rascunho');
  assert.equal(daBase.find((r) => r.id === 'r10').duvidasAtendidas, 1);
});

test('auditoria e permissões: operação assina; página é pública e só lê', async () => {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  const casos = comAuditoria(criarCasosDeUso(infra), infra, 'op@x.com');
  await casos.registrarDuvida({ canal: 'telefone', perfil: 'profissional', categoria: 'profissionais', pergunta: 'Quando cai o repasse?', por: 'op@x.com' });
  assert.ok((await infra.auditoria.listar()).some((a) => a.acao === 'registrarDuvida'));
  assert.deepEqual(await autorizar('perguntasFrequentes', [{ termo: 'pix' }], null, infra), [{ termo: 'pix' }]);
  const op = { email: 'op@x.com', papel: 'operacao' };
  assert.equal((await autorizar('registrarDuvida', [{ por: 'outra@x.com' }], op, infra))[0].por, 'op@x.com');
  assert.equal((await autorizar('aprovarRespostaDeAjuda', [{ id: 'r1', por: 'outra@x.com' }], op, infra))[0].por, 'op@x.com');
  await assert.rejects(autorizar('salvarRespostaDeAjuda', [{}], { email: 'c@x.com', papel: 'cliente', clienteId: 'c1' }, infra), { name: 'SemPermissao' });
  await assert.rejects(autorizar('duvidasRegistradas', [{}], { email: 'd@x.com', papel: 'diarista', diaristaId: 'd1' }, infra), { name: 'SemPermissao' });
});

test('migração 016 grava as mesmas respostas iniciais do domínio', () => {
  const sql = readFileSync(new URL('../banco/projeto-diacerto/016_perguntas_frequentes.sql', import.meta.url), 'utf8');
  for (const r of RESPOSTAS_INICIAIS) assert.ok(sql.includes(`('${r.id}', '${r.categoria}', '${r.publico}', '${r.pergunta.replace(/'/g, "''")}'`), r.id);
  assert.ok(!/delete|drop|truncate/i.test(sql));
});

const pular = !conexaoTeste && 'defina DIACERTO_PG para rodar contra um Postgres local';
let pg;
before(() => {
  if (pular) return;
  prepararBanco('diacerto_teste_ajuda');
  const dep = criarInfraestruturaPostgres(executorPsql('diacerto_teste_ajuda'));
  pg = { dep, casos: criarCasosDeUso(dep) };
});

test('postgres: base inicial, edição, aprovação e dúvidas gravadas', { skip: pular }, async () => {
  assert.equal((await pg.casos.perguntasFrequentes()).length, RESPOSTAS_INICIAIS.length);
  assert.equal((await pg.casos.perguntasFrequentes({ termo: 'remarcar' }))[0].id, 'r08');
  const r = await pg.casos.salvarRespostaDeAjuda({ id: 'r05', pergunta: 'Quanto custa?', variacoes: ['Qual o preço?'], resposta: 'Cada profissional define o próprio preço; o total aparece antes do pedido.', fonte: 'Regras vigentes, seção 3', categoria: 'preco', publico: 'cliente', por: 'op@x.com' });
  assert.equal(r.versao, 2);
  assert.ok(!(await pg.casos.perguntasFrequentes()).some((x) => x.id === 'r05'));
  await pg.casos.aprovarRespostaDeAjuda({ id: 'r05', por: 'op@x.com' });
  const salva = await pg.dep.respostasDeAjuda.obter('r05');
  assert.deepEqual([salva.situacao, salva.aprovadaPor, salva.variacoes], ['aprovada', 'op@x.com', ['Qual o preço?']]);
  assert.ok(salva.aprovadaEm instanceof Date);
  await pg.casos.registrarDuvida({ canal: 'whatsapp', perfil: 'cliente', categoria: 'preco', pergunta: 'Tem taxa? fulano@exemplo.com', minutos: 2, respostaId: 'r05', por: 'op@x.com' });
  const { duvidas, resumo } = await pg.casos.duvidasRegistradas();
  assert.equal(duvidas.length, 1);
  assert.ok(!duvidas[0].pergunta.includes('fulano@'));
  assert.equal(duvidas[0].contatoOculto, true);
  assert.equal(resumo.semRespostaNaBase, 0);
  assert.equal((await pg.casos.respostasDaBase()).find((x) => x.id === 'r05').duvidasAtendidas, 1);
});
