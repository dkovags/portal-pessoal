// Indicação de profissionais: código, CPF, elegibilidade, qualificação, bônus único e contador.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { criarInfraestruturaPostgres } from '../src/infraestrutura/postgres/index.js';
import { normalizarCpf, elegibilidadeDaIndicada, progressoDaIndicacao, nomeDaIndicada, reais, PARAMETROS_PADRAO } from '../src/dominio/index.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';
import { comAuditoria } from '../src/aplicacao/auditoria.js';
import { TEXTOS_LEGAIS } from '../src/apresentacao/textos-legais.js';
import { DOCUMENTOS_LEGAIS } from '../src/dominio/index.js';
import { conexaoTeste, prepararBanco, executorPsql } from './postgres-local.js';

const HOJE = new Date(2026, 11, 1, 10);
const DIA = 864e5;
const CPF_A = '52998224725';
const CPF_B = '11144477735';
const tudoOk = { identidade: 'ok', certidao_pcdf: 'ok', certidao_pf: 'ok', referencia_1: 'ok', referencia_2: 'ok', conversa: 'ok' };
const REGRAS = PARAMETROS_PADRAO.indicacaoProfissional;
const montar = () => { const infra = criarInfraestruturaEmMemoria({ agora: HOJE }); return { infra, casos: criarCasosDeUso(infra) }; };

async function completar(casos, id, extra = {}) {
  await casos.atualizarCandidatura(id, { regioes: ['Asa Sul'], tarefas: ['Limpeza geral'], agenda: { diasDaSemana: [1, 2], inicio: 8, fim: 17 },
    precos: { diaria: reais(150), meiaDiaria: reais(80), transporte: 0, transportePorRegiao: {}, descontoPacote: 0 }, verificacao: tudoOk, ...extra });
  return casos.registrarAceiteDaConduta(id);
}

let n = 0;
async function atendimentoFeito(infra, { diaristaId, clienteId, nota = null, diasAtras = 0, contestado = false }) {
  const id = `ind-at-${++n}`;
  const quando = new Date(HOJE.getTime() - diasAtras * DIA);
  await infra.atendimentos.salvar({ id, clienteId, diaristaId, status: 'concluido', inicio: quando, concluidoEm: quando,
    repasse: contestado ? { status: 'em_analise' } : { status: 'liberado', decididoEm: quando },
    valores: { servico: reais(150), transporte: 0, comissao: reais(30), recebeDiarista: reais(120), taxaCliente: reais(15), cupom: 0, receitaPlataforma: reais(45), totalCliente: reais(165) } });
  if (nota !== null) await infra.avaliacoes.salvar({ atendimentoId: id, lado: 'cliente', nota }, { clienteId, diaristaId, publica: null });
  return id;
}

test('domínio: CPF confere os dígitos; elegibilidade pelo histórico do CPF', () => {
  assert.equal(normalizarCpf('529.982.247-25'), CPF_A);
  assert.throws(() => normalizarCpf('529.982.247-24'), { codigo: 'CPF' });
  assert.throws(() => normalizarCpf('111.111.111-11'), { codigo: 'CPF' });
  const base = { cpf: CPF_A, agora: HOJE, inatividadeDias: 365 };
  assert.equal(elegibilidadeDaIndicada({ ...base, perfisAnteriores: [] }).elegivel, true);
  assert.equal(elegibilidadeDaIndicada({ ...base, perfisAnteriores: [{ ultimaAtividade: new Date(HOJE.getTime() - 100 * DIA) }] }).elegivel, false);
  assert.equal(elegibilidadeDaIndicada({ ...base, perfisAnteriores: [{ ultimaAtividade: new Date(HOJE.getTime() - 400 * DIA) }] }).elegivel, true, 'inativa há mais de um ano volta a valer');
  assert.equal(elegibilidadeDaIndicada({ ...base, indicadoraCpf: CPF_A, perfisAnteriores: [] }).elegivel, false);
  assert.equal(nomeDaIndicada('Benedita Souza Lima'), 'Benedita L.');
});

