-- DiaCerto: esquema do projeto Neon próprio ("diacerto", AWS us-east-1).
-- O navegador não acessa o banco: todas as leituras e gravações passam pela função
-- "api" (Neon Functions), que roda as camadas de domínio e aplicação e decide o que
-- cada perfil pode fazer. Valores em centavos; datas de atendimento em data local + hora.

create schema if not exists diacerto;

create table diacerto.clientes (
  id text primary key,
  nome text not null,
  endereco text not null,
  regiao text not null,
  celular text check (celular ~ '^\d{10,11}$'),
  criado_em timestamptz not null default now(),
  imovel jsonb
);

create table diacerto.diaristas (
  id text primary key,
  nome text not null,
  iniciais text not null,
  anos_experiencia smallint not null default 0 check (anos_experiencia >= 0),
  regioes text[] not null default '{}',
  tarefas text[] not null default '{}',
  nao_faz text not null default '',
  -- o piso de verdade é parâmetro da operação (diacerto.parametros); aqui fica só um mínimo absoluto
  diaria integer not null check (diaria >= 5000),
  meia_diaria integer not null check (meia_diaria >= 3000),
  transporte integer not null default 0 check (transporte >= 0),
  desconto_pacote numeric(4,3) not null default 0 check (desconto_pacote between 0 and 0.30),
  verificacao_data text,
  verificacao_resultado text,
  leva_materiais boolean not null default false,
  agenda_semanal jsonb not null default '{}',
  folgas text[] not null default '{}',
  pausado_ate date,
  transporte_por_regiao jsonb not null default '{}'
    constraint diaristas_transporte_por_regiao_check check (jsonb_typeof(transporte_por_regiao) = 'object'),
  regioes_preferenciais text[] not null default '{}'
);

create table diacerto.disponibilidade (
  diarista_id text not null references diacerto.diaristas(id) on delete cascade,
  data date not null,
  hora_inicio smallint not null,
  hora_fim smallint not null,
  primary key (diarista_id, data),
  check (hora_inicio >= 7 and hora_fim <= 20 and hora_fim > hora_inicio)
);

create table diacerto.avaliacoes (
  id bigint generated always as identity primary key,
  diarista_id text not null references diacerto.diaristas(id) on delete cascade,
  nota numeric(2,1) not null check (nota between 1 and 5),
  texto text not null,
  autor text not null,
  mes text not null,
  atendimento_id text unique,
  criada_em timestamptz not null default now(),
  check (length(texto) <= 300)
);

-- Pacote comprado de uma vez, com o preço de cada atendimento travado na compra. O saldo
-- não é gravado: sai dos atendimentos ligados (atendimentos.pacote_id). A coluna "usados" é
-- da versão anterior e não é mais usada.
create table diacerto.pacotes (
  id text primary key,
  cliente_id text not null references diacerto.clientes(id),
  diarista_id text not null references diacerto.diaristas(id),
  total smallint not null check (total > 0),
  usados smallint not null default 0,
  validade timestamptz not null,
  duracao text not null default 'diaria' check (duracao in ('diaria', 'meiaDiaria')),
  servico integer not null,
  transporte integer not null,
  taxa_cliente integer not null,
  comissao integer not null,
  total_unitario integer not null,
  recebe_diarista integer not null,
  receita_plataforma integer not null,
  total_pago integer not null,
  metodo text not null default 'pix' check (metodo in ('pix', 'cartao')),
  autorizacao text,
  comprado_em timestamptz not null default now(),
  status text not null default 'ativo' check (status in ('ativo', 'encerrado')),
  encerrado_em timestamptz,
  reembolso integer not null default 0 check (reembolso >= 0),
  politica_cancelamento jsonb,
  check (usados between 0 and total),
  constraint pacotes_valores_check check (servico >= 0 and transporte >= 0 and taxa_cliente >= 0 and comissao >= 0
    and total_unitario = servico + transporte + taxa_cliente and recebe_diarista = servico - comissao + transporte
    and receita_plataforma = comissao + taxa_cliente and total_pago = total_unitario * total and reembolso <= total_pago),
  constraint pacotes_encerramento_check check (status = 'ativo' or encerrado_em is not null)
);

