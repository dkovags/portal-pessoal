// Raiz de composição: único ponto que conhece a implementação concreta da infraestrutura.
import { criarCasosDeUso } from '../aplicacao/casos-de-uso.js';
import { comAuditoria } from '../aplicacao/auditoria.js';
import { criarInfraestruturaEmMemoria } from '../infraestrutura/memoria/index.js';
import { conectarLogin, CONFIG_SERVIDOR } from '../infraestrutura/api/login.js';
import { clienteApi } from '../infraestrutura/api/casos-remotos.js';
import { telaInicio } from './telas/inicio.js';
import { telaBusca } from './telas/busca.js';
import { telaPerfil } from './telas/perfil.js';
import { telaReserva } from './telas/reserva.js';
import { telaMinhas } from './telas/minhas.js';
import { telaDiarista } from './telas/diarista.js';
import { telaAjuda } from './telas/ajuda.js';
import { telaPerguntas } from './telas/perguntas.js';
import { telaRemarcar } from './telas/remarcar.js';
import { telaTrabalhe } from './telas/trabalhe.js';
import { telaOperacao } from './telas/operacao.js';
import { telaCadastro } from './telas/cadastro.js';
import { telaAtendimentoOperacao } from './telas/atendimento-operacao.js';
import { telaBoasVindas } from './telas/boas-vindas.js';
import { telaAceite } from './telas/aceite.js';
import { telaTermos, documentoLegal } from './telas/termos.js';
import { telaPacotes } from './telas/pacotes.js';
import { telaComprarPacote } from './telas/comprar-pacote.js';
import { telaMeusDados, telaRecibo, telaInforme } from './telas/meus-dados.js';
import { telaConversa } from './telas/conversa.js';
import { TEXTOS_LEGAIS } from './textos-legais.js';
import { html } from './html.js';
import { idiomaSalvo, salvarIdioma, aplicarIdioma, ROTAS_SO_EM_PORTUGUES, IDIOMAS } from './idioma/index.js';

const ROTAS = {
  '': telaInicio, busca: telaBusca, profissional: telaPerfil, reserva: telaReserva,
  minhas: telaMinhas, diarista: telaDiarista, ajuda: telaAjuda, perguntas: telaPerguntas, remarcar: telaRemarcar, trabalhe: telaTrabalhe,
  pacotes: telaPacotes, pacote: telaComprarPacote, 'meus-dados': telaMeusDados, recibo: telaRecibo, informe: telaInforme, conversa: telaConversa, termos: telaTermos, 'boas-vindas': telaBoasVindas,
  operacao: (ctx, rota) => ({ cadastro: telaCadastro, atendimento: telaAtendimentoOperacao }[rota.params[0]] ?? telaOperacao)(ctx, rota),
};

