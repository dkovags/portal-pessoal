-- RF18 (mensagens no atendimento). Só cria a tabela.

-- Mensagens dentro do atendimento (RF18): contato ocultado, histórico para disputas.
create table if not exists diacerto.mensagens (
  id text primary key,
  atendimento_id text not null references diacerto.atendimentos(id),
  autor_tipo text not null check (autor_tipo in ('cliente', 'diarista')),
  autor_id text not null,
  texto text not null check (length(texto) between 1 and 1000),
  contato_oculto boolean not null default false,
  enviada_em timestamptz not null default now(),
  lida_em timestamptz
);
create index if not exists mensagens_atendimento_idx on diacerto.mensagens (atendimento_id, enviada_em);
