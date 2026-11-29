import { html } from '../html.js';

const dia = (d) => new Date(d).toLocaleDateString('pt-BR');

/** RF12: medidas sobre a pessoa logada, com o formulário de manifestação no prazo. */
export function blocoMedidas(medidas, restricao, agora) {
  const relevantes = medidas.filter((m) => m.status === 'aguardando' || (m.status === 'aplicada' && (!m.vigenteAte || new Date(m.vigenteAte) > agora)));
  if (!relevantes.length && !restricao) return '';
  return html`<section class="pilha-curta">
    ${restricao ? html`<p class="cartao alerta pequeno">${restricao.tipo === 'descredenciamento' ? 'Seu cadastro foi descredenciado.' : `Seu cadastro está suspenso até ${dia(restricao.ate)}.`} Enquanto isso, não é possível fazer ou aceitar pedidos.</p>` : ''}
    ${relevantes.map((m) => html`
      <div class="cartao pilha-curta">
        <div class="entre"><strong class="pequeno">${m.tipoNome}</strong><span class="etiqueta ${m.status === 'aguardando' ? '' : html`neutra`}">${m.status === 'aguardando' ? 'Aguardando sua versão' : 'Aplicada'}</span></div>
        <span class="pequeno">${m.motivo}</span>
        ${m.status === 'aguardando' && !m.manifestacao && agora <= new Date(m.prazoManifestacao) ? html`
          <form class="pilha-curta" data-manifestar="${m.id}">
            <label>Sua versão (até ${dia(m.prazoManifestacao)})<textarea name="texto" maxlength="2000" required></textarea></label>
            <span class="mudo mini">A operação só decide depois de ler a sua versão ou do fim do prazo.</span>
            <button class="btn contorno">Enviar minha versão</button>
          </form>` : ''}
        ${m.manifestacao ? html`<span class="mudo mini">Sua versão foi recebida em ${dia(m.manifestadaEm)}.</span>` : ''}
        ${m.fundamentacao ? html`<span class="mudo mini">Decisão: ${m.fundamentacao}</span>` : ''}
      </div>`)}
  </section>`;
}

export function ligarMedidas(raiz, ctx, agir, pessoa) {
  raiz.querySelectorAll('[data-manifestar]').forEach((f) => f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = String(new FormData(f).get('texto') ?? '');
    agir(() => ctx.casos.manifestarMedida({ medidaId: f.dataset.manifestar, texto, pessoa }));
  }));
}