test('domínio: qualificação exige atendimentos, clientes diferentes, média e nenhuma grave aberta contra ela', () => {
  const indicacao = { aprovadaEm: new Date(HOJE.getTime() - 30 * DIA), prazoAte: new Date(HOJE.getTime() + 30 * DIA) };
  const at = (id, clienteId, extra = {}) => ({ id, clienteId, status: 'concluido', concluidoEm: new Date(HOJE.getTime() - DIA), repasse: { status: 'liberado' }, ...extra });
  const atendimentos = [at('a1', 'c1'), at('a2', 'c2'), at('a3', 'c3'), at('a4', 'c1'), at('a5', 'c2'), at('a6', 'cx'),
    at('a7', 'c3', { repasse: { status: 'em_analise' } }), at('a8', 'c3', { concluidoEm: new Date(HOJE.getTime() - 60 * DIA) })];
  const clientes = { c1: { celular: '1' }, c2: { celular: '2' }, c3: { celular: '3' }, cx: { celular: '999' } };
  const base = { indicacao, atendimentos, clientes, celularesExcluidos: { 999: true }, regras: REGRAS };
  const ok = progressoDaIndicacao({ ...base, notas: { a1: 5, a2: 5, a3: 4 }, ocorrencias: [] });
  assert.deepEqual([ok.atendimentos, ok.clientesDistintos, ok.avaliacoes, ok.media, ok.cumpre, ok.servicosPrestados], [5, 3, 3, 4.7, true, 8]);
  assert.equal(progressoDaIndicacao({ ...base, notas: { a1: 5, a2: 4, a3: 4 }, ocorrencias: [] }).cumpre, false, 'média 4,3');
  assert.equal(progressoDaIndicacao({ ...base, notas: { a1: 5, a2: 5 }, ocorrencias: [] }).cumpre, false, 'só 2 avaliações');
  const grave = { atendimentoId: 'a2', gravidade: 'grave', abertoPor: 'cliente', abertaEm: new Date(HOJE.getTime() - DIA) };
  assert.equal(progressoDaIndicacao({ ...base, notas: { a1: 5, a2: 5, a3: 5 }, ocorrencias: [grave] }).cumpre, false);
  assert.equal(progressoDaIndicacao({ ...base, notas: { a1: 5, a2: 5, a3: 5 }, ocorrencias: [{ ...grave, abertoPor: 'diarista' }] }).cumpre, true,
    'pedido de ajuda dela mesma não tira o bônus');
});

