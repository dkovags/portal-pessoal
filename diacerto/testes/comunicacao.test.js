// RF18 (mensagens), RF19 (voz e inglês), RF20 (filtros da busca) e RF21 (acompanhamento do piloto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { ocultarContato, conversaAberta, filtrarBusca, acompanharPiloto, CONTATO_OCULTO, PARAMETROS_PADRAO, reais } from '../src/dominio/index.js';
import { textoDoPedido, reaisPorExtenso } from '../src/apresentacao/fala.js';
import { traduzir } from '../src/apresentacao/idioma/ingles.js';
import { autorizar } from '../src/apresentacao/api/permissoes.js';

const HOJE = new Date(2026, 11, 1, 10);
function montar() {
  const infra = criarInfraestruturaEmMemoria({ agora: HOJE });
  return { infra, casos: criarCasosDeUso(infra) };
}
const ana = { tipo: 'cliente', id: 'c1' };

test('domínio RF18: telefone, e-mail e links viram "[contato oculto]"', () => {
  for (const t of ['me chama no 61 99999-1234', 'whats (61)988887777', 'ana.r@gmail.com', 'wa.me/5561999991234', '+55 61 3333-4444', '6 1 9 9 9 9 9 1 2 3 4']) {
    assert.ok(ocultarContato(t).includes(CONTATO_OCULTO), t);
  }
  assert.equal(ocultarContato('Chego às 8h, apto 302, bloco B.'), 'Chego às 8h, apto 302, bloco B.');
  const a = { status: 'concluido', inicio: new Date(2026, 10, 20, 8), horaFim: 17 };
  assert.equal(conversaAberta(a, new Date(2026, 10, 27, 16)), true);
  assert.equal(conversaAberta(a, new Date(2026, 10, 27, 18)), false);
  assert.equal(conversaAberta({ ...a, status: 'recusado' }, new Date(2026, 10, 20)), false);
});

test('RF18: cliente e profissional conversam; contato oculto; não lidas; terceiros e operação', async () => {
  const { casos, infra } = montar();
  const [dia] = (await casos.obterPerfil('d3')).proximosHorarios.map((h) => h.data);
  const a = await casos.solicitarReserva({ clienteId: 'c2', diaristaId: 'd3', data: dia, horaInicio: 10, duracao: 'diaria', modalidade: 'avulso', metodo: 'pix' });
  const carlos = { tipo: 'cliente', id: 'c2' }; const rosa = { tipo: 'diarista', id: 'd3' };
  const m = await casos.enviarMensagem({ atendimentoId: a.id, pessoa: carlos, texto: 'Tem estacionamento. Meu número é 61 98888-1234.' });
  assert.equal(m.contatoOculto, true);
  assert.ok(!m.texto.includes('98888'));
  assert.deepEqual(await casos.mensagensNaoLidas({ pessoa: rosa }), { [a.id]: 1 });
  assert.ok(infra.notificador.enviadas.some((n) => n.para === 'd3' && !n.texto.includes('estacionamento')), 'o aviso não leva o conteúdo');
  const vista = await casos.mensagensDoAtendimento({ atendimentoId: a.id, pessoa: rosa });
  assert.equal(vista.com, 'Carlos M.');
  assert.equal(vista.mensagens[0].minha, false);
  assert.deepEqual(await casos.mensagensNaoLidas({ pessoa: rosa }), {});
  await casos.enviarMensagem({ atendimentoId: a.id, pessoa: rosa, texto: 'Combinado, obrigada!' });
  const doCliente = await casos.mensagensDoAtendimento({ atendimentoId: a.id, pessoa: carlos });
  assert.deepEqual(doCliente.mensagens.map((x) => [x.minha, x.lida]), [[true, true], [false, true]]);
  await assert.rejects(casos.mensagensDoAtendimento({ atendimentoId: a.id, pessoa: ana }), { codigo: 'NAO_ENCONTRADO' });
  await assert.rejects(casos.enviarMensagem({ atendimentoId: a.id, pessoa: carlos, texto: '   ' }), { codigo: 'MENSAGEM' });
  const op = await casos.mensagensParaOperacao({ atendimentoId: a.id });
  assert.deepEqual(op.map((x) => x.autor), ['cliente', 'diarista']);
  const dados = await casos.meusDadosCompletos({ pessoa: carlos });
  assert.equal(dados.mensagensQueEnviei.length, 1, 'no arquivo LGPD, só as que a pessoa escreveu');
});

