<?php
// Rotas da API do DiaCerto (mesmo contrato do servidor original) e do login Google.

use App\Apresentacao\Http\Api;
use App\Apresentacao\Http\Login;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/saude', fn () => app(Api::class)->saude());
Route::get('/eu', fn (Request $r) => app(Api::class)->eu($r));
Route::post('/casos/{nome}', fn (Request $r, string $nome) => app(Api::class)->caso($r, $nome))->where('nome', '[A-Za-z]+');
Route::options('/{qualquer}', fn () => response('', 204))->where('qualquer', '.*');

Route::get('/auth/google', fn (Request $r) => app(Login::class)->entrar($r));
Route::get('/auth/google/retorno', fn (Request $r) => app(Login::class)->retorno($r));

Route::fallback(fn () => Api::responder(404, ['erro' => ['codigo' => 'ROTA', 'mensagem' => 'Rota não encontrada.']]));