function lerRota() {
  const [caminho, busca = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [nome = '', ...params] = caminho.split('/').filter(Boolean);
  return { nome, params, query: Object.fromEntries(new URLSearchParams(busca)) };
}

function portao(raiz, mensagem, acoes = [], demo = false) {
  raiz.innerHTML = String(html`
    <main class="tela portao">
      <img class="logo logo-grande" src="./marca/logo.webp" alt="DiaCerto" width="220" height="122">
      <h1 class="titulo">Protótipo do piloto</h1>
      <p class="mudo" role="status">${mensagem}</p>
      ${acoes.map((a) => html`<button type="button" class="btn ${a.secundaria ? html`contorno` : ''}" data-acao="${a.id}">${a.rotulo}</button>`)}
      ${demo ? html`<a class="link-forte" href="?demo#/">Abrir a demonstração com dados fictícios</a>` : ''}
      <p class="mudo mini">${Object.entries(TEXTOS_LEGAIS).map(([id, d], i) => html`${i ? ' · ' : ''}<button type="button" class="link-forte" data-documento="${id}">${d.titulo}</button>`)}</p>
    </main>`);
  for (const a of acoes) raiz.querySelector(`[data-acao="${a.id}"]`).addEventListener('click', a.fazer);
  raiz.querySelectorAll('[data-documento]').forEach((b) => b.addEventListener('click', () => mostrarDocumento(raiz, b.dataset.documento, () => portao(raiz, mensagem, acoes, demo))));
}

/** Documento legal fora do app (antes do login ou por link direto). */
function mostrarDocumento(raiz, id, voltar) {
  raiz.innerHTML = String(html`
    <main class="tela">
      <header class="topo"><h1 class="titulo">${TEXTOS_LEGAIS[id]?.titulo ?? 'Documento'}</h1></header>
      ${documentoLegal(id)}
      <button type="button" class="btn contorno" data-voltar>Voltar</button>
    </main>`);
  raiz.querySelector('[data-voltar]').addEventListener('click', voltar);
  window.scrollTo(0, 0);
}

/** Escolhe a origem dos casos de uso: API do servidor com login Google (padrão) ou memória (?demo). */
export async function iniciar(raiz) {
  const querDemo = new URLSearchParams(location.search).has('demo');
  const rota = lerRota();
  if (rota.nome === 'termos' && TEXTOS_LEGAIS[rota.params[0]]) {
    // link direto para um documento: abre sem pedir login
    return mostrarDocumento(raiz, rota.params[0], () => { history.replaceState(null, '', location.pathname); iniciar(raiz); });
  }
  portao(raiz, 'Conectando…');
  let login;
  try { login = await conectarLogin(); } catch (falha) {
    console.error(falha);
    return portao(raiz, 'Não foi possível carregar o login. Recarregue a página.');
  }
  const sessao = await login.sessao();
  if (!sessao) {
    return portao(raiz, 'Protótipo fechado para testes. Entre com a conta Google autorizada.', [{ id: 'entrar', rotulo: 'Entrar com Google', fazer: async () => {
      try { await login.entrar(); } catch { portao(raiz, 'Não foi possível iniciar o login. Tente de novo.'); }
    } }]);
  }
  const sair = async () => { await login.sair().catch(() => {}); location.replace(location.pathname); };
  const api = clienteApi({ url: CONFIG_SERVIDOR.api, token: login.token });
  let eu;
  try { eu = await api.eu(); } catch (falha) {
    return portao(raiz, falha.message, [{ id: 'sair', rotulo: 'Sair', secundaria: true, fazer: sair }]);
  }
  // a demonstração também só abre para quem o servidor deixou passar
  if (querDemo) {
    const infra = criarInfraestruturaEmMemoria();
    return montarApp(raiz, comAuditoria(criarCasosDeUso(infra), infra, 'operacao@exemplo.com'), { modo: 'memoria', papel: 'operacao', aceitesPendentes: [], agora: () => infra.relogio.agora(), sair });
  }
  const base = { modo: 'servidor', email: eu.email, sair, agora: () => new Date() };
  // registro de acessos do portal kovags: quem entrou (o e-mail vem do login conferido pelo servidor do DiaCerto)
  try { if (window.registrar) window.registrar('entrou no DiaCerto', { usuario: eu.email }); } catch (e) { /* o registro nunca atrapalha */ }
  if (!eu.papel) {
    // sem acesso ainda: autocadastro como cliente (RF14); diaristas são cadastradas pela operação
    return montarApp(raiz, api.casos, { ...base, papel: 'visitante', nome: sessao.user?.name ?? '', aceitesPendentes: [], aoCadastrar: () => location.reload() });
  }
  return montarApp(raiz, api.casos, { ...base, papel: eu.papel, clienteId: eu.clienteId, diaristaId: eu.diaristaId, aceitesPendentes: eu.aceitesPendentes ?? [], demo: eu.papel === 'operacao' });
}

function montarApp(raiz, casos, info) {
  if (!location.hash && info.papel === 'diarista') location.hash = '#/diarista';
  const estados = new Map();
  let rotaAtual = lerRota();

  const operacao = info.papel === 'operacao';
  let idioma = idiomaSalvo();
  const ctx = {
    casos,
    info,
    // operação vê o protótipo como Ana (cliente) e Marlene (diarista); os demais, como eles mesmos
    sessao: { clienteId: info.clienteId ?? (operacao ? 'c1' : null), diaristaId: info.diaristaId ?? (operacao ? 'd1' : null), papel: info.papel },
    agora: info.agora,
    aoCadastrar: info.aoCadastrar ?? (() => location.reload()),
    concluirAceite: (restantes) => {
      info.aceitesPendentes = restantes;
      const inicio = info.papel === 'diarista' ? '#/diarista' : '#/';
      if (location.hash !== inicio) location.hash = inicio; else desenhar();
    },
    ir: (hash) => { location.hash = hash; },
    estado: (chave, inicial) => { if (!estados.has(chave)) estados.set(chave, { ...inicial }); return estados.get(chave); },
    redesenhar: () => desenhar(false),
  };

  /** Visitante só se cadastra; quem tem termos pendentes aceita antes de seguir; documentos sempre abrem. */
  function telaDa(rota) {
    if (rota.nome === 'termos') return telaTermos;
    if (info.papel === 'visitante') return rota.nome === 'trabalhe' ? telaTrabalhe : rota.nome === 'perguntas' ? telaPerguntas : telaBoasVindas;
    if (info.aceitesPendentes?.length) return telaAceite;
    return ROTAS[rota.nome] ?? telaInicio;
  }

  async function desenhar(mudouDeTela = true) {
    const tela = telaDa(rotaAtual);
    // RF19: inglês só nas telas do cliente e do visitante
    const traduzivel = info.papel !== 'diarista' && !ROTAS_SO_EM_PORTUGUES.has(rotaAtual.nome);
    try {
      const r = await tela(ctx, rotaAtual);
      raiz.innerHTML = String(html`
        <div class="faixa-prototipo" role="note">${info.modo === 'servidor'
          ? html`Protótipo · ${info.email}${info.demo ? html` · <a href="?demo#/">Demonstração</a>` : ''} · <button type="button" class="link-claro" data-sair>Sair</button>`
          : html`Demonstração com dados fictícios, só neste navegador · <a href="${location.pathname}#/">Sair da demonstração</a>`}${operacao ? html` ·
          <a href="#/">Ver como cliente</a> · <a href="#/diarista">Ver como diarista</a> · <a href="#/operacao">Ver como operação</a> · <a href="#/boas-vindas">Ver cadastro</a>` : ''}${traduzivel ? html` ·
          <button type="button" class="link-claro" data-idioma="${idioma === 'en' ? 'pt' : 'en'}" lang="${idioma === 'en' ? 'pt-BR' : 'en'}" data-sem-traducao>${idioma === 'en' ? IDIOMAS.pt : IDIOMAS.en}</button>` : ''}</div>
        ${traduzivel && idioma === 'en' ? html`<p class="faixa-idioma" role="note" data-sem-traducao lang="en">Some messages and the legal documents are in Portuguese only; the Portuguese version prevails.</p>` : ''}
        <main class="tela">${r.html}</main>`);
      raiz.querySelector('[data-sair]')?.addEventListener('click', info.sair);
      raiz.querySelector('[data-idioma]')?.addEventListener('click', (ev) => { idioma = ev.currentTarget.dataset.idioma; salvarIdioma(idioma); desenhar(false); });
      aplicarIdioma(raiz, traduzivel ? idioma : 'pt');
      r.ligar?.(raiz);
      if (mudouDeTela) { window.scrollTo(0, 0); raiz.querySelector('h1')?.focus?.(); }
    } catch (falha) {
      console.error(falha);
      raiz.innerHTML = String(html`<main class="tela"><p class="erro" role="alert">${falha.message}</p><a class="btn" href="#/">Voltar ao início</a></main>`);
    }
  }

  window.addEventListener('hashchange', () => {
    const anterior = rotaAtual.nome + rotaAtual.params.join('/');
    rotaAtual = lerRota();
    if (anterior !== rotaAtual.nome + rotaAtual.params.join('/')) {
      // nova tela: estado da reserva recomeça; demais estados (abas, plano) persistem na sessão
      for (const k of [...estados.keys()]) if (k.startsWith('reserva-') && estados.get(k).enviado) estados.delete(k);
    }
    desenhar();
  });
  desenhar();
  return { casos };
}
