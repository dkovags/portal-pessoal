import { html } from '../html.js';
import { lerReais } from '../formatos.js';

const campo = (centavos) => (Number.isInteger(centavos) ? (centavos / 100).toFixed(2).replace('.', ',') : '');
const nomeDoCampo = (regiao) => 'transporte:' + regiao;

/** Um campo de transporte para cada região atendida. Em branco = usa o transporte padrão. */
export function camposTransportePorRegiao(regioes, precos) {
  if (!regioes?.length) return '';
  const mapa = precos.transportePorRegiao ?? {};
  return html`
    <fieldset class="pilha-curta"><legend class="rotulo">Transporte por região (opcional)</legend>
      <div class="grade2">${regioes.map((r) => html`<label>${r}<input name="${nomeDoCampo(r)}" inputmode="decimal" placeholder="${campo(precos.transporte) || '0,00'}" value="${campo(mapa[r])}"></label>`)}</div>
      <span class="mudo mini">Deixe em branco para usar o transporte padrão. O cliente vê o valor da região do endereço dele, e o transporte é todo seu, sem comissão.</span>
    </fieldset>`;
}

/** Lê os campos acima: só as regiões preenchidas entram. */
export function lerTransportePorRegiao(form, regioes) {
  const mapa = {};
  for (const r of regioes ?? []) {
    const texto = String(form.get(nomeDoCampo(r)) ?? '').trim();
    if (texto) mapa[r] = lerReais(texto);
  }
  return mapa;
}
