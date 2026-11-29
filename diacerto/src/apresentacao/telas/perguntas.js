// Perguntas frequentes: só as respostas aprovadas da base, com busca sem acento.
import { html } from '../html.js';
import { cabecalho } from '../componentes.js';
import { CATEGORIAS_DE_AJUDA } from '../../dominio/index.js';

export async function telaPerguntas(ctx, rota) {
  const publico = rota.query.para === 'profissional' || ctx.sessao?.papel === 'diarista' ? 'profissional' : rota.query.para === 'cliente' || ctx.sessao?.papel === 'cliente' ? 'cliente' : null;
  const e = ctx.estado('perguntas', { termo: rota.query.q ?? '' });
  const lista = await ctx.casos.perguntasFrequentes({ termo: e.termo, publico });
  const voltar = ctx.sessao?.papel === 'diarista' ? '#/diarista' : '#/';
  const porCategoria = Object.keys(CATEGORIAS_DE_AJUDA).map((c) => [c, lista.filter((r) => r.categoria === c)]).filter(([, rs]) => rs.length);
  const ajudaDe = ctx.sessao?.papel === 'diarista' ? '#/ajuda?de=diarista' : '#/ajuda';
  return {
    html: html`
      ${cabecalho('Perguntas frequentes', voltar)}
      <form class="pilha-curta" data-busca-faq role="search">
        <label>Buscar<input name="termo" type="search" maxlength="100" value="${e.termo}" placeholder="Ex.: cancelar, pacote, regiões"></label>
      </form>
      ${lista.length === 0
        ? html`<p class="cartao mudo">Nenhuma resposta encontrada${e.termo ? html` para “${e.termo}”` : ''}. Fale com o suporte: WhatsApp [NÚMERO DE SUPORTE].</p>`
        : e.termo
          ? html`<section class="pilha-curta">${lista.map(item)}</section>`
          : porCategoria.map(([c, rs]) => html`<section class="pilha-curta"><h2 class="subtitulo">${CATEGORIAS_DE_AJUDA[c]}</h2>${rs.map(item)}</section>`)}
      <section class="cartao pilha-curta">
        <strong class="pequeno">Não encontrou?</strong>
        <span class="mudo mini">WhatsApp: [NÚMERO DE SUPORTE] · E-mail: [E-MAIL DE SUPORTE]</span>
        ${ctx.sessao?.papel === 'cliente' || ctx.sessao?.papel === 'diarista' ? html`<span class="mudo mini">Problema em um atendimento? <a href="${ajudaDe}">Pedir ajuda</a>.</span>` : ''}
      </section>`,
    ligar(raiz) {
      const form = raiz.querySelector('[data-busca-faq]');
      let espera;
      form?.addEventListener('submit', (ev) => { ev.preventDefault(); });
      form?.querySelector('input')?.addEventListener('input', (ev) => {
        clearTimeout(espera);
        espera = setTimeout(async () => {
          e.termo = ev.target.value;
          await ctx.redesenhar();
          const campo = document.querySelector('[data-busca-faq] input');
          if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
        }, 250);
      });
    },
  };
}

const item = (r) => html`
  <details class="cartao faq">
    <summary><strong>${r.pergunta}</strong></summary>
    <p>${r.resposta}</p>
  </details>`;
