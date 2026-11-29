// Abas "Dúvidas" e "Perguntas frequentes" da operação: registro das dúvidas recebidas fora do
// sistema e curadoria da base de respostas (rascunho → aprovada → aposentada).
import { html } from '../html.js';
import { erro } from '../componentes.js';
import { CATEGORIAS_DE_AJUDA, PUBLICOS_DE_AJUDA, SITUACOES_DE_RESPOSTA, CANAIS_DE_DUVIDA, PERFIS_DE_DUVIDA } from '../../dominio/index.js';

const opcoes = (lista, atual) => Object.entries(lista).map(([v, r]) => html`<option value="${v}" ${v === atual ? html`selected` : ''}>${r}</option>`);
const dia = (d) => new Date(d).toLocaleDateString('pt-BR');
const paraCampo = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const doCampo = (v, agora) => { const [a, m, d] = String(v).split('-').map(Number); const r = new Date(a, m - 1, d, agora.getHours(), agora.getMinutes()); return r > agora ? agora : r; };

/** Aba "Dúvidas": anotar cada pergunta recebida por WhatsApp, e-mail ou telefone, sem dados pessoais. */
export async function abaDuvidas(ctx) {
  const e = ctx.estado('duvidas-op', { dias: 30, erro: '', ok: '', categoria: 'como_funciona' });
  const [{ duvidas, resumo }, base] = await Promise.all([ctx.casos.duvidasRegistradas({ dias: e.dias }), ctx.casos.respostasDaBase()]);
  const aprovadas = base.filter((r) => r.situacao === 'aprovada');
  const perguntaDe = Object.fromEntries(base.map((r) => [r.id, r.pergunta]));
  const maisFrequentes = Object.entries(resumo.porCategoria).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      <form class="cartao pilha-curta" data-duvida-form>
        <h2 class="subtitulo">Registrar dúvida</h2>
        <p class="mudo mini">Reescreva a pergunta sem nome, telefone, endereço ou outro dado de quem perguntou. Telefones, e-mails e links de contato são ocultados automaticamente.</p>
        <div class="grade2">
          <label>Recebida em<input type="date" name="recebidaEm" value="${paraCampo(ctx.agora())}" max="${paraCampo(ctx.agora())}"></label>
          <label>Canal<select name="canal">${opcoes(CANAIS_DE_DUVIDA, 'whatsapp')}</select></label>
          <label>Quem perguntou<select name="perfil">${opcoes(PERFIS_DE_DUVIDA, 'cliente')}</select></label>
          <label>Categoria<select name="categoria">${opcoes(CATEGORIAS_DE_AJUDA, e.categoria)}</select></label>
        </div>
        <label>Dúvida<textarea name="pergunta" maxlength="500" required></textarea></label>
        <label>Resposta dada (opcional)<textarea name="resposta" maxlength="1000"></textarea></label>
        <div class="grade2">
          <label>Minutos gastos<input name="minutos" inputmode="numeric" value="5"></label>
          <label>Resposta da base usada<select name="respostaId"><option value="">Nenhuma (a base não cobre)</option>${aprovadas.map((r) => html`<option value="${r.id}">${r.pergunta}</option>`)}</select></label>
        </div>
        <button class="btn">Registrar</button>
      </form>
      <section class="cartao pilha-curta">
        <div class="entre"><h2 class="subtitulo">Resumo</h2>
          <select data-duvidas-dias aria-label="Período">${[[7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([v, r]) => html`<option value="${v}" ${v === e.dias ? html`selected` : ''}>${r}</option>`)}</select></div>
        <div class="grade2 pequeno">
          <span>Dúvidas: <strong>${resumo.total}</strong></span>
          <span>Minutos: <strong>${resumo.minutos}</strong> (média ${String(resumo.minutosMedios).replace('.', ',')})</span>
          <span>Sem resposta na base: <strong>${resumo.semRespostaNaBase}</strong></span>
          <span>WhatsApp: <strong>${resumo.porCanal.whatsapp ?? 0}</strong></span>
        </div>
        ${maisFrequentes.length ? html`<span class="mudo mini">Mais frequentes: ${maisFrequentes.map(([c, n]) => `${CATEGORIAS_DE_AJUDA[c]} (${n})`).join(', ')}.</span>` : ''}
        <span class="mudo mini">Dúvidas repetidas sem resposta na base são candidatas a nova pergunta frequente.</span>
      </section>
      <h2 class="subtitulo">Registradas</h2>
      ${duvidas.length ? duvidas.map((d) => html`
        <section class="cartao pilha-curta">
          <div class="entre"><strong class="pequeno">${CATEGORIAS_DE_AJUDA[d.categoria]}</strong><span class="etiqueta neutra">${CANAIS_DE_DUVIDA[d.canal]} · ${PERFIS_DE_DUVIDA[d.perfil]}</span></div>
          <span>${d.pergunta}</span>
          ${d.resposta ? html`<span class="mudo pequeno">Resposta: ${d.resposta}</span>` : ''}
          <span class="mudo mini">${dia(d.recebidaEm)} · ${d.minutos} min · ${d.respostaId ? `base: ${perguntaDe[d.respostaId] ?? d.respostaId}` : 'sem resposta na base'} · ${d.atendente}${d.contatoOculto ? ' · contato ocultado' : ''}</span>
        </section>`) : html`<p class="mudo pequeno">Nenhuma dúvida no período.</p>`}`,
    ligar(raiz) {
      raiz.querySelector('[data-duvidas-dias]')?.addEventListener('change', (ev) => { e.dias = Number(ev.target.value); ctx.redesenhar(); });
      raiz.querySelector('[data-duvida-form]')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        e.erro = ''; e.ok = ''; e.categoria = String(f.get('categoria'));
        try {
          const d = await ctx.casos.registrarDuvida({
            recebidaEm: doCampo(f.get('recebidaEm'), ctx.agora()), canal: f.get('canal'), perfil: f.get('perfil'), categoria: f.get('categoria'),
            pergunta: String(f.get('pergunta') ?? ''), resposta: String(f.get('resposta') ?? ''), minutos: Number(f.get('minutos')), respostaId: f.get('respostaId') || null,
          });
          e.ok = d.contatoOculto ? 'Dúvida registrada. Um contato foi ocultado do texto.' : 'Dúvida registrada.';
        } catch (falha) { e.erro = falha.message; }
        ctx.redesenhar();
      });
    },
  };
}

/** Aba "Perguntas frequentes": a base de respostas. Toda edição volta para rascunho. */
export async function abaPerguntasFrequentes(ctx) {
  const base = await ctx.casos.respostasDaBase();
  const e = ctx.estado('faq-op', { editar: null, erro: '', ok: '' });
  const emEdicao = e.editar === 'nova'
    ? { id: null, pergunta: '', variacoes: [], resposta: '', fonte: '', categoria: 'como_funciona', publico: 'todos', ordem: 100 }
    : base.find((r) => r.id === e.editar);
  const contar = (s) => base.filter((r) => r.situacao === s).length;
  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      <p class="mudo pequeno">A página de perguntas frequentes mostra só as respostas aprovadas. Toda edição volta para rascunho e precisa de nova aprovação. O chatbot, quando entrar, vai usar só esta base.</p>
      <div class="grade2 pequeno"><span>Aprovadas: <strong>${contar('aprovada')}</strong></span><span>Rascunhos: <strong>${contar('rascunho')}</strong></span></div>
      ${emEdicao ? html`
        <form class="cartao pilha-curta" data-faq-form>
          <h2 class="subtitulo">${emEdicao.id ? 'Editar resposta' : 'Nova resposta'}</h2>
          <label>Pergunta<input name="pergunta" maxlength="200" value="${emEdicao.pergunta}" required></label>
          <label>Outras formas de perguntar (uma por linha)<textarea name="variacoes" maxlength="2000">${emEdicao.variacoes.join('\n')}</textarea></label>
          <label>Resposta<textarea name="resposta" maxlength="2000" rows="6" required>${emEdicao.resposta}</textarea></label>
          <label>Fonte (regra, termo ou política)<input name="fonte" maxlength="200" value="${emEdicao.fonte}" required placeholder="Regras vigentes, seção 7"></label>
          <div class="grade2">
            <label>Categoria<select name="categoria">${opcoes(CATEGORIAS_DE_AJUDA, emEdicao.categoria)}</select></label>
            <label>Para quem<select name="publico">${opcoes(PUBLICOS_DE_AJUDA, emEdicao.publico)}</select></label>
            <label>Ordem<input name="ordem" inputmode="numeric" value="${emEdicao.ordem}"></label>
          </div>
          <div class="grade2"><button type="button" class="btn contorno-neutro" data-fechar-faq>Voltar</button><button class="btn">Salvar como rascunho</button></div>
        </form>` : html`<button type="button" class="btn" data-editar-faq="nova">Nova resposta</button>`}
      ${base.map((r) => html`
        <section class="cartao pilha-curta">
          <div class="entre"><strong class="pequeno">${r.pergunta}</strong><span class="etiqueta ${r.situacao === 'aprovada' ? '' : html`neutra`}">${SITUACOES_DE_RESPOSTA[r.situacao]}</span></div>
          <span class="mudo pequeno">${r.resposta}</span>
          <span class="mudo mini">${CATEGORIAS_DE_AJUDA[r.categoria]} · ${PUBLICOS_DE_AJUDA[r.publico]} · fonte: ${r.fonte} · versão ${r.versao}${r.aprovadaPor ? ` · aprovada por ${r.aprovadaPor}` : ''} · usada em ${r.duvidasAtendidas} ${r.duvidasAtendidas === 1 ? 'dúvida' : 'dúvidas'}</span>
          <div class="entre">
            <button type="button" class="link-forte" data-editar-faq="${r.id}">Editar</button>
            ${r.situacao === 'rascunho' ? html`<button type="button" class="link-forte" data-aprovar-faq="${r.id}">Aprovar</button>` : ''}
            ${r.situacao !== 'aposentada' ? html`<button type="button" class="link-forte" data-aposentar-faq="${r.id}">Aposentar</button>` : ''}
          </div>
        </section>`)}`,
    ligar(raiz) {
      const agir = async (fazer, ok) => { e.erro = ''; e.ok = ''; try { await fazer(); e.ok = ok; } catch (falha) { e.erro = falha.message; } ctx.redesenhar(); };
      raiz.querySelectorAll('[data-editar-faq]').forEach((b) => b.addEventListener('click', () => { e.editar = b.dataset.editarFaq; e.erro = ''; e.ok = ''; ctx.redesenhar(); }));
      raiz.querySelector('[data-fechar-faq]')?.addEventListener('click', () => { e.editar = null; ctx.redesenhar(); });
      raiz.querySelectorAll('[data-aprovar-faq]').forEach((b) => b.addEventListener('click', () => agir(() => ctx.casos.aprovarRespostaDeAjuda({ id: b.dataset.aprovarFaq }), 'Resposta aprovada: já aparece na página.')));
      raiz.querySelectorAll('[data-aposentar-faq]').forEach((b) => b.addEventListener('click', () => agir(() => ctx.casos.aposentarRespostaDeAjuda({ id: b.dataset.aposentarFaq }), 'Resposta aposentada: saiu da página.')));
      raiz.querySelector('[data-faq-form]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        agir(async () => {
          await ctx.casos.salvarRespostaDeAjuda({
            id: emEdicao.id, pergunta: String(f.get('pergunta') ?? ''), variacoes: String(f.get('variacoes') ?? ''), resposta: String(f.get('resposta') ?? ''),
            fonte: String(f.get('fonte') ?? ''), categoria: f.get('categoria'), publico: f.get('publico'), ordem: Number(f.get('ordem')),
          });
          e.editar = null;
        }, 'Resposta salva como rascunho. Aprove para publicar.');
      });
    },
  };
}
