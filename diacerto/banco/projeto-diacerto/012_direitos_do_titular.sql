-- RF16 (direitos do titular). Só cria a tabela de pedidos.

-- Pedidos do titular de dados (RF16): prazo, resposta e quem respondeu.
create table if not exists diacerto.solicitacoes_titular (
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