test('indicação: código, cadastro, aprovação, qualificação e bônus pago uma vez, sem limite de indicações', async () => {
  const { casos, infra } = montar();
  const { codigo } = await casos.meuCodigoDeIndicacaoProfissional({ diaristaId: 'd1' });
  assert.match(codigo, /^[A-Z0-9]{4,12}$/);
  assert.equal((await casos.meuCodigoDeIndicacaoProfissional({ diaristaId: 'd1' })).codigo, codigo, 'o código não muda');
  await assert.rejects(casos.solicitarContato({ nome: 'Joana Prado', celular: '61977776666', regiao: 'Asa Sul', codigoIndicacao: 'NAOEXISTE' }), { codigo: 'CODIGO_INDICACAO' });

  // duas indicações pelo site e uma informada pela operação no cadastro
  const j = await casos.solicitarContato({ nome: 'Joana Prado', celular: '61977776666', regiao: 'Asa Sul', codigoIndicacao: codigo.toLowerCase() });
  const r = await casos.solicitarContato({ nome: 'Rita Alves', celular: '61977775555', regiao: 'Asa Sul', codigoIndicacao: codigo });
  await casos.atualizarCandidatura('k2', { codigoIndicacao: codigo, cpf: CPF_A, verificacao: tudoOk });
  await casos.registrarAceiteDaConduta('k2');
  let minhas = await casos.minhasIndicacoes({ diaristaId: 'd1' });
  assert.equal(minhas.resumo.indicacoes, 3);
  assert.ok(minhas.itens.every((i) => i.situacao === 'pendente'));

  // CPF obrigatório e sem cadastro duplicado em andamento
  await assert.rejects(casos.aprovarCandidatura(j.id), { codigo: 'PENDENCIAS' });
  await assert.rejects(casos.atualizarCandidatura(j.id, { cpf: CPF_A }), { codigo: 'CPF_EM_USO' });

  const { diarista: nova } = await casos.aprovarCandidatura('k2');
  await casos.reprovarCandidatura(r.id, 'Referências não confirmadas.');
  minhas = await casos.minhasIndicacoes({ diaristaId: 'd1' });
  const benedita = minhas.itens.find((i) => i.nome === 'Benedita L.');
  assert.equal(benedita.situacao, 'em_qualificacao');
  assert.equal(minhas.itens.find((i) => i.nome === 'Rita A.').situacao, 'nao_aprovada');

  // atendimentos: 4 válidos, 1 com cliente de mesmo celular que a indicada (não conta), 1 contestado (não conta)
  await infra.clientes.criar({ id: 'cx', nome: 'Parente', endereco: 'SQS 100', regiao: 'Asa Sul', celular: '61900000002' });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c1', nota: 5 });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c2', nota: 5 });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c3', nota: 4 });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c1' });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'cx', nota: 5 });
  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c2', contestado: true });
  minhas = await casos.minhasIndicacoes({ diaristaId: 'd1' });
  let b = minhas.itens.find((i) => i.nome === 'Benedita L.');
  assert.equal(b.situacao, 'em_qualificacao');
  assert.deepEqual([b.progresso.atendimentos, b.progresso.clientes, b.progresso.avaliacaoOk, b.servicosPrestados], [4, 3, true, 6]);
  assert.ok(!infra.pagamento.registro.some((x) => x.tipo === 'bonus'));

  await atendimentoFeito(infra, { diaristaId: nova.id, clienteId: 'c3' });
  minhas = await casos.minhasIndicacoes({ diaristaId: 'd1' });
  b = minhas.itens.find((i) => i.nome === 'Benedita L.');
  assert.equal(b.situacao, 'bonus_pago');
  assert.equal(minhas.resumo.totalBonus, REGRAS.bonus);
  assert.equal(minhas.resumo.servicosPrestados, 7);
  await casos.minhasIndicacoes({ diaristaId: 'd1' });
  await casos.indicacoesDeProfissionais();
  const bonus = infra.pagamento.registro.filter((x) => x.tipo === 'bonus');
  assert.equal(bonus.length, 1, 'bônus pago uma vez');
  assert.deepEqual([bonus[0].diaristaId, bonus[0].valor], ['d1', REGRAS.bonus]);
  assert.ok(infra.notificador.enviadas.some((m) => m.para === 'd1' && m.texto.includes('bônus')));

  // entra no extrato e no informe de quem indicou
  const mes = `${HOJE.getFullYear()}-${String(HOJE.getMonth() + 1).padStart(2, '0')}`;
  const extrato = await casos.extratoDeRepasses({ diaristaId: 'd1', mes });
  assert.ok(extrato.itens.some((l) => l.tipo === 'bonus_indicacao' && l.valor === REGRAS.bonus));
  assert.equal((await casos.informeAnualDaDiarista({ diaristaId: 'd1', ano: HOJE.getFullYear() })).bonusIndicacao, REGRAS.bonus);
});

