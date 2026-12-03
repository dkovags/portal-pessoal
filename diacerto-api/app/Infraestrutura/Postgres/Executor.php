<?php

namespace App\Infraestrutura\Postgres;

/**
 * Executor de SQL usado pelos repositórios. Os parâmetros seguem o estilo $1, $2 do Postgres;
 * arrays e datas viram JSON. Cada consulta volta como lista de arrays associativos, com os
 * valores no formato JSON do Postgres (o SQL é embrulhado em json_agg), como no original.
 */
interface Executor
{
    /** @return array<int, array<string, mixed>> */
    public function consultar(string $sql, array $params = []): array;

    public function executar(string $sql, array $params = []): void;
}
