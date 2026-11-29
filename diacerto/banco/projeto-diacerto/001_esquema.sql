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