test('RF18: conversa fechada 7 dias depois do atendimento', async () => {
  const { casos, infra } = montar();
  const antigo = (await infra.atendimentos.listarPorCliente('c1')).find((x) => x.status === 'concluido' && HOJE - x.inicio > 8 * 864e5);
  await assert.rejects(casos.enviarMensagem({ atendimentoId: antigo.id, pessoa: ana, texto: 'Oi' }), { codigo: 'CONVERSA_FECHADA' });
  assert.equal((await casos.mensagensDoAtendimento({ atendimentoId: antigo.id, pessoa: ana })).aberta, false);
});

test('RF20: filtros por tarefa, preço, avaliação e produtos; ordens', async () => {
  const { casos } = montar();
  const todas = await casos.buscarProfissionais({});
  assert.ok(todas.length >= 2);
  const comCozinha = await casos.buscarProfissionais({ regiao: undefined, tarefas: ['Cozinha'] });
  assert.ok(comCozinha.length && comCozinha.every((p) => p.tarefas.includes('Cozinha')));
  const baratas = await casos.buscarProfissionais({ regiao: undefined, ordem: 'preco' });
  assert.deepEqual(baratas.map((p) => p.totalAvulso), [...baratas.map((p) => p.totalAvulso)].sort((x, y) => x - y));
  const teto = baratas[0].totalAvulso;
  assert.ok((await casos.buscarProfissionais({ regiao: undefined, precoMax: teto })).every((p) => p.totalAvulso <= teto));
  assert.ok((await casos.buscarProfissionais({ regiao: undefined, notaMin: 4.5 })).every((p) => p.nota >= 4.5));
  await assert.rejects(casos.buscarProfissionais({ regiao: undefined, precoMax: -1 }), { codigo: 'FILTRO' });
  const lista = [{ nota: null, atendimentos: 0, totalAvulso: 100, tarefas: ['A'], verificada: true, levaMateriais: true },
    { nota: 4.9, atendimentos: 9, totalAvulso: 200, tarefas: ['A', 'B'], verificada: true, levaMateriais: false }];
  assert.equal(filtrarBusca(lista, { levaMateriais: true }).length, 1);
  assert.equal(filtrarBusca(lista, {})[0].nota, 4.9, 'relevância: verificada e com nota primeiro');
});

test('domínio RF21: perda acumulada x teto, custo por cliente e duplas no limite', () => {
  const agora = new Date(2026, 11, 1, 12);
  const at = (id, c, d, dia, status = 'concluido', cupom = 0) => ({ id, clienteId: c, diaristaId: d, status, inicio: new Date(2026, 10, dia, 8), metodo: 'pix',
    valores: { totalCliente: reais(235), receitaPlataforma: reais(55) - cupom, cupom } });
  // dupla c1/d1 duas vezes por semana nas 4 semanas fechadas de novembro (seg e qua)
  const ats = [3, 5, 10, 12, 17, 19, 24, 26].map((d, i) => at(`x${i}`, 'c1', 'd1', d));
  ats.push(at('y', 'c2', 'd2', 20, 'concluido', reais(30)));
  const margens = ats.map((a) => [a, reais(20)]);
  const p = { ...PARAMETROS_PADRAO, piloto: { tetoPerda: reais(5000), custoFixoMensal: reais(1000), divulgacaoMensal: reais(500) } };
  const r = acompanharPiloto({ atendimentos: ats, ocorrencias: [{ reembolso: reais(100) }], agora, margens }, p);
  assert.equal(r.resultado.meses, 1);
  assert.equal(r.resultado.resultado, 9 * reais(20) - reais(100) - reais(1500));
  assert.equal(r.perda.valor, reais(1420) / reais(5000));
  assert.equal(r.perda.faixa, 'verde');
  assert.equal(r.cac.valor, Math.round((reais(500) + reais(30)) / 2));
  assert.equal(r.cac.faixa, 'vermelho', 'margem de R$ 90 por cliente não cobre R$ 265');
  assert.equal(r.duplasNoLimite.valor, 1);
  assert.equal(r.pares[0].semanasNoLimite, 4);
});