create index pacotes_cliente_id_idx on diacerto.pacotes (cliente_id);

create table diacerto.atendimentos (
  id text primary key,
  cliente_id text not null references diacerto.clientes(id),
  diarista_id text not null references diacerto.diaristas(id),
  data date not null,
  hora_inicio smallint not null,
  hora_fim smallint not null,
  duracao text not null check (duracao in ('diaria', 'meiaDiaria')),
  modalidade text not null check (modalidade in ('avulso', 'pacote')),
  status text not null check (status in ('solicitado', 'aceito', 'recusado', 'em_andamento', 'concluido', 'cancelado')),
  metodo text not null default 'pix' check (metodo in ('pix', 'cartao')),
  observacoes text not null default '' check (length(observacoes) <= 500),
  codigo_confirmacao text not null,
  autorizacao text,
  concluido_em timestamptz,
  servico integer not null check (servico >= 0),
  transporte integer not null check (transporte >= 0),
  taxa_cliente integer not null check (taxa_cliente >= 0),
  cupom integer not null default 0 check (cupom >= 0),
  comissao integer not null check (comissao >= 0),
  total_cliente integer not null,
  recebe_diarista integer not null,
  receita_plataforma integer not null check (receita_plataforma >= 0),
  remarcacoes smallint not null default 0 check (remarcacoes between 0 and 1),
  criado_em timestamptz not null default now(),
  pacote_id text references diacerto.pacotes(id),
  taxa_cancelamento integer not null default 0 check (taxa_cancelamento >= 0),
  politica_cancelamento jsonb,
  imovel jsonb,
  tarefas text[] not null default '{}',
  materiais text not null default 'cliente' check (materiais in ('cliente', 'profissional')),
  repasse_status text check (repasse_status in ('aguardando', 'liberado', 'contestado', 'retido')),
  repasse_liberar_em timestamptz,
  repasse_decidido_em timestamptz,
  repasse_origem text check (repasse_origem in ('cliente', 'prazo', 'operacao')),
  cancelado_por text check (cancelado_por in ('cliente', 'diarista', 'falta_diarista', 'ausencia_cliente')),
  cancelado_em timestamptz,
  motivo_cancelamento text not null default '' check (length(motivo_cancelamento) <= 500),
  cancelamento_tardio boolean not null default false,
  substituto_id text references diacerto.atendimentos(id),
  substituicao_recusada boolean not null default false,
  cupom_codigo text,
  constraint atendimentos_pacote_check check ((modalidade = 'pacote') = (pacote_id is not null)),
  constraint atendimentos_repasse_check check ((status = 'concluido') = (repasse_status is not null)
    and (repasse_status is null or repasse_liberar_em is not null)
    and (repasse_status not in ('liberado', 'retido') or repasse_decidido_em is not null)),
  constraint atendimentos_cancelamento_check check ((status = 'cancelado') = (cancelado_por is not null)),
  check (hora_inicio >= 7 and hora_fim <= 20 and hora_fim > hora_inicio),
  check (total_cliente = servico + transporte + taxa_cliente - cupom),
  check (recebe_diarista = servico - comissao + transporte),
  check (receita_plataforma = comissao + taxa_cliente - cupom)
);

create index on diacerto.atendimentos (cliente_id);

create index on diacerto.atendimentos (diarista_id, data);

create index atendimentos_pacote_id_idx on diacerto.atendimentos (pacote_id);


create table diacerto.eventos (
  id bigint generated always as identity primary key,
  tipo text not null,
  dados jsonb not null default '{}',
  criado_em timestamptz not null default now()
);

