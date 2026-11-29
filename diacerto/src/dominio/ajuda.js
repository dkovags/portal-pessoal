// Perguntas frequentes, base de respostas e registro de dúvidas.
// A base é a fonte única: a página de perguntas frequentes mostra só o que está aprovado, e o
// futuro chatbot vai consultar a mesma base. As dúvidas registradas não identificam ninguém:
// contatos são ocultados e o texto é curto. Nada aqui decide reembolso, medida ou ocorrência.
import { RegraDeNegocioViolada } from './erros.js';
import { ocultarContato } from './mensagem.js';

export const CATEGORIAS_DE_AJUDA = Object.freeze({
  como_funciona: 'Como funciona', preco: 'Preço e taxas', pagamento: 'Pagamento', cancelamento: 'Cancelamento e faltas',
  pacote: 'Pacote e recorrência', regioes: 'Regiões', seguranca: 'Segurança e problemas', profissionais: 'Para profissionais',
  dados: 'Dados pessoais', avaliacoes: 'Avaliações', outro: 'Outros assuntos',
});
export const PUBLICOS_DE_AJUDA = Object.freeze({ todos: 'Todos', cliente: 'Clientes', profissional: 'Profissionais' });
export const SITUACOES_DE_RESPOSTA = Object.freeze({ rascunho: 'Rascunho', aprovada: 'Aprovada', aposentada: 'Aposentada' });
export const CANAIS_DE_DUVIDA = Object.freeze({ whatsapp: 'WhatsApp', app: 'Aplicativo', email: 'E-mail', telefone: 'Telefone', outro: 'Outro' });
export const PERFIS_DE_DUVIDA = Object.freeze({ cliente: 'Cliente', profissional: 'Profissional', visitante: 'Visitante' });

const texto = (v, min, max, codigo, mensagem) => {
  const t = String(v ?? '').trim().replace(/\s+\n/g, '\n');
  if (t.length < min || t.length > max) throw new RegraDeNegocioViolada(codigo, mensagem);
  return t;
};
const daLista = (lista, v, codigo, mensagem) => {
  if (!Object.hasOwn(lista, v)) throw new RegraDeNegocioViolada(codigo, mensagem);
  return v;
};

/**
 * Cria ou edita uma resposta da base. Toda edição volta para rascunho: só a operação aprova,
 * e a página pública nunca mostra um texto que ninguém conferiu.
 * @param {any} anterior resposta existente ou null
 * @param {{id:string, pergunta:string, variacoes?:string[]|string, resposta:string, fonte?:string, categoria:string, publico?:string, ordem?:number, autor:string, agora:Date}} d
 */
export function salvarResposta(anterior, d) {
  const variacoes = (Array.isArray(d.variacoes) ? d.variacoes : String(d.variacoes ?? '').split('\n'))
    .map((v) => String(v).trim()).filter(Boolean).slice(0, 10).map((v) => v.slice(0, 200));
  const r = {
    id: d.id,
    pergunta: texto(d.pergunta, 5, 200, 'PERGUNTA', 'Escreva a pergunta (5 a 200 caracteres).'),
    variacoes,
    resposta: texto(d.resposta, 20, 2000, 'RESPOSTA', 'Escreva a resposta (20 a 2.000 caracteres).'),
    fonte: String(d.fonte ?? '').trim().slice(0, 200),
    categoria: daLista(CATEGORIAS_DE_AJUDA, d.categoria, 'CATEGORIA', 'Categoria inválida.'),
    publico: daLista(PUBLICOS_DE_AJUDA, d.publico ?? 'todos', 'PUBLICO', 'Público inválido.'),
    ordem: Number.isInteger(Number(d.ordem)) ? Number(d.ordem) : (anterior?.ordem ?? 100),
    situacao: 'rascunho',
    criadaEm: anterior?.criadaEm ?? d.agora,
    atualizadaEm: d.agora,
    atualizadaPor: d.autor,
    aprovadaEm: null,
    aprovadaPor: null,
    versao: (anterior?.versao ?? 0) + 1,
  };
  if (!r.fonte) throw new RegraDeNegocioViolada('FONTE', 'Indique a fonte da resposta (regra, termo ou política).');
  return r;
}

