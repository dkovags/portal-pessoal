import { html } from '../html.js';
import { erro } from '../componentes.js';
import { moeda, dataCurta, horario } from '../formatos.js';
import { TIPOS_OCORRENCIA, GRAVIDADES, ABERTO_POR, PAPEIS, REGIOES_PILOTO, CANCELADO_POR, SITUACOES, SITUACOES_DE_COBERTURA } from '../../dominio/index.js';
import { abaParametros } from './parametros-operacao.js';
import { abaCupons } from './cupons-operacao.js';
import { abaRegulamento, abaAuditoria } from './regulamento-operacao.js';
import { abaTitular, abaReceita } from './titular-operacao.js';
import { abaDuvidas, abaPerguntasFrequentes } from './ajuda-operacao.js';

const ABAS = [['cadastros', 'Cadastros'], ['atendimentos', 'Atendimentos'], ['ocorrencias', 'Ocorrências'], ['duvidas', 'Dúvidas'], ['faq', 'Perguntas frequentes'], ['indicadores', 'Indicadores'], ['cupons', 'Cupons'], ['parametros', 'Parâmetros'], ['regulamento', 'Regulamento'], ['titular', 'LGPD'], ['receita', 'Receita'], ['acessos', 'Acessos'], ['auditoria', 'Auditoria']];
const STATUS_AT = { solicitado: 'Aguardando aceite', aceito: 'Confirmado', em_andamento: 'Em andamento', concluido: 'Concluído', recusado: 'Recusado', cancelado: 'Cancelado' };
const PENDENCIA = { sem_acolhimento: 'Sem acolhimento no prazo', acao_vencida: 'Próxima ação vencida' };

const ROTULO = { contato: 'Pediu contato', em_cadastro: 'Em cadastro', aprovada: 'Aprovada', reprovada: 'Reprovada' };
const celularFormatado = (c) => (c.length === 11 ? `(${c.slice(0, 2)}) ${c.slice(2, 7)}-${c.slice(7)}` : `(${c.slice(0, 2)}) ${c.slice(2, 6)}-${c.slice(6)}`);

