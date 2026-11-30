// Aba "Indicações" da área da profissional: código para indicar, contador de indicações e de
// serviços prestados por cada indicada, e o andamento até o bônus.
import { html } from '../html.js';
import { moeda, dataCurta } from '../formatos.js';

const nota = (n) => String(n).replace('.', ',');

export function blocoIndicacoes(d, aviso = '') {
  const r = d.regras;
  const link = typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}#/trabalhe?indicacao=${d.codigo}`;
  const convite = `Estou trabalhando com o DiaCerto, que conecta profissionais de limpeza a clientes em Brasília. Você define seu preço e sua agenda. Faça seu cadastro com o meu código ${d.codigo}: ${link}`;
  const s = d.resumo;
  return html`
    <div class="cartao escuro pilha-curta">
      <span class="mini claro">Seu código de indicação</span>
      <strong class="valor-grande" data-codigo-indicacao>${d.codigo}</strong>
      <span class="pequeno claro">Indique outra profissional. Quando ela for aprovada e cumprir a qualificação, você ganha ${moeda(r.bonus)}. Não há limite de indicações.</span>
      <div class="grade2">
        <a class="btn suave-btn" href="https://wa.me/?text=${encodeURIComponent(convite)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>
        <button type="button" class="btn suave-btn" data-copiar-convite="${link || d.codigo}">Copiar link</button>
      </div>
    </div>
    ${aviso ? html`<p class="ok" role="status">${aviso}</p>` : ''}
    <section class="grade2" aria-label="Suas indicações em números">
      <div class="cartao pilha-curta"><span class="mudo mini">Indicações</span><strong class="valor-grande">${s.indicacoes}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Aprovadas</span><strong class="valor-grande">${s.aprovadas}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Serviços prestados pelas indicadas</span><strong class="valor-grande">${s.servicosPrestados}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Bônus recebidos</span><strong class="valor-grande">${moeda(s.totalBonus)}</strong></div>
    </section>
    ${d.itens.length ? html`<h2 class="subtitulo">Quem você indicou</h2>` : html`<p class="cartao mudo pequeno">Você ainda não indicou ninguém. Compartilhe o seu código com profissionais de confiança.</p>`}
    ${d.itens.map((i) => html`
      <div class="cartao pilha-curta">
        <div class="entre"><strong>${i.nome}</strong><span class="etiqueta ${i.situacao === 'bonus_pago' ? '' : html`neutra`}">${i.rotulo}</span></div>
        <span class="pequeno">${i.servicosPrestados} ${i.servicosPrestados === 1 ? 'serviço prestado' : 'serviços prestados'} pelo DiaCerto</span>
        ${i.situacao === 'em_qualificacao' && i.progresso ? html`
          <ul class="lista mudo mini">
            <li>${i.progresso.atendimentos} de ${i.progresso.metaAtendimentos} atendimentos concluídos sem contestação</li>
            <li>${i.progresso.clientes} de ${i.progresso.metaClientes} clientes diferentes</li>
            <li>Avaliação média ${nota(r.notaMinima)} ou mais: ${i.progresso.avaliacaoOk ? 'atingida' : 'ainda não'}</li>
            <li>Prazo até ${dataCurta(i.prazoAte)}</li>
          </ul>` : ''}
        ${i.situacao === 'bonus_pago' ? html`<span class="mudo mini">Bônus de ${moeda(i.bonus)} pago em ${dataCurta(i.bonusPagoEm)}. Aparece no seu extrato e no informe anual.</span>` : ''}
        ${i.situacao === 'nao_elegivel' && i.motivo ? html`<span class="mudo mini">${i.motivo}</span>` : ''}
      </div>`)}
    <details class="cartao pilha-curta">
      <summary class="pequeno link-forte">Regras da indicação</summary>
      <ul class="lista mudo mini">
        <li>A indicada faz o cadastro com o seu código e passa pela mesma verificação de todas as profissionais.</li>
        <li>Vale para quem nunca teve cadastro aprovado no DiaCerto ou está sem atividade há mais de ${r.inatividadeDias} dias. A conferência é feita pelo CPF.</li>
        <li>O bônus de ${moeda(r.bonus)} sai quando ela concluir ${r.atendimentos} atendimentos sem contestação, com pelo menos ${r.clientesDistintos} clientes diferentes, média ${nota(r.notaMinima)} ou mais em pelo menos ${r.avaliacoesMinimas} avaliações e nenhuma ocorrência grave, em até ${r.prazoDias} dias da aprovação.</li>
        <li>Não contam atendimentos com clientes ligados a você ou a ela (mesmo celular).</li>
        <li>O bônus é pago uma vez por indicada, no repasse seguinte, e entra no extrato e no informe de rendimentos. Você não recebe nada sobre o trabalho dela depois disso, e não há nenhuma relação de trabalho entre vocês.</li>
        <li>Se ela não for aprovada ou não cumprir no prazo, nada muda para você.</li>
        <li>Não passe os dados da outra pessoa para o DiaCerto: envie o seu código e ela mesma faz o pedido de cadastro.</li>
      </ul>
    </details>`;
}

export function ligarIndicacoes(raiz, aoCopiar) {
  raiz.querySelector('[data-copiar-convite]')?.addEventListener('click', async (ev) => {
    try { await navigator.clipboard.writeText(ev.currentTarget.dataset.copiarConvite); aoCopiar('Link copiado.'); } catch { aoCopiar('Não deu para copiar. Envie o código que aparece acima.'); }
  });
}
