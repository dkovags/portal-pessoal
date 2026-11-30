// Regiões preferenciais (até N, escolha da profissional) e os ajustes do painel pedidos no parecer de
// 29/11/2026: acolhimento de ocorrências graves, recompra com elegíveis, duplas sem nova reserva e faixas.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { criarInfraestruturaPostgres } from '../src/infraestrutura/postgres/index.js';
import {
  normalizarPreferenciais, coberturaPorRegiao, descreverFaixas, calcularIndicadores, novaOcorrencia, acolherOcorrencia,
  acompanharOcorrencia, pendenciaDoAcompanhamento, validarParametros, parteEditavel, PARAMETROS_PADRAO, SITUACOES,
} from '../src/dominio/index.js';
import { textoDasRegioes } from '../src/apresentacao/telas/perfil.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';
import { conexaoTeste, prepararBanco, executorPsql } from './postgres-local.js';

const HOJE = new Date(2026, 11, 1, 10);
const HORA = 36e5; const DIA = 24 * HORA;
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}

test('domínio: preferenciais só entre as regiões atendidas, sem repetir, até o máximo', () => {
  const atende = ['Asa Norte', 'Asa Sul', 'Noroeste', 'Lago Norte'];
  assert.deepEqual(normalizarPreferenciais(['Asa Sul', 'Asa Sul', 'Guará', 'Noroeste'], atende, 3), ['Asa Sul', 'Noroeste']);
  assert.throws(() => normalizarPreferenciais(atende, atende, 3), { codigo: 'PREFERENCIAIS' });
  assert.throws(() => normalizarPreferenciais(['Asa Norte', 'Asa Sul'], atende, 1), /no máximo 1 região preferencial/);
  assert.deepEqual(normalizarPreferenciais(undefined, atende, 3), []);
  assert.equal(PARAMETROS_PADRAO.regioes.preferenciaisMaximo, 3);
  const editaveis = parteEditavel(PARAMETROS_PADRAO);
  assert.throws(() => validarParametros({ ...editaveis, regioes: { preferenciaisMaximo: 9 } }), { codigo: 'PARAMETRO' });
  assert.equal(validarParametros({ ...editaveis, regioes: { preferenciaisMaximo: 2 } }).regioes.preferenciaisMaximo, 2);
});

test('domínio: cobertura por região separa principal (preferencial) de alternativa', () => {
  const c = coberturaPorRegiao([
    { id: 'a', nome: 'Ana', regioes: ['Asa Norte', 'Noroeste'], regioesPreferenciais: ['Asa Norte'] },
    { id: 'b', nome: 'Bia', regioes: ['Asa Norte', 'Lago Sul'], regioesPreferenciais: [] },
  ], ['Asa Norte', 'Noroeste', 'Lago Sul', 'Cruzeiro']);
  const por = Object.fromEntries(c.map((x) => [x.regiao, x]));
  assert.equal(por['Asa Norte'].situacao, 'principal_e_alternativa');
  assert.deepEqual(por['Asa Norte'].principais.map((d) => d.nome), ['Ana']);
  assert.deepEqual(por['Asa Norte'].alternativas.map((d) => d.nome), ['Bia']);
  assert.equal(por.Noroeste.situacao, 'so_alternativa'); // Ana atende, mas não prefere
  assert.equal(por['Lago Sul'].situacao, 'so_alternativa');
  assert.equal(por.Cruzeiro.situacao, 'sem_cobertura');
  assert.equal(coberturaPorRegiao([{ id: 'a', nome: 'Ana', regioes: ['Cruzeiro'], regioesPreferenciais: ['Cruzeiro'] }], ['Cruzeiro'])[0].situacao, 'so_principal');
});