async function abaCadastros(ctx) {
  const lista = await ctx.casos.listarCandidaturas();
  const indicacoes = ctx.casos.indicacoesDeProfissionais ? await ctx.casos.indicacoesDeProfissionais() : [];
  const semCpf = lista.filter((c) => c.status === 'aprovada' && !c.cpf).length;
  const e = ctx.estado('operacao', { nome: '', celular: '', erro: '' });
  return {
    html: html`
      <section class="pilha">
        ${lista.length === 0 ? html`<p class="cartao mudo">Nenhuma candidatura ainda.</p>` : ''}
        ${semCpf ? html`<p class="cartao aviso-texto pequeno">${semCpf} ${semCpf === 1 ? 'profissional aprovada está' : 'profissionais aprovadas estão'} sem CPF registrado. Abra o cadastro e registre, para o informe de rendimentos e a conferência de indicações.</p>` : ''}
        ${lista.map((c) => html`
          <a class="cartao pilha-curta" href="#/operacao/cadastro/${c.id}">
            <div class="entre"><strong>${c.nome}</strong><span class="etiqueta ${c.status === 'reprovada' ? html`neutra` : ''}">${ROTULO[c.status]}${c.status === 'aprovada' && !c.cpf ? ' · sem CPF' : ''}</span></div>
            <span class="mudo pequeno">${celularFormatado(c.celular)} · ${c.regioes.join(', ') || 'região não informada'}</span>
            ${c.status === 'contato' || c.status === 'em_cadastro'
              ? html`<span class="mudo mini">${c.pendencias.length ? `${c.pendencias.length} ${c.pendencias.length === 1 ? 'pendência' : 'pendências'} para aprovar` : 'Pronta para aprovar'}</span>` : ''}
          </a>`)}
      </section>
      ${indicacoes.length ? html`<section class="pilha-curta">
        <h2 class="subtitulo">Indicações de profissionais</h2>
        <span class="mudo mini">Bônus pagos: ${indicacoes.filter((i) => i.situacao === 'bonus_pago').length}, total ${moeda(indicacoes.reduce((s, i) => s + (i.situacao === 'bonus_pago' ? i.bonus : 0), 0))}. O sistema confere a qualificação quando esta tela ou a da profissional é aberta.</span>
        ${indicacoes.map((i) => html`<div class="cartao pilha-curta pequeno">
          <div class="entre"><span><strong>${i.nome || 'Candidata'}</strong>, indicada por ${i.indicadora}</span><span class="etiqueta ${i.situacao === 'bonus_pago' ? '' : html`neutra`}">${i.rotulo}</span></div>
          <span class="mudo mini">${i.servicosPrestados} serviços prestados${i.progresso ? ` · ${i.progresso.atendimentos}/${i.progresso.metaAtendimentos} atendimentos válidos, ${i.progresso.clientes}/${i.progresso.metaClientes} clientes, média ${i.media === null ? 'sem avaliações' : String(i.media).replace('.', ',')}${i.progresso.semGraves ? '' : ', com ocorrência grave'}` : ''}${i.situacao === 'em_qualificacao' ? ` · prazo ${new Date(i.prazoAte).toLocaleDateString('pt-BR')}` : ''}${i.motivo ? ` · ${i.motivo}` : ''}</span>
        </div>`)}
      </section>` : ''}
      <form class="cartao pilha-curta" data-novo>
        <h2 class="subtitulo">Começar um cadastro agora</h2>
        <label>Nome completo<input name="nome" value="${e.nome}" required></label>
        <label>WhatsApp com DDD<input name="celular" inputmode="tel" value="${e.celular}" required></label>
        ${erro(e.erro)}
        <button class="btn">Iniciar cadastro assistido</button>
      </form>`,
    ligar(raiz) {
      raiz.querySelector('[data-novo]').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        Object.assign(e, { nome: f.get('nome'), celular: f.get('celular'), erro: '' });
        try {
          const c = await ctx.casos.iniciarCadastro({ nome: e.nome, celular: e.celular });
          Object.assign(e, { nome: '', celular: '' });
          return ctx.ir(`#/operacao/cadastro/${c.id}`);
        } catch (falha) { e.erro = falha.message; }
        ctx.redesenhar();
      });
    },
  };
}

async function abaAtendimentos(ctx, rota) {
  const status = rota.query.status ?? 'todos';
  const lista = await ctx.casos.listarAtendimentosOperacao({ status });
  const filtros = [['todos', 'Todos'], ...Object.entries(STATUS_AT)];
  return { html: html`
    <nav class="chips" aria-label="Situação">${filtros.map(([k, r]) => html`<a class="chip ${k === status ? html`ativo` : ''}" href="#/operacao/atendimentos?status=${k}">${r}</a>`)}</nav>
    <section class="pilha">
      ${lista.length === 0 ? html`<p class="cartao mudo">Nenhum atendimento nessa situação.</p>` : ''}
      ${lista.map((a) => html`
        <a class="cartao pilha-curta" href="#/operacao/atendimento/${a.id}">
          <div class="entre"><strong class="pequeno">${dataCurta(a.inicio)} · ${horario(a.horaInicio, a.horaFim)}</strong><span class="etiqueta ${['cancelado', 'recusado'].includes(a.status) ? html`neutra` : ''}">${STATUS_AT[a.status]}</span></div>
          <span class="mudo pequeno">${a.clienteNome} com ${a.diaristaNome} · ${a.modalidade === 'pacote' ? 'pacote' : 'avulso'} · ${moeda(a.valores.totalCliente)}</span>
          ${a.cancelamento ? html`<span class="mini mudo">${CANCELADO_POR[a.cancelamento.por]}${a.cancelamento.tardio ? ', em cima da hora' : ''}${a.substitutoId ? ' · substituído' : ''}</span>` : ''}
          ${a.ocorrencias ? html`<span class="mini desconto">${a.ocorrencias} ${a.ocorrencias === 1 ? 'ocorrência' : 'ocorrências'}</span>` : ''}
        </a>`)}
    </section>` };
}

