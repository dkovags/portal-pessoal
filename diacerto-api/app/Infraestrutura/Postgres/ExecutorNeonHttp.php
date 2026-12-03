<?php

namespace App\Infraestrutura\Postgres;

use function App\Dominio\paraJson;

/**
 * Executor sobre o SQL por HTTP do Neon (o protocolo do driver serverless), pela porta 443.
 * Serve para hospedagens compartilhadas que bloqueiam a porta 5432 ou não têm pdo_pgsql.
 */
class ExecutorNeonHttp implements Executor
{
    private array $destinos;
    private int $destino = 0;

    public function __construct(private readonly string $urlConexao)
    {
        $host = parse_url($urlConexao, PHP_URL_HOST);
        if (!$host) throw new FalhaNoBanco('DATABASE_URL inválida.');
        $this->destinos = ["https://{$host}/sql", 'https://api.' . implode('.', array_slice(explode('.', $host), 1)) . '/sql'];
    }

    private function enviar(string $query, array $params): array
    {
        $valores = array_map(function ($v) {
            $v = paraJson($v);
            if ($v === null) return null;
            if (is_array($v) || is_object($v)) return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if (is_bool($v)) return $v ? 'true' : 'false';
            return (string) $v;
        }, array_values($params));
        for (;;) {
            $ch = curl_init($this->destinos[$this->destino]);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 30,
                CURLOPT_HTTPHEADER => [
                    'Content-Type: application/json',
                    'Neon-Connection-String: ' . $this->urlConexao,
                    'Neon-Raw-Text-Output: true',
                    'Neon-Array-Mode: true',
                ],
                CURLOPT_POSTFIELDS => json_encode(['query' => $query, 'params' => $valores], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ]);
            $corpo = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $erro = curl_error($ch);
            curl_close($ch);
            if ($corpo === false) throw new FalhaNoBanco('Falha ao acessar o banco.', $erro);
            if ($status === 404 && $this->destino + 1 < count($this->destinos)) { $this->destino++; continue; }
            $json = json_decode((string) $corpo, true);
            if ($status < 200 || $status >= 300) throw new FalhaNoBanco('Falha ao acessar o banco.', $json['message'] ?? $status);
            return $json ?? [];
        }
    }

    public function consultar(string $sql, array $params = []): array
    {
        $r = $this->enviar("select coalesce(json_agg(t), '[]'::json)::text as r from ({$sql}) t", $params);
        return json_decode((string) ($r['rows'][0][0] ?? '[]'), true) ?? [];
    }

    public function executar(string $sql, array $params = []): void
    {
        $this->enviar($sql, $params);
    }
}
