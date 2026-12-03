<?php

namespace App\Infraestrutura\Postgres;

/**
 * Cria o esquema do DiaCerto num banco vazio e copia os dados de outro banco (schema diacerto),
 * tabela por tabela, na ordem das chaves estrangeiras. Usado para levar o banco para o Neon de
 * São Paulo; pode rodar de novo na hora da troca (o destino é esvaziado antes de copiar).
 */
class CopiaDeBanco
{
    public function __construct(private Executor $origem, private Executor $destino, private ?\Closure $avisar = null)
    {
    }

    private function avisar(string $m): void
    {
        if ($this->avisar) ($this->avisar)($m);
    }

    public function criarEsquema(string $arquivoSql): void
    {
        $existe = $this->destino->consultar("select 1 as x from information_schema.schemata where schema_name = 'diacerto'");
        if ($existe) { $this->avisar('Esquema diacerto já existe no destino.'); return; }
        $sql = preg_replace('/^\s*--.*$/m', '', file_get_contents($arquivoSql));
        foreach (preg_split('/;\s*$/m', $sql) as $comando) {
            if (trim($comando) !== '') $this->destino->executar($comando);
        }
        $this->avisar('Esquema criado.');
    }

    /** Colunas (tabela.coluna:tipo) de um banco, para conferir se origem e destino batem. */
    public function colunas(Executor $db): array
    {
        $linhas = $db->consultar("select table_name || '.' || column_name || ':' || data_type as c from information_schema.columns
            where table_schema = 'diacerto' order by 1");
        return array_column($linhas, 'c');
    }

    /** Tabelas em ordem: primeiro as que não dependem de outras. */
    private function tabelasEmOrdem(): array
    {
        $tabelas = array_column($this->destino->consultar("select tablename from pg_tables where schemaname = 'diacerto' order by 1"), 'tablename');
        $deps = [];
        foreach ($this->destino->consultar("select c.conrelid::regclass::text as de, c.confrelid::regclass::text as para from pg_constraint c
            join pg_namespace n on n.oid = c.connamespace where c.contype = 'f' and n.nspname = 'diacerto'") as $d) {
            $de = str_replace('diacerto.', '', $d['de']);
            $para = str_replace('diacerto.', '', $d['para']);
            if ($de !== $para) $deps[$de][] = $para;
        }
        $ordem = [];
        $emVisita = [];
        $visitar = function ($t) use (&$visitar, &$ordem, &$emVisita, $deps) {
            if (in_array($t, $ordem, true) || isset($emVisita[$t])) return; // ciclo: segue sem repetir
            $emVisita[$t] = true;
            foreach ($deps[$t] ?? [] as $p) $visitar($p);
            $ordem[] = $t;
        };
        foreach ($tabelas as $t) $visitar($t);
        return $ordem;
    }

    /** @return array<string,int> linhas copiadas por tabela */
    public function copiarDados(): array
    {
        $ordem = $this->tabelasEmOrdem();
        $this->destino->executar('truncate ' . implode(', ', array_map(fn ($t) => "diacerto.{$t}", $ordem)) . ' restart identity cascade');
        $contagem = [];
        foreach ($ordem as $t) {
            // as linhas vão como texto JSON, sem passar por arrays do PHP (que perderiam a diferença entre {} e [])
            $r = $this->origem->consultar("select count(*)::int as n, coalesce(json_agg(t), '[]'::json)::text as j from diacerto.{$t} t")[0];
            $contagem[$t] = $r['n'];
            if (!$r['n']) continue;
            $colunas = array_column($this->destino->consultar("select column_name from information_schema.columns
                where table_schema = 'diacerto' and table_name = \$1 order by ordinal_position", [$t]), 'column_name');
            $lista = implode(', ', array_map(fn ($c) => '"' . $c . '"', $colunas));
            $identidade = $this->destino->consultar("select 1 as x from information_schema.columns where table_schema = 'diacerto' and table_name = \$1
                and is_identity = 'YES' and identity_generation = 'ALWAYS'", [$t]) ? ' overriding system value' : '';
            $this->destino->executar("insert into diacerto.{$t} ({$lista}){$identidade} select {$lista} from json_populate_recordset(null::diacerto.{$t}, \$1::json)", [$r['j']]);
            $this->avisar("{$t}: {$contagem[$t]} linhas");
        }
        // as colunas de identidade continuam do maior id copiado
        foreach ($this->destino->consultar("select table_name, column_name from information_schema.columns
            where table_schema = 'diacerto' and is_identity = 'YES'") as $c) {
            $this->destino->executar("select setval(pg_get_serial_sequence('diacerto.{$c['table_name']}', '{$c['column_name']}'),
                coalesce((select max({$c['column_name']}) from diacerto.{$c['table_name']}), 0) + 1, false)");
        }
        return $contagem;
    }
}
