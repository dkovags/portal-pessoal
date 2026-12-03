// Login Google pela API do DiaCerto (Laravel). O servidor faz o OAuth com o Google, confere o
// e-mail e devolve o navegador para cá com o token da sessão no fragmento (#token=...).
// O token (JWT) vai em cada chamada à API.

export const CONFIG_SERVIDOR = Object.freeze({
  api: 'https://diacerto.kovags.com', // API em PHP (Laravel) na hospedagem compartilhada; banco no Neon em São Paulo
});

const CHAVE = 'diacerto.sessao';

const lerToken = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
const gravarToken = (t) => { try { if (t) localStorage.setItem(CHAVE, t); else localStorage.removeItem(CHAVE); } catch { /* navegador sem armazenamento */ } };

/** Dados do token (sem conferir a assinatura: quem confere é o servidor). */
function dadosDo(token) {
  try {
    const corpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(corpo.padEnd(Math.ceil(corpo.length / 4) * 4, '=')))));
  } catch { return null; }
}

/** Token ainda válido (com folga de 1 minuto), ou null. */
function tokenValido() {
  const t = lerToken();
  const d = t && dadosDo(t);
  if (!d || typeof d.exp !== 'number' || d.exp * 1000 < Date.now() + 60e3) { if (t) gravarToken(null); return null; }
  return t;
}

/** Na volta do Google: guarda o token do fragmento e limpa o endereço. */
function receberDoRetorno() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('token') && !h.has('erroLogin')) return null;
  if (h.has('token')) gravarToken(h.get('token'));
  history.replaceState(null, '', location.pathname + location.search);
  return h.get('erroLogin');
}

export async function conectarLogin(config = CONFIG_SERVIDOR) {
  const erro = receberDoRetorno();
  if (erro) console.warn(erro);
  const base = config.api.replace(/\/+$/, '');
  const aqui = location.origin + location.pathname;
  return {
    async sessao() {
      const t = tokenValido();
      if (!t) return null;
      const d = dadosDo(t);
      return { session: { token: t }, user: { email: d.email, name: d.nome ?? '' } };
    },
    async token() { return tokenValido(); },
    async entrar() { location.assign(`${base}/auth/google?volta=${encodeURIComponent(aqui)}`); },
    async sair() { gravarToken(null); },
  };
}