test('profissional escolhe as preferenciais; a busca mostra primeiro quem prefere a região', async () => {
  const { casos, infra } = montar();
  const antes = await casos.buscarProfissionais({ regiao: 'Asa Norte', duracao: 'diaria' });
  const ultima = antes.at(-1).id;
  assert.ok(antes.length >= 2);
  const d = await infra.diaristas.obter(ultima);
  await casos.definirRegioesPreferenciais(ultima, ['Asa Norte', 'Guará']);
  assert.deepEqual((await infra.diaristas.obter(ultima)).regioesPreferenciais, ['Asa Norte'], 'região que não atende é ignorada');
  const depois = await casos.buscarProfissionais({ regiao: 'Asa Norte', duracao: 'diaria' });
  assert.equal(depois[0].id, ultima);
  assert.equal(depois[0].preferencial, true);
  assert.equal(depois.length, antes.length, 'ninguém sai da busca');
  const outra = d.regioes.find((r) => r !== 'Asa Norte');
  const naOutra = await casos.buscarProfissionais({ regiao: outra, duracao: 'diaria' });
  assert.equal(naOutra.find((p) => p.id === ultima).preferencial, false);
  const d1 = await infra.diaristas.obter('d1');
  await infra.diaristas.salvar({ ...d1, regioes: ['Asa Norte', 'Asa Sul', 'Noroeste', 'Lago Norte'] });
  await assert.rejects(casos.definirRegioesPreferenciais('d1', ['Asa Norte', 'Asa Sul', 'Noroeste', 'Lago Norte']), { codigo: 'PREFERENCIAIS' });
  const perfil = await casos.obterPerfil(ultima);
  assert.match(textoDasRegioes(perfil), /^Atende principalmente Asa Norte\. Também: /);
  assert.equal(textoDasRegioes({ regioes: ['Asa Sul'], regioesPreferenciais: [] }), 'Atende Asa Sul');
  const painel = await casos.painelDiarista(ultima);
  assert.equal(painel.preferenciaisMaximo, 3);
});

test('cadastro: preferenciais seguem as regiões marcadas e vão para a profissional aprovada', async () => {
  const { casos, infra } = montar();
  await casos.atualizarCandidatura('k2', { regioes: ['Asa Sul', 'Sudoeste', 'Cruzeiro'], regioesPreferenciais: ['Sudoeste', 'Lago Sul'] });
  assert.deepEqual((await infra.candidaturas.obter('k2')).regioesPreferenciais, ['Sudoeste']);
  await assert.rejects(casos.atualizarCandidatura('k2', { regioes: ['Asa Sul', 'Sudoeste', 'Cruzeiro', 'Noroeste'],
    regioesPreferenciais: ['Asa Sul', 'Sudoeste', 'Cruzeiro', 'Noroeste'] }), { codigo: 'PREFERENCIAIS' });
  await casos.atualizarCandidatura('k2', { regioes: ['Asa Sul', 'Cruzeiro'] });
  assert.ok(!(await infra.candidaturas.obter('k2')).regioesPreferenciais.includes('Sudoeste'), 'região desmarcada sai das preferenciais');
  await casos.atualizarCandidatura('k2', { regioesPreferenciais: ['Cruzeiro'], cpf: '52998224725', verificacao: { referencia_2: 'ok', conversa: 'ok' } });
  await casos.registrarAceiteDaConduta('k2');
  const { diarista } = await casos.aprovarCandidatura('k2');
  assert.deepEqual((await infra.diaristas.obter(diarista.id)).regioesPreferenciais, ['Cruzeiro']);
  const cobertura = await casos.coberturaDasRegioes();
  assert.ok(cobertura.find((c) => c.regiao === 'Cruzeiro').principais.some((d) => d.id === diarista.id));
});

