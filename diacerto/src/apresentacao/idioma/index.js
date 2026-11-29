import { traduzir } from './ingles.js';

// RF19: idioma da interface. Português por padrão; inglês para clientes estrangeiros.
// A escolha fica no navegador. A tradução é aplicada depois de desenhar a tela.
export const IDIOMAS = { pt: 'Português', en: 'English' };
const CHAVE = 'diacerto-idioma';
// telas da profissional e da operação ficam em português
export const ROTAS_SO_EM_PORTUGUES = new Set(['diarista', 'operacao', 'informe', 'perguntas']);
const IGNORAR = 'textarea, script, style, .balao, [data-sem-traducao]';

export function idiomaSalvo() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && IDIOMAS[q]) return q;
    const v = localStorage.getItem(CHAVE);
    return IDIOMAS[v] ? v : 'pt';
  } catch { return 'pt'; }
}

export function salvarIdioma(idioma) {
  try { localStorage.setItem(CHAVE, idioma); } catch { /* sem armazenamento: vale só nesta visita */ }
}

/** Traduz textos e atributos visíveis da raiz. Opções sem value guardam o valor original antes. */
export function aplicarIdioma(raiz, idioma) {
  document.documentElement.lang = idioma === 'en' ? 'en' : 'pt-BR';
  if (idioma !== 'en') return;
  const caminhante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nos = [];
  for (let n = caminhante.nextNode(); n; n = caminhante.nextNode()) if (!n.parentElement?.closest(IGNORAR)) nos.push(n);
  for (const n of nos) {
    const novo = traduzir(n.nodeValue);
    if (novo === n.nodeValue) continue;
    const opcao = n.parentElement?.closest('option');
    if (opcao && !opcao.hasAttribute('value')) opcao.setAttribute('value', opcao.textContent);
    n.nodeValue = novo;
  }
  raiz.querySelectorAll('[placeholder], [aria-label], [title]').forEach((el) => {
    if (el.closest('[data-sem-traducao]')) return;
    for (const a of ['placeholder', 'aria-label', 'title']) {
      const v = el.getAttribute(a);
      if (v) { const t = traduzir(v); if (t !== v) el.setAttribute(a, t); }
    }
  });
}