/** Aprova uma resposta em rascunho. */
export function aprovarResposta(r, { autor, agora }) {
  if (r.situacao !== 'rascunho') throw new RegraDeNegocioViolada('SITUACAO', 'Só uma resposta em rascunho pode ser aprovada.');
  return { ...r, situacao: 'aprovada', aprovadaEm: agora, aprovadaPor: autor };
}

/** Tira uma resposta da página sem apagar o histórico. */
export function aposentarResposta(r, { autor, agora }) {
  if (r.situacao === 'aposentada') throw new RegraDeNegocioViolada('SITUACAO', 'Esta resposta já está aposentada.');
  return { ...r, situacao: 'aposentada', atualizadaEm: agora, atualizadaPor: autor };
}

const normalizar = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ');
const PALAVRAS_VAZIAS = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'um', 'uma', 'para', 'por', 'com', 'que', 'se', 'eu', 'meu', 'minha', 'como', 'qual', 'quando', 'posso', 'tem', 'ser', 'e']);
const palavras = (s) => normalizar(s).split(' ').filter((p) => p.length > 1 && !PALAVRAS_VAZIAS.has(p));

/**
 * Busca simples nas respostas aprovadas: pontua palavras na pergunta e nas variações (peso 3) e na
 * resposta (peso 1), sem acento e sem diferenciar maiúsculas. Sem termo, devolve tudo na ordem da base.
 * @param {any[]} respostas @param {{termo?:string, publico?:'cliente'|'profissional'|null}} f
 */
export function perguntasPublicadas(respostas, { termo = '', publico = null } = {}) {
  const visiveis = respostas.filter((r) => r.situacao === 'aprovada' && (!publico || r.publico === 'todos' || r.publico === publico));
  const ordenar = (a, b) => Object.keys(CATEGORIAS_DE_AJUDA).indexOf(a.categoria) - Object.keys(CATEGORIAS_DE_AJUDA).indexOf(b.categoria) || a.ordem - b.ordem;
  const busca = palavras(termo);
  if (!busca.length) return [...visiveis].sort(ordenar);
  return visiveis
    .map((r) => {
      const titulo = new Set(palavras([r.pergunta, ...r.variacoes].join(' ')));
      const corpo = new Set(palavras(r.resposta));
      const pontos = busca.reduce((n, p) => n + ([...titulo].some((t) => t.startsWith(p)) ? 3 : 0) + ([...corpo].some((t) => t.startsWith(p)) ? 1 : 0), 0);
      return { r, pontos };
    })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || ordenar(a.r, b.r))
    .map((x) => x.r);
}

/**
 * Registro de uma dúvida recebida pela operação. Sem identificar quem perguntou: telefone,
 * e-mail e links de contato são ocultados, e a pergunta deve ser reescrita sem nome nem endereço.
 * @param {{id:string, recebidaEm:Date, canal:string, perfil:string, categoria:string, pergunta:string, resposta?:string, minutos?:number, respostaId?:string|null, atendente:string, agora:Date}} d
 */
export function novaDuvida(d) {
  const minutos = Number(d.minutos ?? 0);
  if (!Number.isInteger(minutos) || minutos < 0 || minutos > 600) throw new RegraDeNegocioViolada('MINUTOS', 'Minutos de atendimento: um número inteiro de 0 a 600.');
  const recebidaEm = d.recebidaEm ? new Date(d.recebidaEm) : d.agora;
  if (Number.isNaN(recebidaEm.getTime()) || recebidaEm.getTime() > d.agora.getTime() + 6e4) {
    throw new RegraDeNegocioViolada('DATA', 'A data de recebimento não pode estar no futuro.');
  }
  const perguntaOriginal = texto(d.pergunta, 5, 500, 'PERGUNTA', 'Escreva a dúvida (5 a 500 caracteres), sem nome, telefone ou endereço.');
  const respostaOriginal = String(d.resposta ?? '').trim().slice(0, 1000);
  const pergunta = { texto: ocultarContato(perguntaOriginal) }; pergunta.oculto = pergunta.texto !== perguntaOriginal;
  const resposta = { texto: ocultarContato(respostaOriginal) }; resposta.oculto = resposta.texto !== respostaOriginal;
  return {
    id: d.id, recebidaEm,
    canal: daLista(CANAIS_DE_DUVIDA, d.canal, 'CANAL', 'Canal inválido.'),
    perfil: daLista(PERFIS_DE_DUVIDA, d.perfil, 'PERFIL', 'Perfil inválido.'),
    categoria: daLista(CATEGORIAS_DE_AJUDA, d.categoria, 'CATEGORIA', 'Categoria inválida.'),
    pergunta: pergunta.texto, resposta: resposta.texto, contatoOculto: pergunta.oculto || resposta.oculto,
    minutos, respostaId: d.respostaId || null, atendente: d.atendente, registradaEm: d.agora,
  };
}

