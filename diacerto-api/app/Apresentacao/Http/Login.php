<?php

namespace App\Apresentacao\Http;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Laravel\Socialite\Facades\Socialite;

/**
 * Login com conta Google (OAuth pelo Laravel Socialite, sem sessão no servidor). Na volta, o
 * servidor emite o token do DiaCerto e devolve o navegador para a tela, com o token no fragmento
 * (#token=...), que não vai para logs nem para o cabeçalho Referer.
 */
class Login
{
    public function __construct(private readonly Sessao $sessao, private readonly array $origens)
    {
    }

    private function voltaPermitida(string $volta): bool
    {
        $u = parse_url($volta);
        if (!$u || empty($u['scheme']) || empty($u['host'])) return false;
        $origem = $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
        return in_array($origem, $this->origens, true);
    }

    public function entrar(Request $request): RedirectResponse
    {
        $volta = (string) $request->query('volta', $this->origens[0] . '/diacerto/');
        if (!$this->voltaPermitida($volta)) abort(400, 'Endereço de volta não autorizado.');
        return Socialite::driver('google')->stateless()->scopes(['openid', 'email'])
            ->with(['state' => $this->sessao->estado($volta), 'prompt' => 'select_account'])->redirect();
    }

    public function retorno(Request $request): RedirectResponse
    {
        $volta = $this->sessao->lerEstado((string) $request->query('state', ''));
        if (!$this->voltaPermitida($volta)) abort(400, 'Endereço de volta não autorizado.');
        $base = strtok($volta, '#');
        try {
            $g = Socialite::driver('google')->stateless()->user();
        } catch (\Throwable) {
            return redirect()->away($base . '#erroLogin=' . rawurlencode('Não foi possível entrar com o Google. Tente de novo.'));
        }
        $verificado = ($g->user['email_verified'] ?? $g->user['verified_email'] ?? false);
        if (!$g->getEmail() || ($verificado !== true && $verificado !== 'true')) {
            return redirect()->away($base . '#erroLogin=' . rawurlencode('Esta conta Google não tem e-mail verificado.'));
        }
        $token = $this->sessao->emitir($g->getEmail(), (string) $g->getId(), $g->getName());
        return redirect()->away($base . '#token=' . rawurlencode($token));
    }
}