create table diacerto.candidaturas (
  id text primary key,
  nome text not null check (length(nome) >= 3),
  celular text not null check (celular ~ '^\d{10,11}$'),
  status text not null check (status in ('contato', 'em_cadastro', 'aprovada', 'reprovada')),
  regioes text[] not null default '{}',
  tarefas text[] not null default '{}',
  nao_faz text not null default '',
  anos_experiencia smallint not null default 0 check (anos_experiencia >= 0),
  diaria integer not null default 0 check (diaria >= 0),
  meia_diaria integer not null default 0 check (meia_diaria >= 0),
  transporte integer not null default 0 check (transporte >= 0),
  desconto_pacote numeric(4,3) not null default 0 check (desconto_pacote between 0 and 0.30),
  agenda_dias smallint[] not null default '{}',
  agenda_inicio smallint not null default 8,
  agenda_fim smallint not null default 17,
  verificacao jsonb not null default '{}',
  aceite_conduta_em timestamptz,
  motivo_reprovacao text not null default '' check (length(motivo_reprovacao) <= 300),
  diarista_id text references diacerto.diaristas(id),
  criada_em timestamptz not null default now(),
  email text check (email = lower(email)),
  transporte_por_regiao jsonb not null default '{}'
    constraint candidaturas_transporte_por_regiao_check check (jsonb_typeof(transporte_por_regiao) = 'object'),
  regioes_preferenciais text[] not null default '{}',
  cpf text constraint candidaturas_cpf_check check (cpf ~ '^\d{11}$'),
  codigo_indicacao text,
  indicada_por text references diacerto.diaristas(id),
  aprovada_em timestamptz,
  check (status <> 'aprovada' or (diarista_id is not null and aceite_conduta_em is not null))
);

create table diacerto.ocorrencias (
  id text primary key,
  atendimento_id text not null references diacerto.atendimentos(id),
  tipo text not null check (tipo in ('dano', 'falta_diarista', 'atraso', 'qualidade', 'seguranca', 'acidente', 'outro')),
  gravidade text not null check (gravidade in ('leve', 'moderada', 'grave')),
  aberto_por text not null check (aberto_por in ('cliente', 'diarista', 'operacao')),
  descricao text not null check (length(descricao) between 10 and 1000),
  status text not null check (status in ('aberta', 'resolvida')),
  aberta_em timestamptz not null default now(),
  resolvida_em timestamptz,
  resolucao text not null default '' check (length(resolucao) <= 1000),
  reembolso integer not null default 0 check (reembolso >= 0),
  contestacao boolean not null default false,
  acolhida_em timestamptz,
  responsavel text not null default '' constraint ocorrencias_responsavel_check check (length(responsavel) <= 120),
  acompanhamentos jsonb not null default '[]' constraint ocorrencias_acompanhamentos_check check (jsonb_typeof(acompanhamentos) = 'array'),
  proxima_acao text not null default '' constraint ocorrencias_proxima_acao_check check (length(proxima_acao) <= 300),
  proxima_acao_ate timestamptz,
  check (tipo not in ('seguranca', 'acidente') or gravidade = 'grave'),
  check (tipo <> 'dano' or reembolso <= 50000),
  check (reembolso = 0 or tipo in ('dano', 'falta_diarista')),
  check (status = 'aberta' or (resolvida_em is not null and length(resolucao) >= 10))
);

create index on diacerto.ocorrencias (atendimento_id);

create table diacerto.perfis (
  email text primary key check (email = lower(email)),
  papel text not null check (papel in ('operacao', 'cliente', 'diarista')),
  cliente_id text references diacerto.clientes(id),
  diarista_id text references diacerto.diaristas(id),
  criado_em timestamptz not null default now(),
  check (papel <> 'cliente' or cliente_id is not null),
  check (papel <> 'diarista' or diarista_id is not null)
);

insert into diacerto.perfis (email, papel) values ('kovags@gmail.com', 'operacao');

create table diacerto.avaliacoes_cliente (
  atendimento_id text primary key references diacerto.atendimentos(id),
  cliente_id text not null references diacerto.clientes(id),
  nota smallint not null check (nota between 1 and 5),
  comentario text not null default '' check (length(comentario) <= 300),
  criada_em timestamptz not null default now()
);
alter table diacerto.avaliacoes add foreign key (atendimento_id) references diacerto.atendimentos(id);

-- Aceite dos termos e da política de privacidade, por versão (prova do consentimento).
create table diacerto.aceites (
  email text not null check (email = lower(email)),
  documento text not null check (documento in ('termos-cliente', 'termos-profissional', 'privacidade')),
  versao text not null,
  aceito_em timestamptz not null default now(),
  primary key (email, documento, versao)
);

-- Parâmetros comerciais com vigência: cada linha é uma versão; vale a mais recente já em vigor.
create table diacerto.parametros (
  id bigint generated always as identity primary key,
  vigente_desde timestamptz not null default now(),
  valores jsonb not null,
  motivo text not null check (length(motivo) between 10 and 500),
  alterado_por text not null
);

