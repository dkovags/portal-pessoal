import { html } from '../html.js';
import { cabecalho, erro } from '../componentes.js';
import { dataCurta, horario, quando } from '../formatos.js';
import { TAMANHO_MAXIMO_MENSAGEM } from '../../dominio/index.js';


/** #/conversa/<atendimento> (RF18): mensagens entre cliente e profissional, sem trocar telefone. */
export async function telaConversa(ctx, rota) {
  const diarista = ctx.sessao.papel === 'diarista' || rota.query.de === 'diarista';
  const pessoa = diarista ? { tipo: 'diarista', id: ctx.sessao.diaristaId } : { tipo: 'cliente', id: ctx.sessao.clienteId };
  const c = await ctx.casos.mensagensDoAtendimento({ atendimentoId: rota.params[0], pessoa });
  const e = ctx.estado(`conversa-${rota.params[0]}`, { erro: '', rascunho: '', aviso: '' });
  return {
    html: html`
      ${cabecalho(`Mensagens com ${c.com.split(' ')[0] || 'a outra parte'}`, diarista ? '#/diarista' : '#/minhas')}
      <p class="mudo mini">${dataCurta(c.atendimento.inicio)} · ${horario(c.atendimento.horaInicio, c.atendimento.horaFim)}. Telefone, e-mail e links são ocultados: combinem tudo por aqui. A conversa fica guardada e a operação pode ler se houver uma reclamação.</p>
      <section class="pilha-curta conversa" aria-live="polite">
        ${c.mensagens.length === 0 ? html`<p class="mudo pequeno centro-texto">Nenhuma mensagem ainda.</p>` : ''}
        ${c.mensagens.map((m) => html`<div class="balao ${m.minha ? html`minha` : ''}">
          <span class="pequeno">${m.texto}</span>
          <span class="mini mudo">${quando(m.enviadaEm)}${m.minha ? (m.lida ? ' · lida' : ' · enviada') : ''}</span>
        </div>`)}
      </section>
      ${e.aviso ? html`<p class="cartao aviso-texto">${e.aviso}</p>` : ''}${erro(e.erro)}
      ${c.aberta ? html`<form class="pilha-curta" data-enviar>
          <label>Mensagem<textarea name="texto" maxlength="${TAMANHO_MAXIMO_MENSAGEM}" required>${e.rascunho}</textarea></label>
          <button class="btn">Enviar</button>
        </form>` : html`<p class="cartao mudo pequeno">A conversa foi encerrada (7 dias depois do atendimento). Para um problema, <a href="#/ajuda?de=${pessoa.tipo}&amp;atendimento=${c.atendimento.id}">fale com o suporte</a>.</p>`}`,
    ligar(raiz) {
      raiz.querySelector('.conversa .balao:last-child')?.scrollIntoView?.({ block: 'nearest' });
      raiz.querySelector('[data-enviar]')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const texto = String(new FormData(ev.currentTarget).get('texto') ?? '');
        e.erro = ''; e.aviso = '';
        try {
          const m = await ctx.casos.enviarMensagem({ atendimentoId: c.atendimento.id, pessoa, texto });
          e.rascunho = '';
          if (m.contatoOculto) e.aviso = 'Ocultamos um telefone, e-mail ou link da sua mensagem. Combinem tudo por aqui: é o que protege vocês dois numa reclamação.';
        } catch (falha) { e.erro = falha.message; e.rascunho = texto; }
        ctx.redesenhar();
      });
    },
  };
}
