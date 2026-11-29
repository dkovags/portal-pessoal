import { html } from '../html.js';
import { cabecalho, avatar, CORES } from '../componentes.js';
import { moeda, nota, dataCurta } from '../formatos.js';
import { chaveDia } from '../../aplicacao/datas.js';
import { TAREFAS_CATALOGO, ORDENS_DA_BUSCA, NOTAS_MINIMAS, REGIOES_PILOTO } from '../../dominio/index.js';

const DURACOES = [['todas', 'Todas'], ['meiaDiaria', '4 horas'], ['diaria', '8 horas']];

export async function telaBusca(ctx, rota) {
  const q = rota.query;
  const regiao = q.regiao ?? REGIOES_PILOTO[0];
  const duracao = q.duracao ?? 'todas';
  const data = q.data ?? '';
  // RF20: filtros extras (tarefas, preço, nota, produtos) e ordem
  const extra = { tarefas: q.tarefas ?? '', precoMax: q.precoMax ?? '', notaMin: q.notaMin ?? '', levaMateriais: q.levaMateriais ?? '', ordem: q.ordem ?? 'relevancia' };
  const tarefas = extra.tarefas ? extra.tarefas.split(',') : [];
  const lista = await ctx.casos.buscarProfissionais({ regiao, data: data || undefined, duracao, clienteId: ctx.sessao.clienteId,
    tarefas, precoMax: extra.precoMax ? Number(extra.precoMax) * 100 : undefined, notaMin: extra.notaMin || undefined,
    levaMateriais: extra.levaMateriais === 'sim', ordem: extra.ordem });
  const ativos = tarefas.length + (extra.precoMax ? 1 : 0) + (extra.notaMin ? 1 : 0) + (extra.levaMateriais ? 1 : 0);
  const hoje = ctx.agora();
  const dias = Array.from({ length: 14 }, (_, i) => { const d = new Date(hoje); d.setDate(d.getDate() + i + 1); return chaveDia(d); });
  const montar = (mudanca) => '#/busca?' + new URLSearchParams(Object.fromEntries(Object.entries({ regiao, duracao, data, ...extra, ...mudanca }).filter(([, v]) => v !== '' && v !== null && v !== undefined))).toString();

  return {
    html: html`
      ${cabecalho('Encontrar profissional', '#/')}
      <form class="grade2" data-filtros>
        <label>Data
          <select name="data"><option value="">Qualquer dia</option>
            ${dias.map((d) => html`<option value="${d}" ${d === data ? html`selected` : ''}>${dataCurta(d)}</option>`)}
          </select></label>
        <label>Região
          <select name="regiao">${REGIOES_PILOTO.map((r) => html`<option ${r === regiao ? html`selected` : ''}>${r}</option>`)}</select></label>
      </form>
      <nav class="chips" aria-label="Duração">
        ${DURACOES.map(([id, rotulo]) => html`<a class="chip ${id === duracao ? html`ativo` : ''}" href="${montar({ duracao: id })}">${rotulo}</a>`)}
      </nav>
      <details class="cartao pilha-curta" ${ativos ? html`open` : ''}><summary class="pequeno"><strong>Mais filtros${ativos ? ` (${ativos})` : ''}</strong></summary>
        <form class="pilha-curta" data-mais-filtros>
          <fieldset class="pilha-curta"><legend class="rotulo">Precisa que ela faça</legend>
            <div class="chips">${TAREFAS_CATALOGO.map((t) => html`<label class="chip-check"><input type="checkbox" name="tarefas" value="${t}" ${tarefas.includes(t) ? html`checked` : ''}><span>${t}</span></label>`)}</div>
          </fieldset>
          <div class="grade2">
            <label>Até (R$, total)<input name="precoMax" inputmode="numeric" value="${extra.precoMax}" placeholder="Sem limite"></label>
            <label>Avaliação<select name="notaMin"><option value="">Qualquer</option>${NOTAS_MINIMAS.map((n) => html`<option value="${n}" ${String(n) === extra.notaMin ? html`selected` : ''}>${String(n).replace('.', ',')} ou mais</option>`)}</select></label>
          </div>
          <label class="aceite"><input type="checkbox" name="levaMateriais" value="sim" ${extra.levaMateriais ? html`checked` : ''}><span>Leva os produtos de limpeza</span></label>
          <div class="grade2"><a class="btn contorno-neutro" href="${montar({ tarefas: '', precoMax: '', notaMin: '', levaMateriais: '' })}">Limpar</a><button class="btn">Aplicar</button></div>
        </form>
      </details>
      <label class="linha pequeno">Ordenar por<select data-ordem>${Object.entries(ORDENS_DA_BUSCA).map(([k, r]) => html`<option value="${k}" ${k === extra.ordem ? html`selected` : ''}>${r}</option>`)}</select></label>
      <p class="mudo pequeno">${lista.length} ${lista.length === 1 ? 'profissional disponível' : 'profissionais disponíveis'}. Preço total por atendimento, já com o transporte até o seu endereço e a taxa.</p>
      <section class="pilha">
        ${lista.length === 0 ? html`<p class="cartao mudo">Ninguém disponível com esses filtros. Tente outro dia, outra região ou menos filtros.</p>` : ''}
        ${lista.map((p) => html`
          <a class="cartao perfil-card" href="#/profissional/${p.id}?${new URLSearchParams({ duracao: p.duracao, data }).toString()}">
            <div class="linha">
              ${avatar(p.iniciais, CORES[p.id])}
              <div class="cresce">
                <strong>${p.nome}</strong>
                <span class="mudo pequeno">${nota(p.nota)} · ${p.atendimentos} atendimentos · ${p.anosExperiencia} anos</span>
              </div>
              <div class="direita"><strong class="preco">${moeda(p.totalAvulso)}</strong><span class="mudo mini">${p.horas} horas</span></div>
            </div>
            <div class="chips">${p.preferencial ? html`<span class="etiqueta neutra">Atende principalmente aqui</span>` : ''}${p.verificada ? html`<span class="etiqueta">Identidade e antecedentes verificados</span>` : ''}</div>
            <span class="mudo pequeno">${p.tarefas.join(', ')}</span>
          </a>`)}
      </section>`,
    ligar(raiz) {
      raiz.querySelector('[data-filtros]').addEventListener('change', (e) => {
        const f = new FormData(e.currentTarget);
        ctx.ir(montar({ data: f.get('data'), regiao: f.get('regiao') }));
      });
      raiz.querySelector('[data-mais-filtros]').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const preco = String(f.get('precoMax') ?? '').replace(/\D/g, '');
        ctx.ir(montar({ tarefas: f.getAll('tarefas').join(','), precoMax: preco, notaMin: String(f.get('notaMin') ?? ''), levaMateriais: f.has('levaMateriais') ? 'sim' : '' }));
      });
      raiz.querySelector('[data-ordem]').addEventListener('change', (ev) => ctx.ir(montar({ ordem: ev.target.value })));
    },
  };
}