test('RF21: indicadores com duplas nomeadas; orçamento do piloto só para a operação', async () => {
  const { casos } = montar();
  const r = await casos.indicadoresDoPiloto();
  assert.ok(['perda', 'cac', 'duplasNoLimite'].every((id) => r.indicadores.some((i) => i.id === id)));
  assert.ok(r.pares[0].cliente && r.pares[0].diarista);
  assert.equal('piloto' in (await casos.parametrosVigentes()).valores, false, 'público não vê o teto de perda');
  assert.equal((await casos.parametrosInternos()).valores.piloto.tetoPerda, PARAMETROS_PADRAO.piloto.tetoPerda);
  const { valores } = await casos.parametrosVigentes();
  const v = await casos.alterarParametros({ valores: { ...valores, comissao: { ...valores.comissao, avulso: 0.18 } }, motivo: 'Teste sem o orçamento na tela.', alteradoPor: 'op' });
  assert.equal(v.valores.piloto.tetoPerda, PARAMETROS_PADRAO.piloto.tetoPerda, 'tela antiga mantém o orçamento');
  await assert.rejects(autorizar('parametrosInternos', [], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {}), { name: 'SemPermissao' });
});

test('RF19: pedido falado sem endereço e textos em inglês', () => {
  const texto = textoDoPedido({ inicio: new Date(2026, 11, 5, 8), horaInicio: 8, horaFim: 17, clienteRegiao: 'Asa Sul', valores: { recebeDiarista: 19550 },
    modalidade: 'avulso', imovel: { tipo: 'apartamento', quartos: 2, banheiros: 1, animais: '' }, tarefas: ['Cozinha'], materiais: 'cliente', observacoes: 'Tem gato.' });
  assert.match(texto, /sábado, 5 de dezembro, das 8 às 17 horas/);
  assert.match(texto, /195 reais e 50 centavos/);
  assert.match(texto, /Recado do cliente: Tem gato\./);
  assert.equal(reaisPorExtenso(100), '1 real');
  assert.equal(traduzir('Encontrar profissional'), 'Find a cleaner');
  assert.equal(traduzir('  Minhas diaristas '), '  My cleaners ', 'mantém os espaços em volta');
  assert.equal(traduzir('3 profissionais disponíveis. Preço total por atendimento, já com o transporte até o seu endereço e a taxa.'), '3 cleaners available. Total price per visit, including transport to your address and fee.');
  assert.equal(traduzir('4,9 · 6 atendimentos · 12 anos'), '4.9 · 6 visits · 12 years');
  assert.equal(traduzir('sáb, 28 nov, 8h às 17h · Rosa C.'), 'Sat, Nov 28, 8:00–17:00 · Rosa C.');
  assert.equal(traduzir('Cancelamento gratuito até 24h antes. Depois disso, 50% do valor da profissional fica com ela e o restante volta para você.'),
    'Free cancellation up to 24h before. After that, 50% of the cleaner’s share stays with her and the rest comes back to you.');
  assert.equal(traduzir('Marlene S.'), 'Marlene S.', 'nomes ficam');
});

test('servidor: mensagens só de quem participa', async () => {
  const [p] = await autorizar('enviarMensagem', [{ atendimentoId: 'a1', texto: 'oi', pessoa: { tipo: 'cliente', id: 'c9' } }], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {});
  assert.deepEqual(p.pessoa, ana);
  const [d] = await autorizar('mensagensNaoLidas', [{ pessoa: ana }], { email: 'm@x.com', papel: 'diarista', diaristaId: 'd1' }, {});
  assert.deepEqual(d.pessoa, { tipo: 'diarista', id: 'd1' });
  await assert.rejects(autorizar('mensagensParaOperacao', [{}], { email: 'a@x.com', papel: 'cliente', clienteId: 'c1' }, {}), { name: 'SemPermissao' });
});
