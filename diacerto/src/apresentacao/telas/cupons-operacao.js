import { html } from '../html.js';
import { erro } from '../componentes.js';
import { moeda, lerReais } from '../formatos.js';
import { TIPOS_CUPOM } from '../../dominio/index.js';

const dia = (d) => new Date(d).toLocaleDateString('pt-BR');
const paraCampo = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const doCampo = (v, fimDoDia) => { const [a, m, d] = String(v).split('-').map(Number); return new Date(a, m - 1, d, fimDoDia ? 23 : 0, fimDoDia ? 59 : 0); };
const reaisNoCampo = (c) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));

/** Aba "Cupons" da operação (RF06): campanhas com limites, orçamento e relatório de retorno. */
export async function abaCupons(ctx) {
  const cupons = await ctx.casos.listarCupons();
  const e = ctx.estado('cupons-op', { editar: null, erro: '', ok: '' });
  const campanhas = cupons.filter((c) => c.tipo === 'campanha');
  const indicacao = cupons.filter((c) => c.tipo !== 'campanha');
  const hoje = ctx.agora();
  const emEdicao = e.editar === 'novo'
    ? { codigo: '', descricao: '', valor: 3000, validoDe: hoje, validoAte: new Date(hoje.getTime() + 30 * 864e5), limitePorCliente: 1, orcamentoMensal: null, apenasNovosClientes: false, ativo: true }
    : campanhas.find((c) => c.codigo === e.editar);

  const linha = (c) => {
    const r = c.relatorio;
    const vigente = c.ativo && new Date(c.validoDe) <= hoje && new Date(c.validoAte) >= hoje;
    return html`
      <section class="cartao pilha-curta">
        <div class="entre"><strong>${c.codigo}</strong><span class="etiqueta ${vigente ? '' : html`neutra`}">${vigente ? 'Vigente' : c.ativo ? 'Fora da validade' : 'Desativado'}</span></div>
        <span class="mudo pequeno">${c.descricao} · ${moeda(c.valor)} · ${dia(c.validoDe)} a ${dia(c.validoAte)} · até ${c.limitePorCliente} ${c.limitePorCliente === 1 ? 'uso' : 'usos'} por cliente${c.apenasNovosClientes ? ' · só primeiro atendimento' : ''}</span>
        <div class="grade2 pequeno">
          <span>Usos: <strong>${r.usos}</strong> (${r.clientes} ${r.clientes === 1 ? 'cliente' : 'clientes'})</span>
          <span>Gasto: <strong>${moeda(r.gasto)}</strong></span>
          <span>No mês: <strong>${moeda(r.gastoNoMes)}</strong>${c.orcamentoMensal ? ` de ${moeda(c.orcamentoMensal)}` : ''}</span>
          <span>Voltaram sem cupom: <strong>${r.voltaram}</strong>${r.taxaRetorno !== null ? ` (${Math.round(r.taxaRetorno * 100)}%)` : ''}</span>
        </div>
        <span class="mudo mini">Receita líquida dos atendimentos concluídos com o cupom: ${moeda(r.receitaLiquida)}.</span>
        ${c.tipo === 'campanha' ? html`<button type="button" class="link-forte" data-editar-cupom="${c.codigo}">Editar</button>` : ''}
      </section>`;
  };

  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      ${emEdicao ? html`
        <form class="cartao pilha-curta" data-cupom-form>
          <h2 class="subtitulo">${e.editar === 'novo' ? 'Nova campanha' : `Editar ${emEdicao.codigo}`}</h2>
          <div class="grade2">
            <label>Código<input name="codigo" value="${emEdicao.codigo}" ${e.editar === 'novo' ? '' : html`readonly`} placeholder="NATAL30" autocomplete="off"></label>
            <label>Desconto (R$)<input name="valor" inputmode="decimal" value="${reaisNoCampo(emEdicao.valor)}"></label>
            <label>Válido de<input type="date" name="validoDe" value="${paraCampo(emEdicao.validoDe)}"></label>
            <label>Até<input type="date" name="validoAte" value="${paraCampo(emEdicao.validoAte)}"></label>
            <label>Usos por cliente<input name="limitePorCliente" inputmode="numeric" value="${emEdicao.limitePorCliente}"></label>
            <label>Orçamento do mês (R$, opcional)<input name="orcamentoMensal" inputmode="decimal" value="${reaisNoCampo(emEdicao.orcamentoMensal)}"></label>
          </div>
          <label>Descrição (aparece para o cliente)<input name="descricao" maxlength="120" value="${emEdicao.descricao}"></label>
          <label class="aceite"><input type="checkbox" name="apenasNovosClientes" ${emEdicao.apenasNovosClientes ? html`checked` : ''}><span>Só no primeiro atendimento do cliente</span></label>
          <label class="aceite"><input type="checkbox" name="ativo" ${emEdicao.ativo ? html`checked` : ''}><span>Ativo</span></label>
          <span class="mudo mini">O desconto sai da receita da plataforma (comissão e taxa) e nunca reduz o que a profissional recebe.</span>
          <div class="grade2"><button type="button" class="btn contorno-neutro" data-fechar-cupom>Voltar</button><button class="btn">Salvar</button></div>
        </form>` : html`<button type="button" class="btn" data-editar-cupom="novo">Nova campanha</button>`}
      <h2 class="subtitulo">Campanhas</h2>
      ${campanhas.length ? campanhas.map(linha) : html`<p class="mudo pequeno">Nenhuma campanha.</p>`}
      <h2 class="subtitulo">Indicação</h2>
      <p class="mudo mini">Códigos de indicação (${TIPOS_CUPOM.indicacao.toLowerCase()}) e créditos são criados pelo sistema.</p>
      ${indicacao.map(linha)}`,
    ligar(raiz) {
      raiz.querySelectorAll('[data-editar-cupom]').forEach((b) => b.addEventListener('click', () => { e.editar = b.dataset.editarCupom; e.erro = ''; e.ok = ''; ctx.redesenhar(); }));
      raiz.querySelector('[data-fechar-cupom]')?.addEventListener('click', () => { e.editar = null; ctx.redesenhar(); });
      raiz.querySelector('[data-cupom-form]')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        e.erro = ''; e.ok = '';
        try {
          const orc = String(f.get('orcamentoMensal') ?? '').trim();
          const c = await ctx.casos.salvarCupom({
            novo: e.editar === 'novo', codigo: String(f.get('codigo') ?? ''), descricao: String(f.get('descricao') ?? ''),
            valor: lerReais(String(f.get('valor') ?? '')), validoDe: doCampo(f.get('validoDe'), false), validoAte: doCampo(f.get('validoAte'), true),
            limitePorCliente: Number(f.get('limitePorCliente')), orcamentoMensal: orc ? lerReais(orc) : null,
            apenasNovosClientes: f.has('apenasNovosClientes'), ativo: f.has('ativo'),
          });
          e.editar = null; e.ok = `Cupom ${c.codigo} salvo.`;
        } catch (falha) { e.erro = falha.message; }
        ctx.redesenhar();
      });
    },
  };
}