async function abaOcorrencias(ctx, rota) {
  const status = rota.query.status ?? 'aberta';
  const lista = await ctx.casos.listarOcorrencias({ status });
  return { html: html`
    <nav class="chips" aria-label="Situação">${[['aberta', 'Abertas'], ['resolvida', 'Resolvidas'], ['todas', 'Todas']].map(([k, r]) => html`<a class="chip ${k === status ? html`ativo` : ''}" href="#/operacao/ocorrencias?status=${k}">${r}</a>`)}</nav>
    <section class="pilha">
      ${lista.length === 0 ? html`<p class="cartao mudo">Nenhuma ocorrência ${status === 'aberta' ? 'aberta' : 'aqui'}.</p>` : ''}
      ${lista.map((o) => html`
        <a class="cartao pilha-curta ${o.status === 'aberta' && o.gravidade === 'grave' ? html`alerta` : ''}" href="#/operacao/atendimento/${o.atendimentoId}">
          <div class="entre"><strong class="pequeno">${TIPOS_OCORRENCIA[o.tipo]} · ${GRAVIDADES[o.gravidade]}</strong>
            <span class="etiqueta ${o.status === 'resolvida' ? html`neutra` : ''}">${o.status === 'aberta' ? `Aberta há ${o.horasAberta}h` : 'Resolvida'}</span></div>
          <span class="mudo pequeno">${o.descricao}</span>
          ${o.atendimento ? html`<span class="mudo mini">${o.atendimento.clienteNome} com ${o.atendimento.diaristaNome}, ${dataCurta(o.atendimento.inicio)} · relatado por ${ABERTO_POR[o.abertoPor].toLowerCase()}</span>` : ''}
          ${o.reembolso ? html`<span class="mini desconto">Reembolso de ${moeda(o.reembolso)}</span>` : ''}
          ${o.pendencia ? html`<span class="mini alerta-texto"><strong>${PENDENCIA[o.pendencia]}</strong></span>`
            : o.status === 'aberta' && o.acolhidaEm ? html`<span class="mudo mini">Responsável: ${o.responsavel}. Próxima ação até ${new Date(o.proximaAcaoAte).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.</span>` : ''}
        </a>`)}
    </section>` };
}

function valorIndicador(i) {
  if (i.valor === null) return '–';
  if (i.formato === 'percentual') return `${Math.round(i.valor * 100)}%`;
  if (i.formato === 'reais') return moeda(i.valor);
  return String(i.valor);
}

