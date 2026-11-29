-- RF04 (cancelamento pela profissional, falta e ausência do cliente) e RF05 (substituição).
-- Só acrescenta colunas e uma regra; nenhum dado é apagado.

alter table diacerto.atendimentos
  add column if not exists cancelado_por text check (cancelado_por in ('cliente', 'diarista', 'falta_diarista', 'ausencia_cliente')),
  add column if not exists cancelado_em timestamptz,
  add column if not exists motivo_cancelamento text not null default '' check (length(motivo_cancelamento) <= 500),
  add column if not exists cancelamento_tardio boolean not null default false,
  add column if not exists substituto_id text references diacerto.atendimentos(id),
  add column if not exists substituicao_recusada boolean not null default false;

-- até aqui só o cliente cancelava
update diacerto.atendimentos set cancelado_por = 'cliente', cancelamento_tardio = taxa_cancelamento > 0
  where status = 'cancelado' and cancelado_por is null;

alter table diacerto.atendimentos
  add constraint atendimentos_cancelamento_check check ((status = 'cancelado') = (cancelado_por is not null));
