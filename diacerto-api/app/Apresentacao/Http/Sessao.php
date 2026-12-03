<?php

namespace App\Apresentacao\Http;

use Firebase\JWT\JWT;
use Firebase\JWT\Key;

/**
 * Sessão do DiaCerto: depois do login Google, o servidor emite um JWT próprio (HS256) que o
 * navegador manda em cada chamada (Authorization: Bearer). Substitui o token do Neon Auth.
 */
class Sessao
{
    public function __construct(private readonly string $segredo, private readonly string $emissor, private readonly int $horas = 12)
    {
        if (strlen($segredo) < 32) throw new \RuntimeException('JWT_SEGREDO precisa de ao menos 32 caracteres.');
    }

    public function emitir(string $email, string $sub, ?string $nome = null): string
    {
        $agora = time();
        return JWT::encode(['iss' => $this->emissor, 'sub' => $sub, 'email' => strtolower($email), 'nome' => $nome,
            'iat' => $agora, 'nbf' => $agora - 30, 'exp' => $agora + $this->horas * 3600], $this->segredo, 'HS256');
    }

    /** @return array dados do token (sub, email, exp...) */
    public function verificar(string $token): array
    {
        try {
            JWT::$leeway = 30;
            $p = (array) JWT::decode($token, new Key($this->segredo, 'HS256'));
        } catch (\Throwable $e) {
            throw new TokenInvalido('Sessão expirada ou inválida.');
        }
        if (($p['iss'] ?? null) !== $this->emissor) throw new TokenInvalido('Emissor não reconhecido.');
        if (empty($p['email'])) throw new TokenInvalido('Conta sem e-mail.');
        return $p;
    }

    /** Estado do OAuth assinado (sem sessão no servidor): para onde voltar, com validade de 10 minutos. */
    public function estado(string $volta): string
    {
        return JWT::encode(['volta' => $volta, 'exp' => time() + 600, 'n' => bin2hex(random_bytes(8))], $this->segredo, 'HS256');
    }

    public function lerEstado(string $estado): string
    {
        try {
            return (string) ((array) JWT::decode($estado, new Key($this->segredo, 'HS256')))['volta'];
        } catch (\Throwable) {
            throw new TokenInvalido('Login expirado. Tente entrar de novo.');
        }
    }
}
