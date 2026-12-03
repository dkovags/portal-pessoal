<?php

namespace App\Apresentacao\Http;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** CORS só para as origens configuradas (ORIGENS), como no servidor original. */
class Cors
{
    public function handle(Request $request, Closure $next): Response
    {
        $origens = app('diacerto.origens');
        $origem = (string) $request->header('Origin', '');
        $cabecalhos = [
            'Access-Control-Allow-Origin' => in_array($origem, $origens, true) ? $origem : $origens[0],
            'Access-Control-Allow-Headers' => 'authorization, content-type',
            'Access-Control-Allow-Methods' => 'GET, POST, OPTIONS',
            'Access-Control-Max-Age' => '600',
            'Vary' => 'Origin',
        ];
        if ($origem !== '' && !in_array($origem, $origens, true)) {
            $r = Api::responder(403, ['erro' => ['codigo' => 'ORIGEM', 'mensagem' => 'Origem não autorizada.']]);
        } elseif ($request->getMethod() === 'OPTIONS') {
            $r = response('', 204);
        } else {
            $r = $next($request);
        }
        foreach ($cabecalhos as $k => $v) $r->headers->set($k, $v);
        return $r;
    }
}