insert into diacerto.parametros (valores, motivo, alterado_por) values (
  '{"comissao":{"avulso":0.2,"pacote":0.15},"taxaCliente":{"avulso":1500,"pacote":1200},"piso":{"diaria":13000,"meiaDiaria":7000},"cancelamento":{"horasGratuitas":24,"percentualDevidoDiarista":0.5},"pacote":{"quantidade":4,"descontoMaximo":0.3,"validadeMeses":3}}',
  'Valores iniciais do piloto (documento de análise crítica).', 'sistema');

-- Endereço e instruções de acesso de cada atendimento, à parte: só vão para a profissional
-- depois do aceite e até o fim do dia do atendimento (a API decide).
create table diacerto.locais_atendimento (
  atendimento_id text primary key references diacerto.atendimentos(id),
  endereco text not null check (length(endereco) between 5 and 200),
  instrucoes text not null default '' check (length(instrucoes) <= 300),
  atualizado_em timestamptz not null default now()
);

-- Cupons (RF06): campanhas da operação, códigos de indicação e créditos de quem indicou (RF10).
create table diacerto.cupons (
  codigo text primary key check (codigo = upper(codigo)),
  valor integer not null check (valor > 0),
  ativo boolean not null default true,
  descricao text not null default '',
  tipo text not null default 'campanha' check (tipo in ('campanha', 'indicacao', 'credito')),
  valido_de timestamptz not null default now(),
  valido_ate timestamptz not null default (now() + interval '90 days'),
  limite_por_cliente smallint not null default 1 check (limite_por_cliente between 1 and 20),
  orcamento_mensal integer check (orcamento_mensal > 0),
  apenas_novos_clientes boolean not null default false,
  cliente_id text references diacerto.clientes(id),
  indicador_id text references diacerto.clientes(id),
  origem_atendimento_id text unique references diacerto.atendimentos(id),
  constraint cupons_validade_check check (valido_ate > valido_de)
);

alter table diacerto.atendimentos add constraint atendimentos_cupom_codigo_fkey foreign key (cupom_codigo) references diacerto.cupons(codigo);

-- Pedidos de aviso quando a profissional abre agenda (RF10).
create table diacerto.interesses_agenda (
  cliente_id text not null references diacerto.clientes(id),
  diarista_id text not null references diacerto.diaristas(id),
  criado_em timestamptz not null default now(),
  primary key (cliente_id, diarista_id)
);

-- Agendamento recorrente (RF08): a série gera os pedidos das próximas semanas.
create table diacerto.recorrencias (
  id text primary key,
  cliente_id text not null references diacerto.clientes(id),
  diarista_id text not null references diacerto.diaristas(id),
  inicio date not null,
  dia_semana smallint not null check (dia_semana between 0 and 6),
  hora_inicio smallint not null,
  duracao text not null check (duracao in ('diaria', 'meiaDiaria')),
  frequencia text not null check (frequencia in ('semanal', 'quinzenal')),
  metodo text not null default 'pix' check (metodo in ('pix', 'cartao')),
  imovel jsonb,
  tarefas text[] not null default '{}',
  materiais text not null default 'cliente' check (materiais in ('cliente', 'profissional')),
  instrucoes text not null default '' check (length(instrucoes) <= 300),
  observacoes text not null default '',
  ativa boolean not null default true,
  criada_em timestamptz not null default now(),
  encerrada_em timestamptz,
  pulos jsonb not null default '[]'
);

alter table diacerto.atendimentos add column recorrencia_id text references diacerto.recorrencias(id);

