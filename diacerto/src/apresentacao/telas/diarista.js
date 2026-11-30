import { html } from '../html.js';
import { falar, textoDoPedido } from '../fala.js';
import { ajuda, erro, formAvaliacao, ligarAvaliacoes } from '../componentes.js';
import { moeda, dataCurta, dataLonga, horario, percentual, lerReais, quando, descreverImovel } from '../formatos.js';
import { chaveDia } from '../../aplicacao/datas.js';
import { DIAS_DA_SEMANA } from '../../dominio/index.js';
import { blocoMedidas, ligarMedidas } from './medidas.js';
import { camposTransportePorRegiao, lerTransportePorRegiao } from './transporte-regiao.js';
import { blocoIndicacoes, ligarIndicacoes } from './indicacoes-diarista.js';

const ABAS = [['pedidos', 'Pedidos'], ['agenda', 'Agenda'], ['recebimentos', 'Ganhos'], ['precos', 'Preços'], ['indicacoes', 'Indicações']];

export async function telaDiarista(ctx, rota) {
  const aba = rota.params[0] ?? 'pedidos';
  const id = ctx.sessao.diaristaId;
  const painel = await ctx.casos.painelDiarista(id);
  const pessoa = { tipo: 'diarista', id };
  const [medidas, restricao, bloqueios] = await Promise.all([ctx.casos.minhasMedidas({ pessoa }), ctx.casos.minhaRestricao({ pessoa }), ctx.casos.meusBloqueios(id)]);
  const e = ctx.estado('diarista', { codigos: {}, erro: '', okPrecos: '', okAvaliacao: '', okPreferencias: '', cancelar: null, ok: '' });
  const pendentesAval = aba === 'pedidos' ? await ctx.casos.pendentesDeAvaliacao({ diaristaId: id }) : [];
  const naoLidas = aba === 'pedidos' ? await ctx.casos.mensagensNaoLidas({ pessoa }) : {};
  const indicacoes = aba === 'indicacoes' ? await ctx.casos.minhasIndicacoes({ diaristaId: id }) : null;
  const mensagens = (a) => html`<a class="link-forte pequeno" href="#/conversa/${a.id}">Mensagens com o cliente${naoLidas[a.id] ? ` (${naoLidas[a.id]} nova${naoLidas[a.id] > 1 ? 's' : ''})` : ''}</a>`;
  const primeiro = painel.diarista.nome.split(' ')[0];
  const abaixoDoPiso = painel.diarista.precos.diaria < painel.piso.diaria || painel.diarista.precos.meiaDiaria < painel.piso.meiaDiaria;
  // RF01: o local vem do servidor só depois do aceite e até o fim do dia do atendimento
  const local = (a) => (a.local
    ? html`<div class="cartao suave pilha-curta pequeno"><strong>${a.local.endereco}</strong>${a.local.instrucoes ? html`<span>Acesso: ${a.local.instrucoes}</span>` : ''}
        <span class="mudo mini">Visível até o fim do dia do atendimento.</span></div>`
    : html`<span class="mudo mini">Endereço indisponível. Fale com o suporte.</span>`);

  const conteudo = {
    indicacoes: () => blocoIndicacoes(indicacoes, e.okIndicacao),
    pedidos: () => html`
      ${blocoMedidas(medidas, restricao, ctx.agora())}
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}
      ${painel.pendentes.length === 0 ? html`<p class="cartao mudo">Nenhum pedido novo. Você recebe um aviso no WhatsApp quando chegar.</p>` : ''}
      ${painel.pendentes.map((a) => html`
        <section class="pilha-curta">
          <div class="cartao escuro pilha-curta">
            <span class="mini claro">Novo pedido · você recebe</span>
            <strong class="valor-grande">${moeda(a.valores.recebeDiarista)}</strong>
            <span class="pequeno claro">Serviço ${moeda(a.valores.recebeDiarista - a.valores.transporte)} + transporte ${moeda(a.valores.transporte)}. Você recebe depois do atendimento concluído.</span>
          </div>
          <div class="cartao pilha-curta pequeno">
            <div class="entre"><span class="mudo">Quando</span><strong>${dataCurta(a.inicio)} · ${horario(a.horaInicio, a.horaFim)}</strong></div>
            <div class="entre"><span class="mudo">Cliente</span><strong>${a.clienteNome}</strong></div>
            <span class="mudo mini direita">${a.clienteReputacao?.atendimentos ? `${a.clienteReputacao.media ? `★ ${String(a.clienteReputacao.media).replace('.', ',')} em ${a.clienteReputacao.avaliacoes} ${a.clienteReputacao.avaliacoes === 1 ? 'avaliação' : 'avaliações'} · ` : ''}${a.clienteReputacao.atendimentos} ${a.clienteReputacao.atendimentos === 1 ? 'atendimento feito' : 'atendimentos feitos'} na plataforma` : 'Cliente novo na plataforma'}</span>
            <div class="entre"><span class="mudo">Região</span><strong>${a.clienteRegiao || '-'}</strong></div>
            <div class="entre"><span class="mudo">Modalidade</span><strong>${a.modalidade === 'pacote' ? 'Pacote' : 'Avulso'}</strong></div>
            ${a.serie ? html`<div class="entre"><span class="mudo">Recorrente</span><strong>${a.serie}</strong></div>` : ''}
            ${a.imovel ? html`<div class="entre"><span class="mudo">Imóvel</span><strong class="direita">${descreverImovel(a.imovel)}</strong></div>` : ''}
            ${a.tarefas?.length ? html`<div class="pilha-curta"><span class="mudo">Tarefas pedidas</span><div class="chips">${a.tarefas.map((t) => html`<span class="etiqueta neutra">${t}</span>`)}</div></div>` : ''}
            <div class="entre"><span class="mudo">Produtos</span><strong>${a.materiais === 'profissional' ? 'Você leva os produtos' : 'Do cliente'}</strong></div>
            ${a.observacoes ? html`<span class="mudo">Recado: "${a.observacoes}"</span>` : ''}
            <span class="mudo mini">O endereço e as instruções de acesso aparecem depois que você aceitar.</span>
          </div>
          <div class="entre"><button type="button" class="btn pequeno-btn contorno" data-ouvir="${a.id}" aria-label="Ouvir o pedido em voz alta">🔊 Ouvir pedido</button>${mensagens(a)}</div>
          <div class="grade2">
            <button type="button" class="btn contorno-neutro" data-responder="${a.id}" data-aceitar="nao">Não posso</button>
            <button type="button" class="btn" data-responder="${a.id}" data-aceitar="sim">Aceitar</button>
          </div>
          ${a.serie && painel.pendentes.filter((x) => x.recorrenciaId === a.recorrenciaId).length > 1 && painel.pendentes.find((x) => x.recorrenciaId === a.recorrenciaId).id === a.id
            ? html`<button type="button" class="btn suave-btn" data-serie="${a.recorrenciaId}">Aceitar todos os ${painel.pendentes.filter((x) => x.recorrenciaId === a.recorrenciaId).length} pedidos desta série</button>` : ''}
          <p class="mudo mini centro-texto">Recusar não afeta sua avaliação. <button type="button" class="link-forte" data-bloquear="${a.clienteId}">Recusar e bloquear este cliente</button></p>
        </section>`)}
      ${painel.emAndamento.length ? html`<h2 class="subtitulo">Em andamento</h2>` : ''}
      ${painel.emAndamento.map((a) => html`
        <div class="cartao pilha-curta">
          <strong>${dataLonga(a.inicio)} · ${horario(a.horaInicio, a.horaFim)}</strong>
          <span class="mudo pequeno">${a.clienteNome} · ${(a.tarefas ?? []).join(', ') || 'tarefas combinadas'}</span>
          ${local(a)}
          ${mensagens(a)}
          <button type="button" class="btn" data-concluir="${a.id}">Terminei o atendimento</button>
          <span class="mudo mini">O cliente tem ${painel.horasParaContestar} horas para confirmar ou contar se algo deu errado. Sem contestação, o seu pagamento é liberado.</span>
        </div>`)}
      ${painel.agendados.length ? html`<h2 class="subtitulo">Atendimentos confirmados</h2>` : ''}
      ${painel.agendados.map((a) => html`
        <div class="cartao pilha-curta">
          <strong>${dataLonga(a.inicio)} · ${horario(a.horaInicio, a.horaFim)}</strong>
          <span class="mudo pequeno">${a.clienteNome} · você recebe ${moeda(a.valores.recebeDiarista)}</span>
          ${a.tarefas?.length ? html`<span class="mudo mini">${a.tarefas.join(', ')}${a.materiais === 'profissional' ? ' · você leva os produtos' : ''}</span>` : ''}
          ${local(a)}
          ${mensagens(a)}
          <div class="linha"><label class="cresce">Código da cliente<input inputmode="numeric" maxlength="4" data-codigo="${a.id}" value="${e.codigos[a.id] ?? ''}"></label>
            <button type="button" class="btn pequeno-btn" data-chegada="${a.id}">Confirmar chegada</button></div>
          <span class="mudo mini">O código só libera o pagamento. Não mede horário. Não conseguiu? <a href="#/ajuda?de=diarista&amp;atendimento=${a.id}">Avise o suporte</a>.</span>
          ${chaveDia(a.inicio) === chaveDia(ctx.agora()) ? html`<button type="button" class="btn contorno-neutro" data-ausencia="${a.id}">Cheguei e ninguém abriu</button>
            <span class="mudo mini">Espere ao menos 30 minutos e tente falar com o cliente. Você recebe a parte prevista na política de cancelamento.</span>` : ''}
          ${e.cancelar === a.id ? html`<form class="pilha-curta" data-cancelar-diarista="${a.id}">
              <label>Por que não vai poder ir? (o cliente não vê)<textarea name="motivo" maxlength="500" required></textarea></label>
              <span class="mudo mini">O cliente recebe tudo de volta e o app sugere outra profissional. Cancelar em cima da hora ou faltar com frequência pode levar ao descredenciamento.</span>
              <div class="grade2"><button type="button" class="btn contorno-neutro" data-manter-diarista>Voltar</button><button class="btn">Cancelar atendimento</button></div>
            </form>` : html`<button type="button" class="link-forte" data-abrir-cancelar="${a.id}">Não vou poder ir</button>`}
        </div>`)}
      ${e.okAvaliacao ? html`<p class="ok" role="status">${e.okAvaliacao}</p>` : ''}
      ${pendentesAval.length ? html`<h2 class="subtitulo">Avalie os clientes</h2>
        ${formAvaliacao(pendentesAval[0], `${pendentesAval[0].com} · ${dataCurta(pendentesAval[0].inicio)}`, 'Só a operação vê. Ex.: deixou os produtos, tratou bem, imóvel maior que o informado.')}
        ${pendentesAval.length > 1 ? html`<details class="pilha-curta"><summary class="pequeno link-forte">Mais ${pendentesAval.length - 1} para avaliar</summary>
          <div class="pilha" style="margin-top:10px">${pendentesAval.slice(1).map((p) => formAvaliacao(p, `${p.com} · ${dataCurta(p.inicio)}`, 'Só a operação vê.'))}</div></details>` : ''}` : ''}
      ${erro(e.erro)}`,

    agenda: () => {
      const hoje = ctx.agora();
      const horas = Array.from({ length: painel.janela.fim - painel.janela.inicio + 1 }, (_, i) => painel.janela.inicio + i);
      const dias = Array.from({ length: 14 }, (_, i) => { const d = new Date(hoje); d.setDate(d.getDate() + i + 1); return chaveDia(d); });
      const ocupados = new Set([...painel.pendentes, ...painel.agendados, ...painel.emAndamento].map((a) => chaveDia(a.inicio)));
      return html`
        ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
        <p class="mudo pequeno">Você escolhe os dias e horários. O DiaCerto funciona das ${painel.janela.inicio}h às ${painel.janela.fim}h.</p>
        ${painel.diarista.pausadoAte ? html`<p class="cartao aviso-texto">Perfil pausado até ${painel.diarista.pausadoAte.split('-').reverse().join('/')}: você não aparece na busca. <button type="button" class="link-forte" data-retomar>Retomar agora</button></p>` : ''}
        <form class="cartao pilha-curta" data-semana>
          <h2 class="subtitulo">Semana padrão</h2>
          <span class="mudo mini">Os dias marcados abrem sozinhos, toda semana. Para um dia diferente, use a lista abaixo.</span>
          ${[1, 2, 3, 4, 5, 6, 0].map((dia) => { const j = painel.diarista.agendaSemanal?.[dia]; return html`
            <div class="linha">
              <label class="aceite cresce"><input type="checkbox" name="dia-${dia}" ${j ? html`checked` : ''}><span>${DIAS_DA_SEMANA[dia]}</span></label>
              <select name="inicio-${dia}" aria-label="Início ${DIAS_DA_SEMANA[dia]}">${horas.map((h) => html`<option value="${h}" ${h === (j?.inicio ?? 8) ? html`selected` : ''}>${h}h</option>`)}</select>
              <select name="fim-${dia}" aria-label="Fim ${DIAS_DA_SEMANA[dia]}">${horas.map((h) => html`<option value="${h}" ${h === (j?.fim ?? 17) ? html`selected` : ''}>${h}h</option>`)}</select>
            </div>`; })}
          <button class="btn contorno">Salvar semana padrão</button>
        </form>
        ${dias.map((d) => {
          const j = painel.agenda[d];
          const ocupado = ocupados.has(d);
          const folga = (painel.diarista.folgas ?? []).includes(d);
          return html`<div class="cartao entre">
            <div class="pilha-curta"><strong class="pequeno">${dataLonga(d)}</strong>
              <span class="mudo mini">${ocupado ? 'Pedido ou atendimento neste dia' : (j ? `Livre, ${horario(j.inicio, j.fim)}` : folga ? 'Folga' : 'Fechado')}</span></div>
            <button type="button" class="chip ${j || ocupado ? html`ativo` : ''}" data-dia="${d}" data-aberto="${j ? 'sim' : 'nao'}" data-folga="${folga ? 'sim' : 'nao'}" ${ocupado ? html`disabled` : ''} aria-pressed="${Boolean(j)}">${ocupado ? 'Reservado' : (j ? 'Livre' : 'Fechado')}</button>
          </div>`;
        })}
        ${painel.diarista.pausadoAte ? '' : html`<form class="cartao pilha-curta" data-pausar>
          <h2 class="subtitulo">Férias ou pausa</h2>
          <label>Pausar o perfil até<input type="date" name="ate" required></label>
          <span class="mudo mini">Durante a pausa você não aparece na busca nem recebe pedidos. Atendimentos já marcados continuam.</span>
          <button class="btn contorno">Pausar</button>
        </form>`}`;
    },

    recebimentos: () => html`
      <div class="linha"><a class="link-forte" href="#/informe/${ctx.agora().getFullYear()}">Informe ${ctx.agora().getFullYear()}</a><a class="link-forte" href="#/meus-dados">Meus dados</a></div>
      <div class="cartao escuro pilha-curta">
        <span class="mini claro">Recebido este mês</span>
        <strong class="valor-grande">${moeda(painel.recebidoNoMes)}</strong>
        <span class="pequeno claro">${painel.atendimentosNoMes} ${painel.atendimentosNoMes === 1 ? 'repasse liberado' : 'repasses liberados'} no mês</span>
      </div>
      ${painel.aLiberar.length ? html`<h2 class="subtitulo">A liberar</h2>
        ${painel.aLiberar.map((a) => html`<div class="cartao entre pequeno"><span>${dataCurta(a.inicio)} · ${a.clienteNome}<span class="mudo mini bloco">Libera ${quando(a.repasse.liberarEm)}, se o cliente não contestar</span></span><strong>${moeda(a.valores.recebeDiarista)}</strong></div>`)}` : ''}
      ${painel.emAnalise.length ? html`<h2 class="subtitulo">Em análise</h2>
        ${painel.emAnalise.map((a) => html`<div class="cartao entre pequeno"><span>${dataCurta(a.inicio)} · ${a.clienteNome}<span class="mudo mini bloco">O cliente relatou um problema. A operação ouve você antes de decidir.</span></span><strong>${moeda(a.valores.recebeDiarista)}</strong></div>`)}` : ''}
      ${painel.ultimosRecebimentos.length ? html`<h2 class="subtitulo">Últimos repasses</h2>` : ''}
      ${painel.ultimosRecebimentos.map((a) => html`<div class="cartao entre pequeno"><span>${dataCurta(a.inicio)} · ${a.clienteNome}${a.modalidade === 'pacote' ? ' (pacote)' : ''}</span><strong>${moeda(a.valores.recebeDiarista)}</strong></div>`)}
      <p class="mudo mini">Avulso: o DiaCerto fica com ${percentual(painel.comissao.avulso)} do serviço. Pacote: ${percentual(painel.comissao.pacote)}. O transporte é todo seu e pode variar por região. Cada atendimento guarda os percentuais da época em que foi contratado.</p>`,

    precos: () => {
      const p = painel.diarista.precos;
      return html`
        <form class="pilha-curta" data-precos>
          <label>Diária de 8 horas<input name="diaria" inputmode="decimal" value="${(p.diaria / 100).toFixed(2).replace('.', ',')}"></label>
          <label>Meia diária de 4 horas<input name="meiaDiaria" inputmode="decimal" value="${(p.meiaDiaria / 100).toFixed(2).replace('.', ',')}"></label>
          <label>Transporte padrão<input name="transporte" inputmode="decimal" value="${(p.transporte / 100).toFixed(2).replace('.', ',')}"></label>
          ${camposTransportePorRegiao(painel.diarista.regioes, p)}
          <label>Desconto no pacote de ${painel.pacote.quantidade} (%)<input name="descontoPacote" inputmode="numeric" value="${Math.round(p.descontoPacote * 100)}"></label>
          <p class="mudo mini">Com esses valores, você recebe ${moeda(painel.simulacao.avulso.recebeDiarista)} por diária avulsa e ${moeda(painel.simulacao.pacote.recebeDiarista)} por diária no pacote (desconto de ${percentual(p.descontoPacote)}). Mínimo: diária ${moeda(painel.piso.diaria)}, meia diária ${moeda(painel.piso.meiaDiaria)}. Desconto do pacote até ${percentual(painel.pacote.descontoMaximo)}.</p>
          ${erro(e.erro)}${e.okPrecos ? html`<p class="ok" role="status">${e.okPrecos}</p>` : ''}
          <button class="btn">Salvar preços</button>
        </form>
        <form class="cartao pilha-curta" data-preferenciais>
          <h2 class="subtitulo">Regiões preferenciais</h2>
          <div class="chips">${painel.diarista.regioes.map((r) => html`<label class="marcavel"><input type="checkbox" name="preferenciais" value="${r}" ${(painel.diarista.regioesPreferenciais ?? []).includes(r) ? html`checked` : ''}><span>${r}</span></label>`)}</div>
          <span class="mudo mini">Escolha até ${painel.preferenciaisMaximo} onde você prefere trabalhar. Quem busca nessas regiões vê você primeiro; nas outras que você atende, continua aparecendo. Para mudar as regiões que você atende, fale com a operação.</span>
          ${e.okPreferenciais ? html`<p class="ok" role="status">${e.okPreferenciais}</p>` : ''}
          <button class="btn contorno">Salvar regiões preferenciais</button>
        </form>
        ${bloqueios.length ? html`<section class="cartao pilha-curta"><h2 class="subtitulo">Clientes bloqueados</h2>
          ${bloqueios.map((b) => html`<div class="entre pequeno"><span>${b.nome}</span><button type="button" class="link-forte" data-desbloquear="${b.clienteId}">Desbloquear</button></div>`)}
          <span class="mudo mini">Quem você bloqueia não vê você na busca e não consegue pedir. Ninguém fica sabendo do bloqueio.</span></section>` : ''}
        <form class="cartao pilha-curta" data-preferencias>
          <h2 class="subtitulo">Produtos de limpeza</h2>
          <label class="aceite"><input type="checkbox" name="levaMateriais" ${painel.diarista.levaMateriais ? html`checked` : ''}><span>Posso levar os produtos de limpeza quando o cliente pedir</span></label>
          <span class="mudo mini">Os equipamentos (aspirador, rodo, balde) continuam por conta do cliente. Você vê no pedido o que ele escolheu antes de aceitar.</span>
          ${e.okPreferencias ? html`<p class="ok" role="status">${e.okPreferencias}</p>` : ''}
          <button class="btn contorno">Salvar</button>
        </form>`;
    },
  };

  return {
    html: html`
      <header class="topo entre"><h1 class="titulo">Olá, ${primeiro}</h1><a class="link-forte" href="#/">Sair</a></header>
      <nav class="abas" aria-label="Seções">
        ${ABAS.map(([k, r]) => html`<a href="#/diarista/${k}" class="${k === aba ? html`ativa` : ''}" ${k === aba ? html`aria-current="page"` : ''}>${r}${k === 'pedidos' && painel.pendentes.length ? html` <span class="contador">${painel.pendentes.length}</span>` : ''}</a>`)}
      </nav>
      ${abaixoDoPiso ? html`<p class="cartao aviso-texto">O mínimo da plataforma mudou para diária ${moeda(painel.piso.diaria)} e meia diária ${moeda(painel.piso.meiaDiaria)}. Ajuste os seus preços na aba <a href="#/diarista/precos">Preços</a>.</p>` : ''}
      <section class="pilha">${(conteudo[aba] ?? conteudo.pedidos)()}</section>
      ${ajuda('Algum problema em um atendimento? A operação ouve as duas partes.', '#/ajuda?de=diarista')}
      <p class="mudo pequeno">Dúvidas sobre repasse, regiões ou cancelamento: <a href="#/perguntas?para=profissional">perguntas frequentes</a>.</p>`,
    ligar(raiz) {
      const agir = async (fn) => { e.erro = ''; e.okPrecos = ''; e.okAvaliacao = ''; e.okPreferencias = ''; e.ok = ''; try { await fn(); } catch (falha) { e.erro = falha.message; } ctx.redesenhar(); };
      ligarAvaliacoes(raiz, (p) => agir(async () => { await ctx.casos.avaliarCliente({ ...p, diaristaId: id }); e.okAvaliacao = 'Avaliação enviada.'; }));
      raiz.querySelectorAll('[data-responder]').forEach((b) => b.addEventListener('click', () => agir(() =>
        ctx.casos.responderPedido({ atendimentoId: b.dataset.responder, diaristaId: id, aceitar: b.dataset.aceitar === 'sim' }))));
      raiz.querySelectorAll('[data-ouvir]').forEach((b) => b.addEventListener('click', () => {
        const a = painel.pendentes.find((x) => x.id === b.dataset.ouvir);
        if (!falar(textoDoPedido(a))) { e.erro = 'Este aparelho não tem leitura em voz alta.'; ctx.redesenhar(); }
      }));
      raiz.querySelectorAll('[data-codigo]').forEach((i) => i.addEventListener('input', () => { e.codigos[i.dataset.codigo] = i.value; }));
      raiz.querySelectorAll('[data-chegada]').forEach((b) => b.addEventListener('click', () => agir(() =>
        ctx.casos.confirmarChegada({ atendimentoId: b.dataset.chegada, codigo: e.codigos[b.dataset.chegada] ?? '' }))));
      ligarMedidas(raiz, ctx, agir, pessoa);
      ligarIndicacoes(raiz, (m) => { e.okIndicacao = m; ctx.redesenhar(); });
      raiz.querySelectorAll('[data-bloquear]').forEach((b) => b.addEventListener('click', () => agir(async () => {
        await ctx.casos.bloquearCliente({ diaristaId: id, clienteId: b.dataset.bloquear }); e.ok = 'Cliente bloqueado. O pedido foi recusado.';
      })));
      raiz.querySelectorAll('[data-desbloquear]').forEach((b) => b.addEventListener('click', () => agir(() => ctx.casos.desbloquearCliente({ diaristaId: id, clienteId: b.dataset.desbloquear }))));
      raiz.querySelectorAll('[data-abrir-cancelar]').forEach((b) => b.addEventListener('click', () => { e.cancelar = b.dataset.abrirCancelar; ctx.redesenhar(); }));
      raiz.querySelector('[data-manter-diarista]')?.addEventListener('click', () => { e.cancelar = null; ctx.redesenhar(); });
      raiz.querySelector('[data-cancelar-diarista]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const atendimentoId = ev.currentTarget.dataset.cancelarDiarista;
        const motivo = String(new FormData(ev.currentTarget).get('motivo') ?? '');
        agir(async () => { await ctx.casos.cancelarPelaDiarista({ atendimentoId, diaristaId: id, motivo }); e.cancelar = null; e.ok = 'Atendimento cancelado. O cliente foi avisado.'; });
      });
      raiz.querySelectorAll('[data-ausencia]').forEach((b) => b.addEventListener('click', () => agir(async () => {
        await ctx.casos.registrarAusenciaDoCliente({ atendimentoId: b.dataset.ausencia, diaristaId: id });
        e.ok = 'Ausência registrada. O cliente e a operação foram avisados.';
      })));
      raiz.querySelectorAll('[data-concluir]').forEach((b) => b.addEventListener('click', () => agir(() =>
        ctx.casos.concluirAtendimento({ atendimentoId: b.dataset.concluir }))));
      raiz.querySelector('[data-preferencias]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const leva = new FormData(ev.currentTarget).has('levaMateriais');
        agir(async () => { await ctx.casos.atualizarPreferencias(id, { levaMateriais: leva }); e.okPreferencias = 'Preferência salva.'; });
      });
      // dia aberto vira folga; folga volta a abrir; dia fechado abre avulso (8h às 17h)
      raiz.querySelectorAll('[data-dia]').forEach((b) => b.addEventListener('click', () => agir(() => {
        const dia = b.dataset.dia;
        if (b.dataset.aberto === 'sim') return ctx.casos.marcarFolga(id, dia, true);
        if (b.dataset.folga === 'sim') return ctx.casos.marcarFolga(id, dia, false);
        return ctx.casos.definirDisponibilidade(id, dia, { inicio: 8, fim: 17 });
      })));
      raiz.querySelector('[data-semana]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const semana = {};
        for (let dia = 0; dia <= 6; dia++) if (f.has(`dia-${dia}`)) semana[dia] = { inicio: Number(f.get(`inicio-${dia}`)), fim: Number(f.get(`fim-${dia}`)) };
        agir(async () => { await ctx.casos.definirAgendaSemanal(id, semana); e.ok = 'Semana padrão salva.'; });
      });
      raiz.querySelector('[data-pausar]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const ate = String(new FormData(ev.currentTarget).get('ate') ?? '');
        agir(async () => { const r = await ctx.casos.pausarPerfil(id, ate); e.ok = `Perfil pausado.${r.marcados ? ` Você tem ${r.marcados} atendimento(s) marcado(s) no período, que continuam.` : ''}`; });
      });
      raiz.querySelector('[data-retomar]')?.addEventListener('click', () => agir(() => ctx.casos.pausarPerfil(id, null)));
      raiz.querySelectorAll('[data-serie]').forEach((b) => b.addEventListener('click', () => agir(async () => {
        const r = await ctx.casos.responderSerie({ recorrenciaId: b.dataset.serie, diaristaId: id, aceitar: true });
        e.ok = `${r.respondidos} pedidos aceitos.`;
      })));
      raiz.querySelector('[data-preferenciais]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const escolhidas = new FormData(ev.currentTarget).getAll('preferenciais');
        agir(async () => {
          await ctx.casos.definirRegioesPreferenciais(id, escolhidas);
          e.okPreferenciais = 'Regiões preferenciais salvas.';
        });
      });
      raiz.querySelector('[data-precos]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        agir(async () => {
          await ctx.casos.atualizarPrecos(id, {
            diaria: lerReais(f.get('diaria')), meiaDiaria: lerReais(f.get('meiaDiaria')),
            transporte: lerReais(f.get('transporte')), transportePorRegiao: lerTransportePorRegiao(f, painel.diarista.regioes),
            descontoPacote: Number(f.get('descontoPacote')) / 100,
          });
          e.okPrecos = 'Preços salvos.';
        });
      });
    },
  };
}
