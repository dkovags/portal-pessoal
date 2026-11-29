-- RF12 (regulamento), RF13 (bloqueio de cliente) e RF15 (trilha de auditoria).
-- Só cria tabelas; nenhum dado existente muda.

-- Regulamento (RF12): medida com motivo, prazo para a pessoa se manifestar e decisão fundamentada.
create table if not exists diacerto.medidas (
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
create table if not exists diacerto.bloqueios (
  diarista_id text not null references diacerto.diaristas(id),
  cliente_id text not null references diacerto.clientes(id),
  criado_em timestamptz not null default now(),
  primary key (diarista_id, cliente_id)
);

-- Trilha de auditoria (RF15): só recebe inserções.
create table if not exists diacerto.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  autor text not null,
  acao text not null,
  alvo text,
  detalhes text not null default '' check (length(detalhes) <= 2000)
);
