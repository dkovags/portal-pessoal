-- Regiões preferenciais da profissional (até N, parâmetro) e acompanhamento de ocorrências
-- (acolhimento com responsável, próxima ação com prazo e histórico). Só acrescenta colunas.

alter table diacerto.diaristas add column if not exists regioes_preferenciais text[] not null default '{}';
alter table diacerto.candidaturas add column if not exists regioes_preferenciais text[] not null default '{}';

alter table diacerto.ocorrencias add column if not exists acolhida_em timestamptz;
alter table diacerto.ocorrencias add column if not exists responsavel text not null default ''
  constraint ocorrencias_responsavel_check check (length(responsavel) <= 120);
alter table diacerto.ocorrencias add column if not exists acompanhamentos jsonb not null default '[]'
  constraint ocorrencias_acompanhamentos_check check (jsonb_typeof(acompanhamentos) = 'array');
alter table diacerto.ocorrencias add column if not exists proxima_acao text not null default ''
  constraint ocorrencias_proxima_acao_check check (length(proxima_acao) <= 300);
alter table diacerto.ocorrencias add column if not exists proxima_acao_ate timestamptz;
