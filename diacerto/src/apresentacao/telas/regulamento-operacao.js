import { html } from '../html.js';
import { erro } from '../componentes.js';
import { TIPOS_MEDIDA, STATUS_MEDIDA, PRAZO_MANIFESTACAO_DIAS } from '../../dominio/index.js';

const dia = (d) => new Date(d).toLocaleDateString('pt-BR');
const quando = (d) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Aba "Regulamento" (RF12): abrir medida, acompanhar a manifestação e decidir com fundamentação. */
export async function abaRegulamento(ctx) {
  const [medidas, pessoas] = await Promise.all([ctx.casos.listarMedidas({}), ctx.casos.pessoasParaMedida()]);
  const e = ctx.estado('regulamento-op', { nova: false, tipo: 'advertencia', erro: '', ok: '', decidir: {} });
  const agora = ctx.agora();
  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      ${e.nova ? html`<form class="cartao pilha-curta" data-nova-medida>
          <h2 class="subtitulo">Nova medida</h2>
          <label>Pessoa<select name="pessoa">${pessoas.map((p) => html`<option value="${p.tipo}:${p.id}">${p.nome} (${p.tipo === 'diarista' ? 'profissional' : 'cliente'})</option>`)}</select></label>
          <label>Tipo<select name="tipo" data-tipo-medida>${Object.entries(TIPOS_MEDIDA).map(([k, r]) => html`<option value="${k}" ${k === e.tipo ? html`selected` : ''}>${r}</option>`)}</select></label>
          ${e.tipo === 'suspensao' ? html`<label>Dias de suspensão<input name="dias" inputmode="numeric" value="7"></label>` : ''}
          <label>Fatos e regra descumprida (a pessoa vai ler)<textarea name="motivo" maxlength="1000" required></textarea></label>
          <span class="mudo mini">A pessoa tem ${PRAZO_MANIFESTACAO_DIAS} dias para contar a versão dela. O efeito só começa depois da sua decisão.</span>
          <div class="grade2"><button type="button" class="btn contorno-neutro" data-fechar-medida>Voltar</button><button class="btn">Abrir</button></div>
        </form>` : html`<button type="button" class="btn" data-abrir-medida>Nova medida</button>`}
      ${medidas.length === 0 ? html`<p class="mudo pequeno">Nenhuma medida aberta.</p>` : ''}
      ${medidas.map((m) => {
        const podeDecidir = m.status === 'aguardando' && (m.manifestacao || agora > new Date(m.prazoManifestacao));
        return html`<section class="cartao pilha-curta">
          <div class="entre"><strong class="pequeno">${m.tipoNome} · ${m.pessoaNome}</strong><span class="etiqueta ${m.status === 'aguardando' ? '' : html`neutra`}">${STATUS_MEDIDA[m.status]}</span></div>
          <span class="pequeno">${m.motivo}</span>
          <span class="mudo mini">Aberta por ${m.abertaPor} em ${quando(m.abertaEm)}${m.suspensaoDias ? ` · ${m.suspensaoDias} dias de suspensão` : ''} · prazo para manifestação ${dia(m.prazoManifestacao)}</span>
          ${m.manifestacao ? html`<span class="pequeno"><strong>Manifestação:</strong> ${m.manifestacao}</span>` : m.status === 'aguardando' ? html`<span class="mudo mini">Sem manifestação até agora.</span>` : ''}
          ${m.fundamentacao ? html`<span class="pequeno"><strong>Decisão (${m.decididaPor}, ${quando(m.decididaEm)}):</strong> ${m.fundamentacao}${m.vigenteAte ? ` Vale até ${dia(m.vigenteAte)}.` : ''}</span>` : ''}
          ${podeDecidir ? html`<form class="pilha-curta" data-decidir="${m.id}">
              <label>Fundamentação<textarea name="fundamentacao" maxlength="2000" required></textarea></label>
              <div class="grade2"><button class="btn contorno-neutro" name="decisao" value="arquivar">Arquivar</button><button class="btn" name="decisao" value="aplicar">Aplicar</button></div>
            </form>` : m.status === 'aguardando' ? html`<span class="mudo mini">A decisão abre quando chegar a manifestação ou terminar o prazo.</span>` : ''}
        </section>`;
      })}`,
    ligar(raiz) {
      const agir = async (fn) => { e.erro = ''; e.ok = ''; try { await fn(); } catch (falha) { e.erro = falha.message; } ctx.redesenhar(); };
      raiz.querySelector('[data-abrir-medida]')?.addEventListener('click', () => { e.nova = true; ctx.redesenhar(); });
      raiz.querySelector('[data-fechar-medida]')?.addEventListener('click', () => { e.nova = false; ctx.redesenhar(); });
      raiz.querySelector('[data-tipo-medida]')?.addEventListener('change', (ev) => { e.tipo = ev.target.value; ctx.redesenhar(); });
      raiz.querySelector('[data-nova-medida]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const [tipoPessoa, idPessoa] = String(f.get('pessoa')).split(':');
        agir(async () => {
          await ctx.casos.abrirMedida({ pessoa: { tipo: tipoPessoa, id: idPessoa }, tipo: String(f.get('tipo')), motivo: String(f.get('motivo') ?? ''),
            suspensaoDias: f.has('dias') ? Number(f.get('dias')) : null, autor: ctx.info.email ?? 'operacao@exemplo.com' });
          e.nova = false; e.ok = 'Medida aberta. A pessoa foi avisada e tem prazo para se manifestar.';
        });
      });
      raiz.querySelectorAll('[data-decidir]').forEach((form) => form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const decisao = ev.submitter?.value;
        const fundamentacao = String(new FormData(form).get('fundamentacao') ?? '');
        agir(async () => {
          await ctx.casos.decidirMedida({ medidaId: form.dataset.decidir, decisao, fundamentacao, autor: ctx.info.email ?? 'operacao@exemplo.com' });
          e.ok = decisao === 'aplicar' ? 'Medida aplicada.' : 'Medida arquivada.';
        });
      }));
    },
  };
}

/** Aba "Auditoria" (RF15): quem fez o quê e quando. */
export async function abaAuditoria(ctx) {
  const trilha = await ctx.casos.listarAuditoria({ limite: 200 });
  return { html: html`
    <p class="mudo mini">As ações da operação ficam registradas aqui com autor, data e alvo. A lista só cresce: ninguém edita nem apaga.</p>
    ${trilha.length === 0 ? html`<p class="mudo pequeno">Nada registrado ainda.</p>` : ''}
    ${trilha.map((r) => html`<div class="cartao pilha-curta pequeno">
      <div class="entre"><strong>${r.acaoNome}</strong><span class="mudo mini">${quando(r.em)}</span></div>
      <span class="mudo mini">${r.autor}${r.alvo ? ` · ${r.alvo}` : ''}</span>
      <details><summary class="mini">Detalhes</summary><code class="mini">${r.detalhes}</code></details>
    </div>`)}` };
}