test('indicação: CPF com perfil ativo não vale, prazo vencido encerra, retirar o código desfaz', async () => {
  const { casos, infra } = montar();
  const { codigo } = await casos.meuCodigoDeIndicacaoProfissional({ diaristaId: 'd1' });
  const { codigo: outro } = await casos.meuCodigoDeIndicacaoProfissional({ diaristaId: 'd2' });
  await casos.atualizarCandidatura('k2', { cpf: CPF_A, verificacao: tudoOk });
  await casos.registrarAceiteDaConduta('k2');
  await casos.aprovarCandidatura('k2');

  // mesma pessoa (CPF) volta indicada por outra profissional: o perfil dela está ativo
  const volta = await casos.iniciarCadastro({ nome: 'Benedita Souza Lima', celular: '61900000002' });
  await completar(casos, volta.id, { cpf: CPF_A, codigoIndicacao: outro });
  await casos.aprovarCandidatura(volta.id);
  const doOutro = await casos.minhasIndicacoes({ diaristaId: 'd2' });
  assert.equal(doOutro.itens[0].situacao, 'nao_elegivel');
  assert.match(doOutro.itens[0].motivo, /últimos 365 dias/);

  // indicação retirada antes da aprovação
  const t = await casos.solicitarContato({ nome: 'Teresa Gomes', celular: '61977774444', regiao: 'Asa Sul', codigoIndicacao: codigo });
  await casos.atualizarCandidatura(t.id, { codigoIndicacao: null });
  assert.equal((await infra.indicacoesProfissionais.porCandidatura(t.id)).situacao, 'nao_elegivel');

  // prazo vencido sem qualificação
  const s = await casos.iniciarCadastro({ nome: 'Sueli Costa', celular: '61977773333' });
  await completar(casos, s.id, { cpf: CPF_B, codigoIndicacao: codigo });
  await casos.aprovarCandidatura(s.id);
  const ind = await infra.indicacoesProfissionais.porCandidatura(s.id);
  assert.equal(ind.situacao, 'em_qualificacao');
  assert.equal(ind.regras.bonus, REGRAS.bonus, 'regras travadas na aprovação');
  await infra.indicacoesProfissionais.salvar({ ...ind, prazoAte: new Date(HOJE.getTime() - DIA) });
  const minhas = await casos.minhasIndicacoes({ diaristaId: 'd1' });
  assert.equal(minhas.itens.find((i) => i.nome === 'Sueli C.').situacao, 'expirada');
});

test('api: a profissional só vê as próprias indicações; o pedido de contato com código é público', async () => {
  const { infra } = montar();
  const diarista = { email: 'd@x.com', papel: 'diarista', diaristaId: 'd1' };
  assert.deepEqual(await autorizar('minhasIndicacoes', [{ diaristaId: 'd2' }], diarista, infra), [{ diaristaId: 'd1' }]);
  assert.deepEqual(await autorizar('meuCodigoDeIndicacaoProfissional', [{ diaristaId: 'd2' }], diarista, infra), [{ diaristaId: 'd1' }]);
  await assert.rejects(autorizar('indicacoesDeProfissionais', [], diarista, infra), { name: 'SemPermissao' });
  await assert.rejects(autorizar('minhasIndicacoes', [{}], { email: 'c@x.com', papel: 'cliente', clienteId: 'c1' }, infra), { name: 'SemPermissao' });
  const args = [{ nome: 'Ana', celular: '61999990000', codigoIndicacao: 'ABCD1234' }];
  assert.deepEqual(await autorizar('solicitarContato', args, null, infra), args);
});

test('operação registra o CPF de profissional já aprovada; a trilha não guarda o CPF inteiro', async () => {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  const casos = comAuditoria(criarCasosDeUso(infra), infra, 'op@x.com');
  await casos.atualizarCandidatura('k2', { cpf: CPF_A, verificacao: tudoOk });
  await casos.registrarAceiteDaConduta('k2');
  await casos.aprovarCandidatura('k2');
  const antiga = await casos.iniciarCadastro({ nome: 'Lurdes Pereira', celular: '61977772222' });
  await completar(casos, antiga.id, { cpf: CPF_B });
  await casos.aprovarCandidatura(antiga.id);
  await infra.candidaturas.salvar({ ...(await infra.candidaturas.obter(antiga.id)), cpf: null }); // cadastro anterior à regra
  await assert.rejects(casos.registrarCpfDaProfissional({ candidaturaId: antiga.id, cpf: CPF_A }), { codigo: 'CPF_EM_USO' });
  await assert.rejects(casos.registrarCpfDaProfissional({ candidaturaId: antiga.id, cpf: '123' }), { codigo: 'CPF' });
  await assert.rejects(casos.registrarCpfDaProfissional({ candidaturaId: 'k1', cpf: CPF_B }), { codigo: 'SITUACAO' });
  await casos.registrarCpfDaProfissional({ candidaturaId: antiga.id, cpf: '111.444.777-35' });
  assert.equal((await infra.candidaturas.obter(antiga.id)).cpf, CPF_B);
  const trilha = (await infra.auditoria.listar()).find((a) => a.acao === 'registrarCpfDaProfissional');
  assert.ok(trilha);
  assert.ok(!trilha.detalhes.includes('111.444') && !trilha.detalhes.includes(CPF_B) && trilha.detalhes.includes('***35'));
});

