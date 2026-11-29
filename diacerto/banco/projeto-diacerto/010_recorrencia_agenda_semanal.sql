-- RF08 (agendamento recorrente) e RF09 (agenda semanal, folgas e pausa do perfil).
-- Só acrescenta colunas e tabelas; nenhum dado é apagado.

alter table diacerto.diaristas
  add column if not exists agenda_semanal jsonb not null default '{}',
  add column if not exists folgas text[] not null default '{}',
  add column if not exists pausado_ate date;

create table if not exists diacerto.recorrencias (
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

alter table diacerto.atendimentos add column if not exists recorrencia_id text references diacerto.recorrencias(id);
