-- RF06 (cupons controlados pela operação) e RF10 (indicação e aviso de agenda aberta).
-- Só acrescenta colunas, tabelas e regras; nenhum dado é apagado.

alter table diacerto.cupons
  add column if not exists descricao text not null default '',
  add column if not exists tipo text not null default 'campanha' check (tipo in ('campanha', 'indicacao', 'credito')),
  add column if not exists valido_de timestamptz not null default now(),
  add column if not exists valido_ate timestamptz not null default (now() + interval '90 days'),
  add column if not exists limite_por_cliente smallint not null default 1 check (limite_por_cliente between 1 and 20),
  add column if not exists orcamento_mensal integer check (orcamento_mensal > 0),
  add column if not exists apenas_novos_clientes boolean not null default false,
  add column if not exists cliente_id text references diacerto.clientes(id),
  add column if not exists indicador_id text references diacerto.clientes(id),
  add column if not exists origem_atendimento_id text unique references diacerto.atendimentos(id);

alter table diacerto.cupons add constraint cupons_validade_check check (valido_ate > valido_de);

-- o cupom de lançamento ganha limites: 1 uso por cliente e R$ 3.000 por mês
update diacerto.cupons set descricao = 'Lançamento do piloto', limite_por_cliente = 1, orcamento_mensal = 300000
  where codigo = 'LANCAMENTO' and descricao = '';

alter table diacerto.atendimentos add column if not exists cupom_codigo text;

-- atendimentos que já tiveram desconto usaram o cupom de lançamento (o único que existia)
update diacerto.atendimentos set cupom_codigo = 'LANCAMENTO'
  where cupom > 0 and cupom_codigo is null and exists (select 1 from diacerto.cupons where codigo = 'LANCAMENTO');

alter table diacerto.atendimentos add constraint atendimentos_cupom_codigo_fkey foreign key (cupom_codigo) references diacerto.cupons(codigo);

create table if not exists diacerto.interesses_agenda (
  cliente_id text not null references diacerto.clientes(id),
  diarista_id text not null references diacerto.diaristas(id),
  criado_em timestamptz not null default now(),
  primary key (cliente_id, diarista_id)
);