-- Regulamento (RF12): medida com motivo, prazo para a pessoa se manifestar e decisão fundamentada.
create table diacerto.medidas (
  id text primary key,
  pessoa_tipo text not null check (pessoa_tipo in ('diarista', 'cliente')),
  pessoa_id text not null,
  tipo text not null check (tipo in ('advertencia', 'suspensao', 'descredenciamento')),
  motivo text not null check (length(motivo) between 20 and 1000),
  suspensao_dias smallint check (suspensao_dias between 1 and 90),
  ocorrencia_id text references diacerto.ocorrencias(id),
  aberta_por text not null,
  aberta_em timestamptz not null,
  prazo_manifestacao timestamptz not null,
  manifestacao text check (length(manifestacao) <= 2000),
  manifestada_em timestamptz,
  status text not null check (status in ('aguardando', 'aplicada', 'arquivada')),
  decisao text check (decisao in ('aplicar', 'arquivar')),
  fundamentacao text not null default '' check (length(fundamentacao) <= 2000),
  decidida_por text,
  decidida_em timestamptz,
  vigente_ate timestamptz,
  constraint medidas_suspensao_check check ((tipo = 'suspensao') = (suspensao_dias is not null)),
  constraint medidas_decidida_check check ((status = 'aguardando') = (decidida_em is null))
);
create index if not exists medidas_pessoa_idx on diacerto.medidas (pessoa_tipo, pessoa_id);

-- Bloqueio de cliente pela profissional (RF13), sem justificativa.
create table diacerto.bloqueios (
  diarista_id text not null references diacerto.diaristas(id),
  cliente_id text not null references diacerto.clientes(id),
  criado_em timestamptz not null default now(),
  primary key (diarista_id, cliente_id)
);

-- Trilha de auditoria (RF15): só recebe inserções.
create table diacerto.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  autor text not null,
  acao text not null,
  alvo text,
  detalhes text not null default '' check (length(detalhes) <= 2000)
);

-- Pedidos do titular de dados (RF16): prazo, resposta e quem respondeu.
create table diacerto.solicitacoes_titular (
  id text primary key,
  pessoa_tipo text not null check (pessoa_tipo in ('diarista', 'cliente')),
  pessoa_id text not null,
  tipo text not null check (tipo in ('exclusao', 'correcao', 'informacao', 'revogacao', 'outro')),
  detalhes text not null default '' check (length(detalhes) <= 1000),
  criada_em timestamptz not null default now(),
  prazo timestamptz not null,
  status text not null default 'aberta' check (status in ('aberta', 'atendida', 'negada')),
  resposta text not null default '' check (length(resposta) <= 2000),
  respondida_por text,
  respondida_em timestamptz,
  constraint solicitacoes_titular_respondida_check check ((status = 'aberta') = (respondida_em is null))
);

-- Mensagens dentro do atendimento (RF18): contato ocultado, histórico para disputas.
create table diacerto.mensagens (
  id text primary key,
  atendimento_id text not null references diacerto.atendimentos(id),
  autor_tipo text not null check (autor_tipo in ('cliente', 'diarista')),
  autor_id text not null,
  texto text not null check (length(texto) between 1 and 1000),
  contato_oculto boolean not null default false,
  enviada_em timestamptz not null default now(),
  lida_em timestamptz
);
create index mensagens_atendimento_idx on diacerto.mensagens (atendimento_id, enviada_em);

-- Base de respostas das perguntas frequentes: a página mostra só as aprovadas; toda edição volta a rascunho.
create table diacerto.respostas_ajuda (
  id text primary key,
  categoria text not null check (categoria in ('como_funciona', 'preco', 'pagamento', 'cancelamento', 'pacote', 'regioes', 'seguranca', 'profissionais', 'dados', 'avaliacoes', 'outro')),
  publico text not null default 'todos' check (publico in ('todos', 'cliente', 'profissional')),
  pergunta text not null check (length(pergunta) between 5 and 200),
  variacoes text[] not null default '{}',
  resposta text not null check (length(resposta) between 20 and 2000),
  fonte text not null check (length(fonte) between 1 and 200),
  ordem integer not null default 100,
  situacao text not null default 'rascunho' check (situacao in ('rascunho', 'aprovada', 'aposentada')),
  versao integer not null default 1 check (versao >= 1),
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  atualizada_por text not null,
  aprovada_em timestamptz,
  aprovada_por text,
  constraint respostas_ajuda_aprovacao_check check ((situacao = 'aprovada') = (aprovada_em is not null))
);