async function abaIndicadores(ctx) {
  const [r, cobertura] = await Promise.all([ctx.casos.indicadoresDoPiloto(), ctx.casos.coberturaDasRegioes()]);
  return { html: html`
    <section class="grade2">
      <div class="cartao pilha-curta"><span class="mudo mini">Atendimentos concluídos no mês</span><strong class="preco">${r.mes.atendimentos}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Receita da plataforma no mês</span><strong class="preco">${moeda(r.mes.receita)}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Transacionado no mês</span><strong class="preco">${moeda(r.mes.transacionado)}</strong></div>
      <div class="cartao pilha-curta"><span class="mudo mini">Reembolsos no mês</span><strong class="preco">${moeda(r.mes.reembolsos)}</strong></div>
    </section>
    <h2 class="subtitulo">Critérios de interrupção</h2>
    <section class="pilha">
      ${r.indicadores.map((i) => html`
        <div class="cartao pilha-curta indicador ${i.faixa}">
          <div class="entre"><strong class="pequeno">${i.rotulo}</strong><strong class="preco">${valorIndicador(i)}</strong></div>
          <span class="semaforo ${i.faixa}">${SITUACOES[i.faixa]}</span>
          <span class="mudo mini">${i.regra}</span>
          <span class="mudo mini">${i.faixas}</span>
          ${i.faixa === 'amarelo' ? html`<span class="mini"><strong>Registre a ação, o responsável e o prazo da nova avaliação.</strong></span>` : ''}
        </div>`)}
    </section>
    <h2 class="subtitulo">Cobertura por região</h2>
    <section class="cartao pilha-curta">
      <table class="tabela pequeno"><thead><tr><th scope="col">Região</th><th scope="col">Principal (preferencial)</th><th scope="col">Alternativa (só atende)</th><th scope="col">Situação</th></tr></thead>
        <tbody>${cobertura.map((c) => html`<tr class="${c.situacao === 'principal_e_alternativa' ? '' : html`alerta`}"><td>${c.regiao}${c.nucleo ? '' : ' (2º momento)'}</td><td>${c.principais.map((d) => d.nome).join(', ') || '–'}</td><td>${c.alternativas.map((d) => d.nome).join(', ') || '–'}</td><td>${SITUACOES_DE_COBERTURA[c.situacao]}</td></tr>`)}</tbody></table>
      <span class="mudo mini">Só profissionais disponíveis (sem pausa nem medida em vigor). Anuncie apenas regiões com cobertura principal e alternativa; ter duas cadastradas não garante substituição no mesmo dia.</span>
    </section>
    <h2 class="subtitulo">Duplas sem nova reserva</h2>
    <section class="cartao pilha-curta">
      ${r.semNovaReserva.length === 0 ? html`<span class="mudo pequeno">Nenhuma dupla com 2 ou mais atendimentos parada há 30 dias.</span>` : html`
      <table class="tabela pequeno"><thead><tr><th scope="col">Cliente e profissional</th><th scope="col">Último atendimento</th></tr></thead>
        <tbody>${r.semNovaReserva.map((d) => html`<tr><td>${d.cliente} · ${d.diarista}</td><td>${new Date(d.ultimoAtendimento).toLocaleDateString('pt-BR')}</td></tr>`)}</tbody></table>`}
      <span class="mudo mini">Investigue a causa com as partes (preço, agenda, mudança de necessidade, insatisfação ou contratação direta, se informada). Sem nova reserva não prova contratação por fora.</span>
    </section>
    <h2 class="subtitulo">Resultado acumulado do piloto</h2>
    <section class="cartao pilha-curta pequeno">
      <div class="entre"><span>Margem dos atendimentos concluídos</span><span>${moeda(r.resultado.margem)}</span></div>
      <div class="entre"><span>Reembolsos</span><span>− ${moeda(r.resultado.reembolsos)}</span></div>
      <div class="entre"><span>Custo fixo e divulgação (${r.resultado.meses} ${r.resultado.meses === 1 ? 'mês' : 'meses'})</span><span>− ${moeda(r.resultado.fixos)}</span></div>
      <div class="entre total"><span>Resultado</span><span>${moeda(r.resultado.resultado)}</span></div>
      <span class="mudo mini">Teto de perda: ${moeda(r.resultado.teto)}. Teto, custo fixo e divulgação ficam na aba Parâmetros.</span>
    </section>
    <h2 class="subtitulo">Frequência por dupla</h2>
    <section class="cartao pilha-curta">
      ${r.pares.length === 0 ? html`<span class="mudo pequeno">Nenhuma dupla com atendimento ainda.</span>` : html`
      <table class="tabela pequeno"><thead><tr><th scope="col">Cliente e profissional</th><th scope="col">Concluídos</th><th scope="col">5 semanas</th><th scope="col">No limite</th></tr></thead>
        <tbody>${r.pares.map((d) => html`<tr class="${d.semanasNoLimite >= 3 ? html`alerta` : ''}"><td>${d.cliente} · ${d.diarista}</td><td>${d.concluidos}</td><td>${d.ultimas4Semanas} (${String(d.mediaSemanal).replace('.', ',')}/sem)</td><td>${d.semanasNoLimite} sem.</td></tr>`)}</tbody></table>`}
      <span class="mudo mini">Atendimentos marcados ou feitos nas últimas 5 semanas (as 4 fechadas e a atual). "No limite": semanas com o máximo permitido para a mesma dupla.${r.totalDePares > r.pares.length ? ` Mostrando ${r.pares.length} de ${r.totalDePares}.` : ''}</span>
    </section>
    <p class="mudo mini">Faixas e custos variáveis são as hipóteses do documento do piloto, em src/dominio/parametros.js; comissão, taxas, piso e o orçamento do piloto seguem a aba Parâmetros. Com poucos atendimentos, os números ainda dizem pouco.</p>` };
}