/** Resumo do período: quantas, por categoria e canal, minutos gastos e quantas a base ainda não cobre. */
export function resumoDasDuvidas(duvidas) {
  const contar = (campo) => duvidas.reduce((m, d) => ({ ...m, [d[campo]]: (m[d[campo]] ?? 0) + 1 }), {});
  const minutos = duvidas.reduce((s, d) => s + d.minutos, 0);
  return {
    total: duvidas.length, porCategoria: contar('categoria'), porCanal: contar('canal'),
    minutos, minutosMedios: duvidas.length ? Math.round((minutos / duvidas.length) * 10) / 10 : 0,
    semRespostaNaBase: duvidas.filter((d) => !d.respostaId).length,
  };
}

// Conteúdo inicial da base, escrito a partir das regras vigentes de 29/11/2026. Entra aprovado para a
// página não nascer vazia, mas a operação deve revisar antes da abertura (e a cada mudança de termo).
// Valores que são parâmetros (taxa, prazos) aparecem como "a política em vigor", não como número fixo.
export const RESPOSTAS_INICIAIS = Object.freeze([
  ['r01', 'como_funciona', 'todos', 'O que é o DiaCerto?', ['O DiaCerto faz a limpeza?', 'Quem é a empresa?'],
    'O DiaCerto é uma plataforma que conecta você a profissionais autônomas de limpeza residencial, com cadastro verificado. Quem faz a limpeza é a profissional; o DiaCerto cuida da reserva, do pagamento, do repasse e do suporte.', 'Termos de uso para clientes'],
  ['r02', 'como_funciona', 'cliente', 'Como funciona uma reserva?', ['Como contrato uma diarista?', 'Como faço um pedido?'],
    'Você busca por data, região e duração (meia diária de 4 horas ou diária de 8 horas), escolhe a profissional, informa o imóvel e as tarefas e envia o pedido. Ela vê o pedido e aceita ou recusa. A cobrança só acontece depois do aceite, e o endereço só aparece para ela depois que aceitar.', 'Regras vigentes, seção 4'],
  ['r03', 'como_funciona', 'cliente', 'Preciso fornecer os produtos de limpeza?', ['Ela leva material?', 'E os equipamentos?'],
    'No pedido você escolhe quem fornece os produtos de limpeza: você ou a profissional, se ela oferecer. Equipamentos como aspirador, rodo e escada são sempre do cliente.', 'Regras vigentes, seção 4'],
  ['r04', 'como_funciona', 'cliente', 'Posso falar com a profissional antes do atendimento?', ['Como mando mensagem?', 'Posso pegar o telefone dela?'],
    'Sim, pela conversa do aplicativo, do pedido até 7 dias depois do atendimento. Telefones, e-mails e links de mensageiro são ocultados automaticamente, para que tudo fique registrado e protegido.', 'Regras vigentes, seção 6'],
  ['r05', 'preco', 'cliente', 'Quanto custa?', ['Como é calculado o preço?', 'Tem taxa?'],
    'Cada profissional define o próprio preço da diária e da meia diária. O total soma o serviço, o transporte até o seu endereço (que ela define por região) e a taxa de serviço do DiaCerto. Você vê o total antes de enviar o pedido, e não há adicional de urgência.', 'Regras vigentes, seção 3'],
  ['r06', 'pagamento', 'cliente', 'Quando sou cobrado?', ['Pago antes ou depois?', 'Como pago?'],
    'No atendimento avulso, a cobrança acontece só depois que a profissional aceita o pedido; pedido recusado não custa nada. No pacote, o pagamento é feito na compra. O pagamento é por Pix ou cartão.', 'Regras vigentes, seções 4 e 5'],
  ['r07', 'cancelamento', 'cliente', 'Posso cancelar uma reserva?', ['Tem multa para cancelar?', 'Como cancelo?'],
    'Sim. Dentro do prazo da política em vigor quando você reservou (hoje, até 24 horas antes), o cancelamento não tem custo. Depois disso, uma parte do valor da profissional fica com ela e o resto volta para você. O aplicativo mostra os valores antes de você confirmar.', 'Regras vigentes, seção 7'],
  ['r08', 'cancelamento', 'cliente', 'Posso remarcar?', ['Como mudo o dia?', 'Posso trocar o horário?'],
    'Sim, uma vez por atendimento, até 24 horas antes. O pedido volta para a profissional aceitar o novo dia, sem nova cobrança.', 'Regras vigentes, seção 7'],
  ['r09', 'cancelamento', 'cliente', 'E se a profissional não vier?', ['Ela faltou', 'A diarista não apareceu'],
    'Uma hora depois do horário marcado, registre a falta no aplicativo: você recebe o reembolso integral, e a falta fica registrada. Você também pode escolher outra profissional que esteja livre no mesmo dia; isso vira um pedido novo, que ela precisa aceitar.', 'Regras vigentes, seção 7'],
  ['r10', 'pacote', 'cliente', 'Como funciona o pacote?', ['Vale a pena o pacote?', 'Tem desconto?'],
    'O pacote reúne vários atendimentos com a mesma profissional e a mesma duração, com o desconto que ela oferecer. Ele é pago na compra e o preço fica travado. Você agenda dia a dia e pode encerrar quando quiser, recebendo o valor dos atendimentos não usados. Em até 7 dias da compra, sem atendimento feito, o reembolso é integral.', 'Regras vigentes, seção 5'],
  ['r11', 'pacote', 'cliente', 'Posso deixar a limpeza fixa toda semana?', ['Tem limpeza recorrente?', 'A cada 15 dias'],
    'Sim. Na reserva, escolha "toda semana" ou "a cada 15 dias", com a mesma profissional, dia e horário. Ela aceita a série de uma vez, e você encerra quando quiser; pedidos ainda não aceitos são cancelados sem custo.', 'Regras vigentes, seção 4'],
  ['r12', 'regioes', 'todos', 'Quais regiões o DiaCerto atende?', ['Atende no meu bairro?', 'Atende Águas Claras?'],
    'O piloto começa pela região central de Brasília. As regiões atendidas no momento aparecem na busca; cada profissional escolhe onde atende. Novas regiões só abrem quando houver profissionais suficientes para atender bem.', 'Regras vigentes, seção 1'],
  ['r13', 'seguranca', 'cliente', 'Como as profissionais são verificadas?', ['É seguro?', 'Vocês checam antecedentes?'],
    'Antes de ser aprovada, cada profissional passa por conferência de documento com foto e selfie, certidões de antecedentes da Polícia Civil do DF e da Polícia Federal, duas referências por telefone e uma conversa por vídeo ou presencial. A verificação reduz riscos, mas não os elimina.', 'Regras vigentes, seção 2'],
  ['r14', 'seguranca', 'cliente', 'E se algo quebrar ou o serviço não ficar bom?', ['Quebraram algo', 'Não gostei da limpeza'],
    'Depois que a profissional marca a conclusão, você tem 24 horas para confirmar ou contar o que deu errado; o repasse dela fica retido até a operação decidir, ouvindo as duas partes. Você também pode usar "Preciso de ajuda". Danos materiais são reembolsados até o limite da Política de Reembolso em vigor. O DiaCerto só anuncia seguro quando houver apólice contratada.', 'Regras vigentes, seções 6 e 9; Política de Reembolso'],
  ['r15', 'seguranca', 'todos', 'O que faço numa emergência?', ['Estou em risco', 'Aconteceu um acidente'],
    'Se houver risco agora, ligue 190 (Polícia) ou 192 (SAMU). Depois, registre em "Preciso de ajuda": casos de assédio, risco ou acidente avisam a operação na hora, e uma pessoa fica responsável pelo caso.', 'Regras vigentes, seção 9'],
  ['r16', 'avaliacoes', 'todos', 'Como funcionam as avaliações?', ['Posso avaliar a profissional?', 'Quem vê a minha avaliação?'],
    'Cliente e profissional podem se avaliar em até 30 dias depois do atendimento concluído, uma vez cada. A avaliação do cliente aparece no perfil da profissional sem identificar quem avaliou; a da profissional sobre o cliente é interna.', 'Regras vigentes, seção 9'],
  ['r17', 'profissionais', 'profissional', 'Como me cadastro para trabalhar?', ['Quero ser diarista no DiaCerto', 'Quais documentos preciso?'],
    'Use "Quero trabalhar com o DiaCerto" e deixe nome, WhatsApp e região. A operação entra em contato e faz o cadastro com você: dados, serviços, preços, agenda, verificação (documento com foto, certidões e referências) e revisão. A aprovação depende de todos os itens conferidos e do aceite do código de conduta e dos termos.', 'Regras vigentes, seção 2'],
  ['r18', 'profissionais', 'profissional', 'Quanto eu recebo e quando?', ['Qual a comissão?', 'Quando cai o pagamento?'],
    'Você define o seu preço, acima do piso em vigor. A comissão do DiaCerto incide só sobre o serviço; o transporte é todo seu e pode ser diferente por região. O valor é liberado 24 horas depois da conclusão, se o cliente não contestar. O seu painel mostra o valor líquido de cada pedido antes de aceitar.', 'Termos de uso para profissionais; Regras vigentes, seções 3 e 6'],
  ['r19', 'profissionais', 'profissional', 'Posso escolher regiões, horários e clientes?', ['Sou obrigada a aceitar?', 'Posso tirar folga?'],
    'Sim. Você escolhe as regiões que atende (até 3 como preferenciais, que aparecem primeiro na busca), os horários, as folgas e pode pausar o perfil por até 120 dias. Pode recusar pedidos sem afetar a sua avaliação e bloquear um cliente sem justificar.', 'Regras vigentes, seções 1, 8 e 9'],
  ['r20', 'profissionais', 'profissional', 'E se o cliente cancelar em cima da hora ou não abrir a porta?', ['Cliente não estava em casa', 'Cancelaram no dia'],
    'Se o cliente cancelar depois do prazo da política, uma parte do seu valor fica com você. Se ninguém abrir a porta, espere meia hora depois do horário e registre a ausência no aplicativo: você recebe a parte prevista na política de cancelamento.', 'Regras vigentes, seção 7'],
  ['r21', 'dados', 'todos', 'Como o DiaCerto trata os meus dados?', ['Posso apagar a minha conta?', 'Quem vê o meu endereço?'],
    'O endereço só aparece para a profissional que aceitou o pedido, até o fim do dia do atendimento. Em "Meus dados" você baixa tudo o que guardamos sobre você, corrige o cadastro e faz pedidos de exclusão ou informação, respondidos em até 15 dias.', 'Política de privacidade; Regras vigentes, seção 12'],
].map(([id, categoria, publico, pergunta, variacoes, resposta, fonte], i) => Object.freeze({ id, categoria, publico, pergunta, variacoes, resposta, fonte, ordem: (i + 1) * 10 })));

/** Respostas iniciais prontas para gravar (aprovadas pelo conteúdo das regras vigentes). */
export function respostasIniciais(agora) {
  return RESPOSTAS_INICIAIS.map((r) => ({
    ...r, variacoes: [...r.variacoes], situacao: 'aprovada', criadaEm: agora, atualizadaEm: agora,
    atualizadaPor: 'conteúdo inicial', aprovadaEm: agora, aprovadaPor: 'conteúdo inicial (revisar)', versao: 1,
  }));
}
