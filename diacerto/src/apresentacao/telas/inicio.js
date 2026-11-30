import { html } from '../html.js';
import { icone } from '../componentes.js';
import { moeda } from '../formatos.js';

export async function telaInicio(ctx) {
  const campanhas = await ctx.casos.cuponsVigentes().catch(() => []);
  return { html: html`
    <header class="topo entre">
      <img class="logo" src="./marca/logo.webp" alt="DiaCerto" width="150" height="83">
      <a class="link-forte" href="#/minhas">Minhas diaristas</a>
    </header>
    <section class="pilha">
      <span class="selo">Plano Piloto, Brasília</span>
      <p class="kicker">Qual o DiaCerto?</p>
      <h1 class="manchete">Escolha sua diarista e agende de novo com quem você confia.</h1>
      <p class="mudo">Compare perfis e horários. Pagamento organizado e suporte antes, durante e depois do atendimento.</p>
      <a class="btn" href="#/busca">Encontrar profissional</a>
      <a class="btn contorno" href="#/trabalhe">Quero trabalhar com o DiaCerto</a>
    </section>
    ${campanhas.map((c) => html`<section class="cartao aviso">${icone.cupom}<p><strong>${c.descricao}:</strong> use o cupom ${c.codigo} e ganhe ${moeda(c.valor)} de desconto${c.apenasNovosClientes ? ' no primeiro atendimento' : c.limitePorCliente > 1 ? ` em até ${c.limitePorCliente} atendimentos` : ' em um atendimento'}, até ${new Date(c.validoAte).toLocaleDateString('pt-BR')}. Sujeito à disponibilidade do mês.</p></section>`)}
    <section class="pilha">
      <h2 class="subtitulo">Como funciona</h2>
      <ol class="passos">
        <li><strong>Escolha pelo perfil.</strong> Preço total, tarefas, experiência e avaliações de atendimentos reais.</li>
        <li><strong>Reserve pelo app.</strong> Você só paga depois que a profissional aceita.</li>
        <li><strong>Gostou? Agende de novo</strong> com a mesma pessoa, avulso ou em pacote com desconto.</li>
      </ol>
      <a class="pequeno" href="#/perguntas">Perguntas frequentes</a>
    </section>
    <section class="cartao"><p class="mudo"><strong class="tinta">Acabou de chegar a Brasília?</strong> Sem indicação de ninguém, você encontra profissionais verificadas perto de casa.</p></section>
  ` };
}
