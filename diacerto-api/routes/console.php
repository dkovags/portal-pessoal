<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Leva o banco para outro Neon (ex.: São Paulo): cria o esquema, confere as colunas e copia os dados.
// php artisan diacerto:copiar-banco "postgresql://...origem" "postgresql://...destino"
Artisan::command('diacerto:copiar-banco {origem} {destino}', function (string $origem, string $destino) {
    $copia = new App\Infraestrutura\Postgres\CopiaDeBanco(new App\Infraestrutura\Postgres\ExecutorNeonHttp($origem),
        new App\Infraestrutura\Postgres\ExecutorNeonHttp($destino), fn ($m) => $this->line($m));
    $copia->criarEsquema(database_path('esquema.sql'));
    $o = $copia->colunas(new App\Infraestrutura\Postgres\ExecutorNeonHttp($origem));
    $d = $copia->colunas(new App\Infraestrutura\Postgres\ExecutorNeonHttp($destino));
    if ($o !== $d) {
        $this->error('As colunas da origem e do destino não batem:');
        foreach (array_diff($o, $d) as $c) $this->line("  só na origem: {$c}");
        foreach (array_diff($d, $o) as $c) $this->line("  só no destino: {$c}");
        return 1;
    }
    $this->info('Colunas conferidas (' . count($o) . ').');
    $total = array_sum($copia->copiarDados());
    $this->info("Cópia concluída: {$total} linhas.");
})->purpose('Copia o banco do DiaCerto para outro projeto Neon');
