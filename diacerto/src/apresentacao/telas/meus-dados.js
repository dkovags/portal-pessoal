import { html } from '../html.js';
import { cabecalho, erro } from '../componentes.js';
import { dataCurta, moeda } from '../formatos.js';
import { REGIOES_PILOTO, TIPOS_SOLICITACAO } from '../../dominio/index.js';

const dia = (d) => new Date(d).toLocaleDateString('pt-BR');
const STATUS = { aberta: 'Em análise', atendida: 'Atendido', negada: 'Negado' };

/** Baixa um arquivo gerado no navegador. */
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** #/meus-dados (RF16 e recibos do RF17): ver, baixar e corrigir dados; pedidos ao encarregado. */
export async function telaMeusDados(ctx) {
  const cliente = ctx.sessao.papel !== 'diarista';
  const pessoa = cliente ? { tipo: 'cliente', id: ctx.sessao.clienteId } : { tipo: 'diarista', id: ctx.sessao.diaristaId };
  const [dados, pedidos, recibos] = await Promise.all([
    cliente ? ctx.casos.meusDados({ clienteId: pessoa.id }) : null,
    ctx.casos.minhasSolicitacoes({ pessoa }),
    cliente ? ctx.casos.meusRecibos({ clienteId: pessoa.id }) : [],
  ]);
  const e = ctx.estado('meus-dados', { erro: '', ok: '', tipo: 'exclusao' });
  return {
    html: html`
      ${cabecalho('Meus dados', cliente ? '#/minhas' : '#/diarista')}
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      <section class="cartao pilha-curta">
        <h2 class="subtitulo">Tudo o que guardamos sobre você</h2>
        <span class="mudo mini">Cadastro, aceites, atendimentos${cliente ? ', endereços, pacotes, cupons' : ', agenda, avaliações'}, medidas e pedidos, num arquivo que você pode abrir ou levar para outro serviço.</span>
        <button type="button" class="btn contorno" data-baixar>Baixar meus dados</button>
      </section>
      ${cliente ? html`<form class="cartao pilha-curta" data-corrigir>
        <h2 class="subtitulo">Corrigir cadastro</h2>
        <label>Nome<input name="nome" value="${dados.nome}"></label>
        <label>Celular com DDD<input name="celular" inputmode="tel" value="${dados.celular ?? ''}"></label>
        <label>Endereço<input name="endereco" value="${dados.endereco}"></label>
        <label>Região<select name="regiao">${REGIOES_PILOTO.map((r) => html`<option ${r === dados.regiao ? html`selected` : ''}>${r}</option>`)}</select></label>
        <span class="mudo mini">O novo endereço vale também para os atendimentos que ainda não começaram.</span>
        <button class="btn contorno">Salvar</button>
      </form>` : html`<p class="cartao mudo pequeno">Para corrigir nome, documentos ou dados verificados no cadastro, faça um pedido abaixo: a operação confere antes de mudar.</p>`}
      ${recibos.length ? html`<section class="cartao pilha-curta">
        <h2 class="subtitulo">Recibos</h2>
        ${recibos.map((r) => html`<a class="entre pequeno" href="#/recibo/${r.id}"><span>${dataCurta(r.inicio)}${r.status === 'cancelado' ? ' · cancelamento' : ''}</span><span class="link-forte">Ver recibo</span></a>`)}
      </section>` : ''}
      <form class="cartao pilha-curta" data-pedido>
        <h2 class="subtitulo">Pedido sobre os seus dados</h2>
        <label>O que você quer<select name="tipo" data-tipo>${Object.entries(TIPOS_SOLICITACAO).map(([k, r]) => html`<option value="${k}" ${k === e.tipo ? html`selected` : ''}>${r}</option>`)}</select></label>
        <label>Detalhes${e.tipo === 'exclusao' ? ' (opcional)' : ''}<textarea name="detalhes" maxlength="1000"></textarea></label>
        ${e.tipo === 'exclusao' ? html`<span class="mudo mini">Excluímos nome, contato e endereço. Guardamos só o que a lei exige (registros de pagamento e de aceite), sem identificar você. Atendimentos em aberto e saldo de pacote precisam ser resolvidos antes.</span>` : ''}
        <span class="mudo mini">Resposta em até 15 dias, pelo app e pelo WhatsApp.</span>
        <button class="btn contorno">Enviar pedido</button>
      </form>
      ${pedidos.map((p) => html`<div class="cartao pilha-curta pequeno">
        <div class="entre"><strong>${TIPOS_SOLICITACAO[p.tipo]}</strong><span class="etiqueta ${p.status === 'aberta' ? '' : html`neutra`}">${STATUS[p.status]}</span></div>
        <span class="mudo mini">Pedido em ${dia(p.criadaEm)} · prazo ${dia(p.prazo)}</span>
        ${p.resposta ? html`<span>${p.resposta}</span>` : ''}
      </div>`)}`,
    ligar(raiz) {
      const agir = async (fn) => { e.erro = ''; e.ok = ''; try { await fn(); } catch (falha) { e.erro = falha.message; } ctx.redesenhar(); };
      raiz.querySelector('[data-baixar]').addEventListener('click', () => agir(async () => {
        const tudo = await ctx.casos.meusDadosCompletos({ pessoa });
        baixar(`diacerto-meus-dados-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(tudo, null, 2), 'application/json');
        e.ok = 'Arquivo gerado.';
      }));
      raiz.querySelector('[data-tipo]').addEventListener('change', (ev) => { e.tipo = ev.target.value; ctx.redesenhar(); });
      raiz.querySelector('[data-corrigir]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        agir(async () => {
          await ctx.casos.atualizarMeusDados({ clienteId: pessoa.id, nome: String(f.get('nome')), celular: String(f.get('celular') ?? ''), endereco: String(f.get('endereco')), regiao: String(f.get('regiao')) });
          e.ok = 'Cadastro atualizado.';
        });
      });
      raiz.querySelector('[data-pedido]').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        agir(async () => { await ctx.casos.solicitarDireito({ pessoa, tipo: String(f.get('tipo')), detalhes: String(f.get('detalhes') ?? '') }); e.ok = 'Pedido enviado.'; });
      });
    },
  };
}

/** #/recibo/<id>: recibo para imprimir ou salvar em PDF. */
export async function telaRecibo(ctx, rota) {
  const r = await ctx.casos.reciboDoAtendimento({ atendimentoId: rota.params[0], clienteId: ctx.sessao.clienteId });
  return {
    html: html`
      ${cabecalho('Recibo', '#/meus-dados')}
      <article class="cartao pilha-curta documento">
        <div class="entre"><strong>DiaCerto</strong><span class="mudo mini">Nº ${r.numero}</span></div>
        <span class="pequeno">Cliente: ${r.cliente}</span>
        <span class="pequeno">Profissional autônoma: ${r.profissional}</span>
        <span class="pequeno">Atendimento: ${dataCurta(r.data)}, ${r.horaInicio}h às ${r.horaFim}h${r.status === 'cancelado' ? ' (cancelado)' : ''}</span>
        <hr>
        ${r.itens.map((i) => html`<div class="entre pequeno"><span>${i.descricao}</span><span>${moeda(i.valor)}</span></div>`)}
        <div class="entre total"><span>Total</span><span>${moeda(r.total)}</span></div>
        <span class="mudo mini">${r.pagoNoPacote ? 'Pago na compra do pacote.' : `Pago por ${r.metodo === 'cartao' ? 'cartão' : 'Pix'}.`} Documento de controle; não substitui nota fiscal. A taxa de intermediação é faturada por [RAZÃO SOCIAL], CNPJ [CNPJ].</span>
      </article>
      <button type="button" class="btn contorno" data-imprimir>Imprimir ou salvar em PDF</button>`,
    ligar(raiz) { raiz.querySelector('[data-imprimir]').addEventListener('click', () => window.print()); },
  };
}

/** #/informe/<ano>: informe anual de rendimentos recebidos pela profissional. */
export async function telaInforme(ctx, rota) {
  const ano = Number(rota.params[0]) || ctx.agora().getFullYear();
  const inf = await ctx.casos.informeAnualDaDiarista({ diaristaId: ctx.sessao.diaristaId, ano });
  const NOMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return {
    html: html`
      ${cabecalho(`Informe ${ano}`, '#/diarista/recebimentos')}
      <article class="cartao pilha-curta documento">
        <strong>Valores recebidos pela plataforma DiaCerto em ${ano}</strong>
        <span class="pequeno">Profissional: ${inf.profissional}</span>
        ${inf.meses.filter((m) => m.recebido).map((m) => html`<div class="entre pequeno"><span>${NOMES[m.mes - 1]}/${ano} · ${m.atendimentos} atend.</span><span>${moeda(m.recebido)}</span></div>`)}
        <div class="entre total"><span>Total recebido</span><span>${moeda(inf.total)}</span></div>
        <span class="mudo mini">${inf.atendimentos} atendimentos. Comissão retida pela plataforma no ano: ${moeda(inf.comissaoPaga)}. Valores de transporte e de cancelamentos fora do prazo estão incluídos no total${inf.bonusIndicacao ? `, assim como ${moeda(inf.bonusIndicacao)} de bônus de indicação` : ''}. Use para a sua declaração e para a contribuição ao INSS; na dúvida, procure um contador.</span>
      </article>
      <button type="button" class="btn contorno" data-imprimir>Imprimir ou salvar em PDF</button>`,
    ligar(raiz) { raiz.querySelector('[data-imprimir]').addEventListener('click', () => window.print()); },
  };
}
