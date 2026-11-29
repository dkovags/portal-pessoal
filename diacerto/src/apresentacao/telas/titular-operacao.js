import { html } from '../html.js';
import { erro } from '../componentes.js';
import { moeda } from '../formatos.js';

const dia = (d) => new Date(d).toLocaleDateString('pt-BR');

/** Aba "LGPD" (RF16): pedidos dos titulares por prazo, com resposta e anonimização. */
export async function abaTitular(ctx) {
  const lista = await ctx.casos.listarSolicitacoesTitular({});
  const e = ctx.estado('titular-op', { erro: '', ok: '' });
  const agora = ctx.agora();
  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      <p class="mudo mini">Pedidos de clientes e profissionais sobre os próprios dados (art. 18 da LGPD). Prazo de resposta: 15 dias.</p>
      ${lista.length === 0 ? html`<p class="mudo pequeno">Nenhum pedido.</p>` : ''}
      ${lista.map((s) => html`<section class="cartao pilha-curta ${s.status === 'aberta' && new Date(s.prazo) < agora ? html`alerta` : ''}">
        <div class="entre"><strong class="pequeno">${s.tipoNome} · ${s.pessoaNome}</strong><span class="etiqueta ${s.status === 'aberta' ? '' : html`neutra`}">${s.status === 'aberta' ? `Prazo ${dia(s.prazo)}` : s.status === 'atendida' ? 'Atendido' : 'Negado'}</span></div>
        ${s.detalhes ? html`<span class="pequeno">${s.detalhes}</span>` : ''}
        <span class="mudo mini">${s.pessoa.tipo === 'cliente' ? 'Cliente' : 'Profissional'} · pedido em ${dia(s.criadaEm)}</span>
        ${s.status === 'aberta' ? html`<form class="pilha-curta" data-responder-titular="${s.id}">
            <label>Resposta para a pessoa<textarea name="resposta" maxlength="2000" required></textarea></label>
            ${s.tipo === 'exclusao' ? html`<label class="aceite"><input type="checkbox" name="anonimizar" checked><span>Anonimizar agora (tira nome, contato e endereço; remove o acesso)</span></label>` : ''}
            <div class="grade2"><button class="btn contorno-neutro" name="status" value="negada">Negar</button><button class="btn" name="status" value="atendida">Atender</button></div>
          </form>` : html`<span class="pequeno">${s.resposta}</span><span class="mudo mini">${s.respondidaPor} · ${dia(s.respondidaEm)}</span>`}
      </section>`)}`,
    ligar(raiz) {
      raiz.querySelectorAll('[data-responder-titular]').forEach((form) => form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(form);
        e.erro = ''; e.ok = '';
        try {
          await ctx.casos.responderSolicitacaoTitular({ solicitacaoId: form.dataset.responderTitular, status: ev.submitter?.value,
            resposta: String(f.get('resposta') ?? ''), anonimizar: f.has('anonimizar'), autor: ctx.info.email ?? 'operacao@exemplo.com' });
          e.ok = 'Pedido respondido. A pessoa foi avisada.';
        } catch (falha) { e.erro = falha.message; }
        ctx.redesenhar();
      }));
    },
  };
}

/** Aba "Receita" (RF17): receita da plataforma por mês, base da nota fiscal, com CSV para o contador. */
export async function abaReceita(ctx, rota) {
  const hoje = ctx.agora();
  const mes = rota.query.mes || `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const r = await ctx.casos.receitaDaPlataforma({ mes });
  const csv = ['atendimento;data;total_cliente;comissao;taxa_cliente;cupom;receita',
    ...r.itens.map((i) => [i.atendimentoId, new Date(i.data).toISOString().slice(0, 10), i.totalCliente, i.comissao, i.taxaCliente, i.cupom, i.receita].join(';'))].join('\n');
  return {
    html: html`
      <form class="linha" data-mes><label class="cresce">Mês<input type="month" name="mes" value="${mes}"></label><button class="btn pequeno-btn contorno">Ver</button></form>
      <section class="cartao pilha-curta">
        <div class="entre"><span>Receita da plataforma</span><strong>${moeda(r.receita)}</strong></div>
        <div class="entre pequeno"><span>Cupons custeados</span><span>${moeda(r.cupons)}</span></div>
        <span class="mudo mini">${r.itens.length} atendimentos com repasse liberado no mês (comissão + taxa do cliente, menos cupom). Base para a nota fiscal emitida pelo contador; valores em centavos no arquivo.</span>
        <button type="button" class="btn contorno" data-csv>Baixar CSV para o contador</button>
      </section>`,
    ligar(raiz) {
      raiz.querySelector('[data-mes]').addEventListener('submit', (ev) => { ev.preventDefault(); ctx.ir(`#/operacao/receita?mes=${new FormData(ev.currentTarget).get('mes')}`); });
      raiz.querySelector('[data-csv]').addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `diacerto-receita-${mes}.csv` });
        document.body.append(a); a.click(); a.remove();
      });
    },
  };
}