test('api: a profissional só define as próprias preferenciais; o acompanhamento leva o e-mail de quem registrou', async () => {
  const [id, prefs] = await autorizar('definirRegioesPreferenciais', ['d9', ['Asa Norte']], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.equal(id, 'd1'); assert.deepEqual(prefs, ['Asa Norte']);
  await assert.rejects(autorizar('definirRegioesPreferenciais', ['d1', []], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {}), { name: 'SemPermissao' });
  await assert.rejects(autorizar('acolherOcorrencia', [{}], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {}), { name: 'SemPermissao' });
  const [p] = await autorizar('acolherOcorrencia', [{ ocorrenciaId: 'o1', por: 'outro@x.com' }], { email: 'op@x.com', papel: 'operacao' }, {});
  assert.equal(p.por, 'op@x.com');
});

test('domínio: ocorrência grave mede acolhimento e próxima ação, não a duração do caso', () => {
  const aberta = new Date(2026, 11, 1, 8);
  const o = novaOcorrencia({ id: 'x', atendimentoId: 'a1', tipo: 'acidente', gravidade: 'leve', abertoPor: 'diarista', descricao: 'Escorregou no banheiro e torceu o pé.', abertaEm: aberta });
  assert.equal(pendenciaDoAcompanhamento(o, new Date(aberta.getTime() + HORA), 2), null);
  assert.equal(pendenciaDoAcompanhamento(o, new Date(aberta.getTime() + 3 * HORA), 2), 'sem_acolhimento');
  assert.throws(() => acolherOcorrencia(o, { responsavel: 'Cristina', medidas: 'curto', proximaAcao: 'Ligar', prazo: new Date(aberta.getTime() + DIA), agora: aberta }), { codigo: 'MEDIDAS' });
  assert.throws(() => acolherOcorrencia(o, { responsavel: 'Cristina', medidas: 'Liguei para ela e orientei procurar a UPA.', proximaAcao: 'Ligar de novo', prazo: aberta, agora: aberta }), { codigo: 'PRAZO' });
  assert.throws(() => acompanharOcorrencia(o, { texto: 'Falei com a seguradora hoje.', proximaAcao: 'Enviar documentos', prazo: new Date(aberta.getTime() + DIA), agora: aberta }), { codigo: 'NAO_ACOLHIDA' });
  const acolhida = acolherOcorrencia(o, { responsavel: 'Cristina', medidas: 'Liguei para ela e orientei procurar a UPA.', proximaAcao: 'Ligar para saber do atendimento',
    prazo: new Date(aberta.getTime() + 6 * HORA), agora: new Date(aberta.getTime() + HORA), por: 'op@x.com' });
  assert.equal(acolhida.gravidade, 'grave');
  assert.equal(acolhida.acompanhamentos.length, 1);
  assert.equal(pendenciaDoAcompanhamento(acolhida, new Date(aberta.getTime() + 5 * HORA), 2), null);
  assert.equal(pendenciaDoAcompanhamento(acolhida, new Date(aberta.getTime() + 8 * HORA), 2), 'acao_vencida');
  const seguida = acompanharOcorrencia(acolhida, { texto: 'Atendida na UPA, afastada por 3 dias.', proximaAcao: 'Abrir aviso de sinistro',
    prazo: new Date(aberta.getTime() + 3 * DIA), agora: new Date(aberta.getTime() + 7 * HORA) });
  assert.equal(seguida.acompanhamentos.length, 2);
  assert.equal(pendenciaDoAcompanhamento(seguida, new Date(aberta.getTime() + 2 * DIA), 2), null, 'caso longo, mas acompanhado, não conta');
  assert.throws(() => acolherOcorrencia(acolhida, { responsavel: 'X', medidas: 'Outra vez, de novo.', proximaAcao: 'Nada', prazo: new Date(aberta.getTime() + DIA), agora: aberta }), { codigo: 'JA_ACOLHIDA' });
});

test('indicadores: faixas com fronteiras explícitas e três situações', () => {
  assert.equal(descreverFaixas(0.5, 0.3, true, 'percentual'), 'Seguir: 50% ou mais. Ajustar e reavaliar: de 30% até menos de 50%. Suspender: abaixo de 30%.');
  assert.equal(descreverFaixas(0.1, 0.2, false, 'percentual'), 'Seguir: até 10%. Ajustar e reavaliar: acima de 10% até 20%. Suspender: acima de 20%.');
  assert.equal(descreverFaixas(0, 0, false, 'numero'), 'Seguir: até 0. Suspender: acima de 0.');
  assert.equal(SITUACOES.amarelo, 'Ajustar e reavaliar');
  const at = (id, clienteId, diaristaId, dias, status = 'concluido') => ({ id, clienteId, diaristaId, status, inicio: new Date(HOJE.getTime() - dias * DIA),
    metodo: 'pix', valores: { totalCliente: 23500, receitaPlataforma: 5500, cupom: 0 } });
  // 3 elegíveis: c1 e c4 voltaram com a mesma, c2 com outra; c3 ainda sem 30 dias. Recompra = 100%
  const atendimentos = [at('1', 'c1', 'd1', 60), at('2', 'c1', 'd1', 50), at('3', 'c2', 'd1', 45), at('4', 'c2', 'd2', 35), at('5', 'c3', 'd1', 10),
    at('6', 'c4', 'd3', 90), at('7', 'c4', 'd3', 80)];
  const r = calcularIndicadores({ atendimentos, ocorrencias: [], agora: HOJE });
  const recompra = r.indicadores.find((i) => i.id === 'recompra');
  assert.deepEqual(recompra.detalhe, { elegiveis: 3, voltaram: 3, mesmaProfissional: 2, outraProfissional: 1, aguardando: 1 });
  assert.match(recompra.regra, /1 ainda sem 30 dias de observação/);
  assert.match(recompra.faixas, /^Seguir: 50% ou mais/);
  const semNova = r.indicadores.find((i) => i.id === 'semNovaReserva');
  assert.equal(semNova.rotulo, 'Duplas sem nova reserva');
  assert.match(semNova.regra, /não prova de contratação por fora/);
  assert.deepEqual(r.semNovaReserva.map((d) => `${d.clienteId}|${d.diaristaId}`).sort(), ['c1|d1', 'c4|d3']);
  // fronteiras: igual ao limite de seguir segue; igual ao de suspender fica em ajustar
  const p = { ...PARAMETROS_PADRAO, metasPiloto: { ...PARAMETROS_PADRAO.metasPiloto, recompraVerde: 1, recompraVermelho: 0.5 } };
  assert.equal(calcularIndicadores({ atendimentos, ocorrencias: [], agora: HOJE }, p).indicadores.find((i) => i.id === 'recompra').faixa, 'verde');
  const q = { ...PARAMETROS_PADRAO, metasPiloto: { ...PARAMETROS_PADRAO.metasPiloto, recompraVerde: 1.2, recompraVermelho: 1 } };
  assert.equal(calcularIndicadores({ atendimentos, ocorrencias: [], agora: HOJE }, q).indicadores.find((i) => i.id === 'recompra').faixa, 'amarelo');
});

test('operação: acolhe e acompanha a ocorrência grave; o indicador e a lista mostram a pendência', async () => {
  const { casos, infra } = montar();
  const o = await casos.registrarOcorrencia({ atendimentoId: 'a1', tipo: 'seguranca', gravidade: 'leve', abertoPor: 'diarista', descricao: 'O cliente fez comentários constrangedores.' });
  assert.ok(infra.notificador.enviadas.some((n) => n.para === 'operacao' && /Acolha agora/.test(n.texto)));
  const graves = async () => (await casos.indicadoresDoPiloto()).indicadores.find((i) => i.id === 'graves');
  assert.equal((await graves()).valor, 0);
  infra.relogio.agora = () => new Date(HOJE.getTime() + 3 * HORA);
  assert.equal((await graves()).valor, 1);
  assert.equal((await graves()).faixa, 'vermelho');
  assert.equal((await casos.listarOcorrencias({ status: 'aberta' })).find((x) => x.id === o.id).pendencia, 'sem_acolhimento');
  await casos.acolherOcorrencia({ ocorrenciaId: o.id, responsavel: 'Cristina', medidas: 'Liguei para a profissional; ela não volta a essa casa.',
    proximaAcao: 'Ouvir o cliente', prazo: new Date(HOJE.getTime() + DIA), por: 'op@x.com' });
  assert.equal((await graves()).valor, 0);
  infra.relogio.agora = () => new Date(HOJE.getTime() + 2 * DIA);
  assert.equal((await graves()).valor, 1, 'próxima ação vencida');
  await casos.acompanharOcorrencia({ ocorrenciaId: o.id, texto: 'Cliente ouvido; abri medida no regulamento.', proximaAcao: 'Decidir a medida', prazo: new Date(HOJE.getTime() + 6 * DIA) });
  assert.equal((await graves()).valor, 0);
  const salva = (await infra.ocorrencias.listar()).find((x) => x.id === o.id);
  assert.equal(salva.acompanhamentos.length, 2);
  assert.equal(salva.acompanhamentos[0].por, 'op@x.com');
});

const pular = !conexaoTeste && 'defina DIACERTO_PG para rodar contra um Postgres local';
let pg;
before(() => {
  if (pular) return;
  prepararBanco('diacerto_teste_preferenciais');
  const dep = criarInfraestruturaPostgres(executorPsql('diacerto_teste_preferenciais'));
  pg = { dep, casos: criarCasosDeUso(dep) };
});

test('postgres: preferenciais, cobertura e acompanhamento de ocorrência gravados', { skip: pular }, async () => {
  await pg.casos.definirRegioesPreferenciais('d1', ['Asa Norte']);
  assert.deepEqual((await pg.dep.diaristas.obter('d1')).regioesPreferenciais, ['Asa Norte']);
  assert.ok((await pg.casos.coberturaDasRegioes()).find((c) => c.regiao === 'Asa Norte').principais.some((d) => d.id === 'd1'));
  await pg.casos.atualizarCandidatura('k2', { regioesPreferenciais: ['Sudoeste'] });
  assert.deepEqual((await pg.dep.candidaturas.obter('k2')).regioesPreferenciais, ['Sudoeste']);
  const prazo = new Date(Date.now() + DIA);
  await pg.casos.acolherOcorrencia({ ocorrenciaId: 'o1', responsavel: 'Cristina', medidas: 'Falei com a cliente e pedi as fotos do vaso.', proximaAcao: 'Ouvir a profissional', prazo, por: 'op@x.com' });
  await pg.casos.acompanharOcorrencia({ ocorrenciaId: 'o1', texto: 'Profissional ouvida; confirma o acidente.', proximaAcao: 'Decidir o reembolso', prazo });
  const o = (await pg.dep.ocorrencias.listar()).find((x) => x.id === 'o1');
  assert.equal(o.responsavel, 'Cristina');
  assert.equal(o.acompanhamentos.length, 2);
  assert.equal(o.proximaAcao, 'Decidir o reembolso');
  assert.ok(o.acolhidaEm instanceof Date && o.proximaAcaoAte instanceof Date);
});
