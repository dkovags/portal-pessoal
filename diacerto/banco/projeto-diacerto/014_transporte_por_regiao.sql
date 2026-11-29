-- Transporte por região: a profissional pode cobrar um transporte diferente em cada região que atende.
-- Chave = nome da região, valor = centavos. Região sem valor usa a coluna transporte (padrão).
-- O transporte continua inteiro para ela, fora da comissão. Só acrescenta colunas.

alter table diacerto.diaristas add column if not exists transporte_por_regiao jsonb not null default '{}'
  constraint diaristas_transporte_por_regiao_check check (jsonb_typeof(transporte_por_regiao) = 'object');
alter table diacerto.candidaturas add column if not exists transporte_por_regiao jsonb not null default '{}'
  constraint candidaturas_transporte_por_regiao_check check (jsonb_typeof(transporte_por_regiao) = 'object');