export async function telaOperacao(ctx, rota) {
  const aba = ABAS.some(([k]) => k === rota.params[0]) ? rota.params[0] : 'cadastros';
  const conteudo = await { cadastros: abaCadastros, atendimentos: abaAtendimentos, ocorrencias: abaOcorrencias, duvidas: abaDuvidas, faq: abaPerguntasFrequentes, indicadores: abaIndicadores, cupons: abaCupons, parametros: abaParametros, regulamento: abaRegulamento, titular: abaTitular, receita: abaReceita, acessos: abaAcessos, auditoria: abaAuditoria }[aba](ctx, rota);
  return {
    html: html`
      <header class="topo entre"><h1 class="titulo">Operação</h1><a class="link-forte" href="#/">Início</a></header>
      <nav class="abas" aria-label="Seções da operação">
        ${ABAS.map(([k, r]) => html`<a href="#/operacao/${k}" class="${k === aba ? html`ativa` : ''}" ${k === aba ? html`aria-current="page"` : ''}>${r}</a>`)}
      </nav>
      ${conteudo.html}`,
    ligar: conteudo.ligar,
  };
}

async function abaAcessos(ctx) {
  const dados = await ctx.casos.listarAcessos();
  const e = ctx.estado('acessos', { erro: '', ok: '', cliente: { nome: '', endereco: '', regiao: REGIOES_PILOTO[0], email: '' }, vinculo: { email: '', diaristaId: '' }, outro: { email: '', papel: 'cliente', clienteId: '' } });
  const opcao = (v, r, atual) => html`<option value="${v}" ${v === atual ? html`selected` : ''}>${r}</option>`;
  return {
    html: html`
      ${e.ok ? html`<p class="ok" role="status">${e.ok}</p>` : ''}${erro(e.erro)}
      <section class="pilha">
        <h2 class="subtitulo">Quem tem acesso</h2>
        ${dados.perfis.map((p) => html`
          <div class="cartao entre">
            <div class="pilha-curta"><strong class="pequeno">${p.email}</strong>
              <span class="mudo mini">${PAPEIS[p.papel]}${p.nome ? ` · ${p.nome}` : ''}</span></div>
            <button type="button" class="chip" data-remover="${p.email}" aria-label="Remover acesso de ${p.email}">Remover</button>
          </div>`)}
      </section>

      <form class="cartao pilha-curta" data-cliente>
        <h2 class="subtitulo">Cadastrar cliente</h2>
        <label>Nome<input name="nome" value="${e.cliente.nome}" required></label>
        <label>Endereço (quadra, bloco, apartamento)<input name="endereco" value="${e.cliente.endereco}" required></label>
        <label>Região<select name="regiao">${REGIOES_PILOTO.map((r) => opcao(r, r, e.cliente.regiao))}</select></label>
        <label>E-mail da conta Google (para entrar no DiaCerto)<input name="email" type="email" value="${e.cliente.email}" placeholder="opcional"></label>
        <button class="btn">Cadastrar cliente</button>
      </form>

      <form class="cartao pilha-curta" data-vinculo>
        <h2 class="subtitulo">Dar acesso a uma diarista</h2>
        ${dados.diaristasSemAcesso.length ? html`
          <label>Profissional<select name="diaristaId">${dados.diaristasSemAcesso.map((d) => opcao(d.id, d.nome, e.vinculo.diaristaId))}</select></label>
          <label>E-mail da conta Google dela<input name="email" type="email" value="${e.vinculo.email}" required></label>
          <button class="btn">Dar acesso</button>`
          : html`<p class="mudo pequeno">Todas as profissionais aprovadas já têm acesso. Novas profissionais entram pelo cadastro assistido.</p>`}
      </form>

      <form class="cartao pilha-curta" data-outro>
        <h2 class="subtitulo">Outros acessos</h2>
        <label>Papel<select name="papel">${['cliente', 'operacao'].map((k) => opcao(k, PAPEIS[k], e.outro.papel))}</select></label>
        ${e.outro.papel === 'cliente' ? html`<label>Cliente já cadastrado
          <select name="clienteId">${dados.clientesSemAcesso.map((c) => opcao(c.id, `${c.nome} (${c.regiao})`, e.outro.clienteId))}</select></label>` : ''}
        <label>E-mail da conta Google<input name="email" type="email" value="${e.outro.email}" required></label>
        <span class="mudo mini">Operação vê e altera tudo, inclusive os acessos. Dê esse papel só a sócios e a quem atende.</span>
        <button class="btn contorno">Dar acesso</button>
      </form>`,
    ligar(raiz) {
      const agir = async (fn, ok) => { e.erro = ''; e.ok = ''; try { await fn(); e.ok = ok; } catch (falha) { e.erro = falha.message; } ctx.redesenhar(); };
      const dadosDe = (form) => Object.fromEntries(new FormData(form));
      raiz.querySelector('[data-cliente]').addEventListener('submit', (ev) => {
        ev.preventDefault(); e.cliente = dadosDe(ev.currentTarget);
        agir(async () => { await ctx.casos.cadastrarCliente({ ...e.cliente, email: e.cliente.email || null }); e.cliente = { nome: '', endereco: '', regiao: REGIOES_PILOTO[0], email: '' }; }, 'Cliente cadastrado.');
      });
      raiz.querySelector('[data-vinculo]').addEventListener('submit', (ev) => {
        ev.preventDefault(); e.vinculo = dadosDe(ev.currentTarget);
        if (!e.vinculo.diaristaId) return;
        agir(async () => { await ctx.casos.concederAcesso({ email: e.vinculo.email, papel: 'diarista', diaristaId: e.vinculo.diaristaId }); e.vinculo = { email: '', diaristaId: '' }; }, 'Acesso liberado.');
      });
      const outro = raiz.querySelector('[data-outro]');
      outro.querySelector('[name=papel]').addEventListener('change', (ev) => { e.outro = { ...dadosDe(outro), papel: ev.target.value }; ctx.redesenhar(); });
      outro.addEventListener('submit', (ev) => {
        ev.preventDefault(); e.outro = dadosDe(outro);
        agir(async () => { await ctx.casos.concederAcesso({ email: e.outro.email, papel: e.outro.papel, clienteId: e.outro.clienteId || null }); e.outro = { email: '', papel: 'cliente', clienteId: '' }; }, 'Acesso liberado.');
      });
      raiz.querySelectorAll('[data-remover]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.confirmar !== 'sim') { b.dataset.confirmar = 'sim'; b.textContent = 'Confirmar remoção'; b.classList.add('ativo'); return; }
        agir(() => ctx.casos.removerAcesso({ email: b.dataset.remover }), 'Acesso removido.');
      }));
    },
  };
}