test('termos e privacidade trazem a regra da indicação e o CPF, em versão nova', () => {
  const termos = TEXTOS_LEGAIS['termos-profissional'];
  assert.equal(termos.versao, DOCUMENTOS_LEGAIS['termos-profissional'].versao);
  assert.equal(TEXTOS_LEGAIS.privacidade.versao, DOCUMENTOS_LEGAIS.privacidade.versao);
  const texto = termos.secoes.flatMap((s) => [s.titulo, ...s.paragrafos]).join(' ');
  for (const trecho of ['Indicação de outras profissionais', 'uma única vez', 'CPF', 'não passe ao DiaCerto os dados', 'Não há limite']) assert.ok(texto.includes(trecho), trecho);
  assert.deepEqual(termos.secoes.map((s) => Number(s.titulo.split('.')[0])), termos.secoes.map((_, i) => i + 1), 'seções numeradas em ordem');
  const priv = TEXTOS_LEGAIS.privacidade.secoes.flatMap((s) => s.paragrafos).join(' ');
  assert.ok(priv.includes('CPF') && priv.includes('indicação'));
});

test('migração 017 só acrescenta e cria as tabelas da indicação', () => {
  const sql = readFileSync(new URL('../banco/projeto-diacerto/017_indicacao_profissionais.sql', import.meta.url), 'utf8');
  assert.ok(!/\b(delete|drop|truncate|update)\b/i.test(sql));
  for (const t of ['codigos_indicacao_profissional', 'indicacoes_profissionais']) assert.ok(sql.includes(`create table if not exists diacerto.${t}`));
});

const pular = !conexaoTeste && 'defina DIACERTO_PG para rodar contra um Postgres local';
let pg;
before(() => {
  if (pular) return;
  prepararBanco('diacerto_teste_indicacao');
  const dep = criarInfraestruturaPostgres(executorPsql('diacerto_teste_indicacao'));
  pg = { dep, casos: criarCasosDeUso(dep) };
});

test('postgres: código, CPF e indicação gravados e lidos de volta', { skip: pular }, async () => {
  const { codigo } = await pg.casos.meuCodigoDeIndicacaoProfissional({ diaristaId: 'd1' });
  assert.equal((await pg.dep.codigosDeIndicacao.porCodigo(codigo)).diaristaId, 'd1');
  await pg.casos.atualizarCandidatura('k2', { cpf: CPF_A, codigoIndicacao: codigo, verificacao: { referencia_2: 'ok', conversa: 'ok' } });
  await pg.casos.registrarAceiteDaConduta('k2');
  const { candidatura } = await pg.casos.aprovarCandidatura('k2');
  const salva = await pg.dep.candidaturas.obter('k2');
  assert.deepEqual([salva.cpf, salva.codigoIndicacao, salva.indicadaPor], [CPF_A, codigo, 'd1']);
  assert.ok(salva.aprovadaEm instanceof Date);
  const ind = await pg.dep.indicacoesProfissionais.porCandidatura('k2');
  assert.equal(ind.situacao, 'em_qualificacao');
  assert.equal(ind.indicadaId, candidatura.diaristaId);
  assert.ok(ind.prazoAte instanceof Date);
  assert.equal(ind.regras.atendimentos, REGRAS.atendimentos);
  const minhas = await pg.casos.minhasIndicacoes({ diaristaId: 'd1' });
  assert.equal(minhas.resumo.indicacoes, 1);
  assert.equal(minhas.itens[0].nome, 'Benedita L.');
});
