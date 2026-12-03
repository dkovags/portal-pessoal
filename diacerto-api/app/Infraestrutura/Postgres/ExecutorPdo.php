<?php

namespace App\Infraestrutura\Postgres;

use PDO;

use function App\Dominio\paraJson;

/**
 * Executor sobre PDO (extensão pdo_pgsql), pela porta 5432. Os parâmetros $1, $2 viram :p1, :p2
 * com preparação emulada, que aceita o mesmo parâmetro mais de uma vez na consulta.
 */
class ExecutorPdo implements Executor
{
    private ?PDO $pdo = null;

    public function __construct(private readonly string $urlConexao)
    {
    }

    private function conexao(): PDO
    {
        if ($this->pdo) return $this->pdo;
        $u = parse_url($this->urlConexao);
        if (!$u || empty($u['host'])) throw new FalhaNoBanco('DATABASE_URL inválida.');
        parse_str($u['query'] ?? '', $q);
        $host = $u['host'];
        $dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=%s', $host, $u['port'] ?? 5432, ltrim($u['path'] ?? '/neondb', '/'), $q['sslmode'] ?? 'require');
        // libpq antiga (sem SNI) precisa do endpoint do Neon nas opções
        $endpoint = explode('.', $host)[0];
        if (str_starts_with($endpoint, 'ep-')) $dsn .= ";options='endpoint=" . preg_replace('/-pooler$/', '', $endpoint) . "'";
        $this->pdo = new PDO($dsn, urldecode($u['user'] ?? ''), urldecode($u['pass'] ?? ''), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_EMULATE_PREPARES => true,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_NUM,
        ]);
        $this->pdo->exec("set time zone 'UTC'");
        return $this->pdo;
    }

    private function preparar(string $sql, array $params): \PDOStatement
    {
        $sql = preg_replace('/\$(\d+)/', ':p$1', $sql);
        try {
            $st = $this->conexao()->prepare($sql);
            foreach (array_values($params) as $i => $v) {
                $v = paraJson($v);
                $valor = $v === null ? null : (is_array($v) || is_object($v) ? json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                    : (is_bool($v) ? ($v ? 'true' : 'false') : (string) $v));
                $st->bindValue(':p' . ($i + 1), $valor, $valor === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            }
            $st->execute();
            return $st;
        } catch (\PDOException $e) {
            throw new FalhaNoBanco('Falha ao acessar o banco.', $e->getMessage());
        }
    }

    public function consultar(string $sql, array $params = []): array
    {
        $st = $this->preparar("select coalesce(json_agg(t), '[]'::json)::text as r from ({$sql}) t", $params);
        return json_decode((string) $st->fetchColumn(), true) ?? [];
    }

    public function executar(string $sql, array $params = []): void
    {
        $this->preparar($sql, $params);
    }
}
