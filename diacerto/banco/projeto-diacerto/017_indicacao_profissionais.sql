-- Indicação de profissionais: CPF e código de indicação na candidatura, códigos por profissional e
-- registro das indicações com o bônus. Só acrescenta colunas e tabelas; não altera dado existente.

alter table diacerto.candidaturas add column if not exists cpf text constraint candidaturas_cpf_check check (cpf ~ '^\d{11}$');
alter table diacerto.candidaturas add column if not exists codigo_indicacao text;
alter table diacerto.candidaturas add column if not exists indicada_por text references diacerto.diaristas(id);
alter table diacerto.candidaturas add column if not exists aprovada_em timestamptz;

-- Código de indicação de cada profissional (criado na primeira vez que ela pede).
create table if not exists diacerto.codigos_indicacao_profissional (
  codigo text primary key check (codigo ~ '^[A-Z0-9]{4,12}$'),
  diarista_id text not null unique references diacerto.diaristas(id),
  criado_em timestamptz not null default now()
);

-- Indicação de uma candidata por uma profissional: bônus único quando a indicada cumpre a qualificação.
-- As regras em vigor na aprovação ficam guardadas em "regras".
create table if not exists diacerto.indicacoes_profissionais (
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
create index if not exists indicacoes_profissionais_indicadora_idx on diacerto.indicacoes_profissionais (indicadora_id);
create index if not exists candidaturas_cpf_idx on diacerto.candidaturas (cpf);
