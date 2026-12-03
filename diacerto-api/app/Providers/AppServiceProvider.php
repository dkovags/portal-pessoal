<?php

namespace App\Providers;

use App\Apresentacao\Http\Api;
use App\Apresentacao\Http\Login;
use App\Apresentacao\Http\Sessao;
use App\Infraestrutura\Postgres\Executor;
use App\Infraestrutura\Postgres\ExecutorNeonHttp;
use App\Infraestrutura\Postgres\ExecutorPdo;
use Illuminate\Support\ServiceProvider;

use function App\Aplicacao\criarCasosDeUso;
use function App\Infraestrutura\criarInfraestruturaPostgres;

/**
 * Raiz de composição: a única parte que conhece as implementações concretas. Liga o banco,
 * os repositórios, os casos de uso, a sessão e a API.
 */
class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton('diacerto.origens', fn () => config('diacerto.origens') ?: ['https://pessoal.kovags.com']);

        $this->app->singleton(Executor::class, function () {
            $url = (string) config('diacerto.database_url');
            return config('diacerto.executor') === 'http' ? new ExecutorNeonHttp($url) : new ExecutorPdo($url);
        });

        $this->app->singleton('diacerto.dep', fn ($app) => criarInfraestruturaPostgres($app->make(Executor::class)));

        $this->app->singleton(Sessao::class, fn () => new Sessao((string) config('diacerto.jwt_segredo'), rtrim((string) config('app.url'), '/'), config('diacerto.sessao_horas')));

        $this->app->singleton(Api::class, function ($app) {
            $dep = $app->make('diacerto.dep');
            $db = $app->make(Executor::class);
            return new Api(criarCasosDeUso($dep), $dep, $app->make(Sessao::class), fn () => $db->consultar('select 1 as ok'),
                config('diacerto.acesso_restrito_a') ?: null);
        });

        $this->app->singleton(Login::class, fn ($app) => new Login($app->make(Sessao::class), $app->make('diacerto.origens')));
    }
}