-- Dúvidas recebidas pela operação fora do sistema, sem identificar quem perguntou (contatos ocultados).
create table diacerto.duvidas (
  id text primary key,
  recebida_em timestamptz not null,
  canal text not null check (canal in ('whatsapp', 'app', 'email', 'telefone', 'outro')),
  perfil text not null check (perfil in ('cliente', 'profissional', 'visitante')),
  categoria text not null check (categoria in ('como_funciona', 'preco', 'pagamento', 'cancelamento', 'pacote', 'regioes', 'seguranca', 'profissionais', 'dados', 'avaliacoes', 'outro')),
  pergunta text not null check (length(pergunta) between 5 and 500),
  resposta text not null default '' check (length(resposta) <= 1000),
  contato_oculto boolean not null default false,
  minutos integer not null default 0 check (minutos between 0 and 600),
  resposta_id text references diacerto.respostas_ajuda(id),
  atendente text not null,
  registrada_em timestamptz not null default now()
);
create index duvidas_recebida_idx on diacerto.duvidas (recebida_em);

-- Respostas iniciais das perguntas frequentes (a revisar pela operação antes da abertura).
insert into diacerto.respostas_ajuda (id, categoria, publico, pergunta, variacoes, resposta, fonte, ordem, situacao, versao, atualizada_por, aprovada_em, aprovada_por) values
  ('r01', 'como_funciona', 'todos', 'O que é o DiaCerto?', array['O DiaCerto faz a limpeza?', 'Quem é a empresa?']::text[], 'O DiaCerto é uma plataforma que conecta você a profissionais autônomas de limpeza residencial, com cadastro verificado. Quem faz a limpeza é a profissional; o DiaCerto cuida da reserva, do pagamento, do repasse e do suporte.', 'Termos de uso para clientes', 10, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r02', 'como_funciona', 'cliente', 'Como funciona uma reserva?', array['Como contrato uma diarista?', 'Como faço um pedido?']::text[], 'Você busca por data, região e duração (meia diária de 4 horas ou diária de 8 horas), escolhe a profissional, informa o imóvel e as tarefas e envia o pedido. Ela vê o pedido e aceita ou recusa. A cobrança só acontece depois do aceite, e o endereço só aparece para ela depois que aceitar.', 'Regras vigentes, seção 4', 20, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r03', 'como_funciona', 'cliente', 'Preciso fornecer os produtos de limpeza?', array['Ela leva material?', 'E os equipamentos?']::text[], 'No pedido você escolhe quem fornece os produtos de limpeza: você ou a profissional, se ela oferecer. Equipamentos como aspirador, rodo e escada são sempre do cliente.', 'Regras vigentes, seção 4', 30, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r04', 'como_funciona', 'cliente', 'Posso falar com a profissional antes do atendimento?', array['Como mando mensagem?', 'Posso pegar o telefone dela?']::text[], 'Sim, pela conversa do aplicativo, do pedido até 7 dias depois do atendimento. Telefones, e-mails e links de mensageiro são ocultados automaticamente, para que tudo fique registrado e protegido.', 'Regras vigentes, seção 6', 40, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r05', 'preco', 'cliente', 'Quanto custa?', array['Como é calculado o preço?', 'Tem taxa?']::text[], 'Cada profissional define o próprio preço da diária e da meia diária. O total soma o serviço, o transporte até o seu endereço (que ela define por região) e a taxa de serviço do DiaCerto. Você vê o total antes de enviar o pedido, e não há adicional de urgência.', 'Regras vigentes, seção 3', 50, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r06', 'pagamento', 'cliente', 'Quando sou cobrado?', array['Pago antes ou depois?', 'Como pago?']::text[], 'No atendimento avulso, a cobrança acontece só depois que a profissional aceita o pedido; pedido recusado não custa nada. No pacote, o pagamento é feito na compra. O pagamento é por Pix ou cartão.', 'Regras vigentes, seções 4 e 5', 60, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r07', 'cancelamento', 'cliente', 'Posso cancelar uma reserva?', array['Tem multa para cancelar?', 'Como cancelo?']::text[], 'Sim. Dentro do prazo da política em vigor quando você reservou (hoje, até 24 horas antes), o cancelamento não tem custo. Depois disso, uma parte do valor da profissional fica com ela e o resto volta para você. O aplicativo mostra os valores antes de você confirmar.', 'Regras vigentes, seção 7', 70, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r08', 'cancelamento', 'cliente', 'Posso remarcar?', array['Como mudo o dia?', 'Posso trocar o horário?']::text[], 'Sim, uma vez por atendimento, até 24 horas antes. O pedido volta para a profissional aceitar o novo dia, sem nova cobrança.', 'Regras vigentes, seção 7', 80, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r09', 'cancelamento', 'cliente', 'E se a profissional não vier?', array['Ela faltou', 'A diarista não apareceu']::text[], 'Uma hora depois do horário marcado, registre a falta no aplicativo: você recebe o reembolso integral, e a falta fica registrada. Você também pode escolher outra profissional que esteja livre no mesmo dia; isso vira um pedido novo, que ela precisa aceitar.', 'Regras vigentes, seção 7', 90, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r10', 'pacote', 'cliente', 'Como funciona o pacote?', array['Vale a pena o pacote?', 'Tem desconto?']::text[], 'O pacote reúne vários atendimentos com a mesma profissional e a mesma duração, com o desconto que ela oferecer. Ele é pago na compra e o preço fica travado. Você agenda dia a dia e pode encerrar quando quiser, recebendo o valor dos atendimentos não usados. Em até 7 dias da compra, sem atendimento feito, o reembolso é integral.', 'Regras vigentes, seção 5', 100, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r11', 'pacote', 'cliente', 'Posso deixar a limpeza fixa toda semana?', array['Tem limpeza recorrente?', 'A cada 15 dias']::text[], 'Sim. Na reserva, escolha "toda semana" ou "a cada 15 dias", com a mesma profissional, dia e horário. Ela aceita a série de uma vez, e você encerra quando quiser; pedidos ainda não aceitos são cancelados sem custo.', 'Regras vigentes, seção 4', 110, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r12', 'regioes', 'todos', 'Quais regiões o DiaCerto atende?', array['Atende no meu bairro?', 'Atende Águas Claras?']::text[], 'O piloto começa pela região central de Brasília. As regiões atendidas no momento aparecem na busca; cada profissional escolhe onde atende. Novas regiões só abrem quando houver profissionais suficientes para atender bem.', 'Regras vigentes, seção 1', 120, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r13', 'seguranca', 'cliente', 'Como as profissionais são verificadas?', array['É seguro?', 'Vocês checam antecedentes?']::text[], 'Antes de ser aprovada, cada profissional passa por conferência de documento com foto e selfie, certidões de antecedentes da Polícia Civil do DF e da Polícia Federal, duas referências por telefone e uma conversa por vídeo ou presencial. A verificação reduz riscos, mas não os elimina.', 'Regras vigentes, seção 2', 130, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r14', 'seguranca', 'cliente', 'E se algo quebrar ou o serviço não ficar bom?', array['Quebraram algo', 'Não gostei da limpeza']::text[], 'Depois que a profissional marca a conclusão, você tem 24 horas para confirmar ou contar o que deu errado; o repasse dela fica retido até a operação decidir, ouvindo as duas partes. Você também pode usar "Preciso de ajuda". Danos materiais são reembolsados até o limite da Política de Reembolso em vigor. O DiaCerto só anuncia seguro quando houver apólice contratada.', 'Regras vigentes, seções 6 e 9; Política de Reembolso', 140, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r15', 'seguranca', 'todos', 'O que faço numa emergência?', array['Estou em risco', 'Aconteceu um acidente']::text[], 'Se houver risco agora, ligue 190 (Polícia) ou 192 (SAMU). Depois, registre em "Preciso de ajuda": casos de assédio, risco ou acidente avisam a operação na hora, e uma pessoa fica responsável pelo caso.', 'Regras vigentes, seção 9', 150, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r16', 'avaliacoes', 'todos', 'Como funcionam as avaliações?', array['Posso avaliar a profissional?', 'Quem vê a minha avaliação?']::text[], 'Cliente e profissional podem se avaliar em até 30 dias depois do atendimento concluído, uma vez cada. A avaliação do cliente aparece no perfil da profissional sem identificar quem avaliou; a da profissional sobre o cliente é interna.', 'Regras vigentes, seção 9', 160, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r17', 'profissionais', 'profissional', 'Como me cadastro para trabalhar?', array['Quero ser diarista no DiaCerto', 'Quais documentos preciso?']::text[], 'Use "Quero trabalhar com o DiaCerto" e deixe nome, WhatsApp e região. A operação entra em contato e faz o cadastro com você: dados, serviços, preços, agenda, verificação (documento com foto, certidões e referências) e revisão. A aprovação depende de todos os itens conferidos e do aceite do código de conduta e dos termos.', 'Regras vigentes, seção 2', 170, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r18', 'profissionais', 'profissional', 'Quanto eu recebo e quando?', array['Qual a comissão?', 'Quando cai o pagamento?']::text[], 'Você define o seu preço, acima do piso em vigor. A comissão do DiaCerto incide só sobre o serviço; o transporte é todo seu e pode ser diferente por região. O valor é liberado 24 horas depois da conclusão, se o cliente não contestar. O seu painel mostra o valor líquido de cada pedido antes de aceitar.', 'Termos de uso para profissionais; Regras vigentes, seções 3 e 6', 180, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r19', 'profissionais', 'profissional', 'Posso escolher regiões, horários e clientes?', array['Sou obrigada a aceitar?', 'Posso tirar folga?']::text[], 'Sim. Você escolhe as regiões que atende (até 3 como preferenciais, que aparecem primeiro na busca), os horários, as folgas e pode pausar o perfil por até 120 dias. Pode recusar pedidos sem afetar a sua avaliação e bloquear um cliente sem justificar.', 'Regras vigentes, seções 1, 8 e 9', 190, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r20', 'profissionais', 'profissional', 'E se o cliente cancelar em cima da hora ou não abrir a porta?', array['Cliente não estava em casa', 'Cancelaram no dia']::text[], 'Se o cliente cancelar depois do prazo da política, uma parte do seu valor fica com você. Se ninguém abrir a porta, espere meia hora depois do horário e registre a ausência no aplicativo: você recebe a parte prevista na política de cancelamento.', 'Regras vigentes, seção 7', 200, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)'),
  ('r21', 'dados', 'todos', 'Como o DiaCerto trata os meus dados?', array['Posso apagar a minha conta?', 'Quem vê o meu endereço?']::text[], 'O endereço só aparece para a profissional que aceitou o pedido, até o fim do dia do atendimento. Em "Meus dados" você baixa tudo o que guardamos sobre você, corrige o cadastro e faz pedidos de exclusão ou informação, respondidos em até 15 dias.', 'Política de privacidade; Regras vigentes, seção 12', 210, 'aprovada', 1, 'conteúdo inicial', now(), 'conteúdo inicial (revisar)')
on conflict (id) do nothing;

-- Código de indicação de cada profissional (criado na primeira vez que ela pede).
create table diacerto.codigos_indicacao_profissional (
  codigo text primary key check (codigo ~ '^[A-Z0-9]{4,12}$'),
  diarista_id text not null unique references diacerto.diaristas(id),
  criado_em timestamptz not null default now()
);

-- Indicação de uma candidata por uma profissional: bônus único quando a indicada cumpre a qualificação.
-- As regras em vigor na aprovação ficam guardadas em "regras".
create table diacerto.indicacoes_profissionais (
  id text primary key,
  indicadora_id text not null references diacerto.diaristas(id),
  candidatura_id text not null unique references diacerto.candidaturas(id),
  indicada_id text references diacerto.diaristas(id),
  situacao text not null check (situacao in ('pendente', 'em_qualificacao', 'bonus_pago', 'nao_elegivel', 'nao_aprovada', 'expirada')),
  motivo text not null default '' check (length(motivo) <= 300),
  aprovada_em timestamptz,
  prazo_ate timestamptz,
  regras jsonb,
  bonus integer not null default 0 check (bonus >= 0),
  bonus_pago_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz,
  constraint indicacoes_profissionais_pagamento_check check (situacao <> 'bonus_pago' or (bonus > 0 and bonus_pago_em is not null)),
  constraint indicacoes_profissionais_prazo_check check (situacao <> 'em_qualificacao' or (aprovada_em is not null and prazo_ate is not null))
);
create index indicacoes_profissionais_indicadora_idx on diacerto.indicacoes_profissionais (indicadora_id);
create index candidaturas_cpf_idx on diacerto.candidaturas (cpf);
