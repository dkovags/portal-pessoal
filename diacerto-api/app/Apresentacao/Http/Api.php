<?php

namespace App\Apresentacao\Http;

use App\Dominio\RegraDeNegocioViolada;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

use function App\Aplicacao\comAuditoria;
use function App\Dominio\paraJson;

/**
 * API HTTP do DiaCerto: expõe os casos de uso com login e permissões. Mesmo contrato do
 * servidor original: GET /saude · GET /eu · POST /casos/{nome} com { "args": [...] }.
 * Respostas: { resultado } ou { erro: { codigo, mensagem } }.
 */
class Api
{
    private const LIMITE_CORPO = 64 * 1024;

    public function __construct(
        private readonly array $casos,
        private readonly array $dep,
        private readonly Sessao $sessao,
        private readonly \Closure $verificarBanco,
        private readonly ?array $emailsPermitidos,
    ) {
    }

    // campos que são mapas (objetos) no contrato: vazios saem como {} e não como []
    private const MAPAS = ['transportePorRegiao', 'agendaSemanal', 'disponibilidade', 'agenda', 'verificacao', 'porCategoria', 'porCanal'];

    private static function mapasVazios(mixed $v): mixed
    {
        if (!is_array($v)) return $v;
        foreach ($v as $k => $x) {
            $v[$k] = is_string($k) && in_array($k, self::MAPAS, true) && $x === [] ? new \stdClass() : self::mapasVazios($x);
        }
        return $v;
    }

    public static function responder(int $status, array $corpo): JsonResponse
    {
        return response()->json(self::mapasVazios(paraJson($corpo)), $status, ['Cache-Control' => 'no-store'],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    private static function erro(int $status, string $codigo, string $mensagem): JsonResponse
    {
        return self::responder($status, ['erro' => ['codigo' => $codigo, 'mensagem' => $mensagem]]);
    }

    /** Quem está logado (e-mail e perfil), ou null sem token. */
    private function quemE(Request $request): ?array
    {
        $auth = (string) $request->header('Authorization', '');
        if (!str_starts_with(strtolower($auth), 'bearer ')) return null;
        $p = $this->sessao->verificar(trim(substr($auth, 7)));
        $email = strtolower((string) $p['email']);
        return ['email' => $email, 'perfil' => $this->dep['perfis']->porEmail($email)];
    }

    /** Protótipo fechado: com a lista ligada, quem não está nela não passa daqui. */
    private function barrar(?array $u): ?JsonResponse
    {
        if (!$this->emailsPermitidos) return null;
        if (!$u) return self::erro(401, 'LOGIN', 'Protótipo fechado para testes. Entre com a conta autorizada.');
        if (!in_array($u['email'], $this->emailsPermitidos, true)) return self::erro(403, 'RESTRITO', "Protótipo fechado para testes. A conta {$u['email']} não tem acesso.");
        return null;
    }

    public function saude(): JsonResponse
    {
        try {
            ($this->verificarBanco)();
            return self::responder(200, ['ok' => true, 'banco' => 'ok']);
        } catch (\Throwable $e) {
            Log::error($e);
            return self::responder(503, ['ok' => false, 'banco' => 'falha']);
        }
    }

    public function eu(Request $request): JsonResponse
    {
        return $this->protegido(function () use ($request) {
            $u = $this->quemE($request);
            if ($barrado = $this->barrar($u)) return $barrado;
            if (!$u) return self::erro(401, 'LOGIN', 'Entre com a sua conta.');
            $pendentes = $u['perfil'] ? ($this->casos['aceitesPendentes'])(['email' => $u['email'], 'papel' => $u['perfil']['papel']]) : [];
            return self::responder(200, ['resultado' => ['email' => $u['email'], ...($u['perfil'] ?? ['papel' => null]), 'aceitesPendentes' => $pendentes]]);
        });
    }

    public function caso(Request $request, string $nome): JsonResponse
    {
        return $this->protegido(function () use ($request, $nome) {
            if (!preg_match('/^[A-Za-z]+$/', $nome) || !isset($this->casos[$nome])) return self::erro(404, 'CASO', 'Operação desconhecida.');
            $texto = $request->getContent();
            if (strlen($texto) > self::LIMITE_CORPO) return self::erro(413, 'TAMANHO', 'Pedido grande demais.');
            $corpo = $texto === '' ? [] : json_decode($texto, true, 64, JSON_THROW_ON_ERROR);
            $args = is_array($corpo) && array_key_exists('args', $corpo) ? $corpo['args'] : [];
            $u = $this->quemE($request);
            if ($barrado = $this->barrar($u)) return $barrado;
            $permitidos = Permissoes::autorizar($nome, $args, $u['perfil'] ?? null, $this->dep, $u['email'] ?? null);
            // RF15: ações da operação ficam na trilha de auditoria em nome de quem está logado
            $alvo = ($u['perfil']['papel'] ?? null) === 'operacao' ? comAuditoria($this->casos, $this->dep, $u['email']) : $this->casos;
            $resultado = ($alvo[$nome])(...$permitidos);
            return self::responder(200, ['resultado' => $resultado]);
        });
    }

    private function protegido(\Closure $f): JsonResponse
    {
        try {
            return $f();
        } catch (RegraDeNegocioViolada $e) {
            return self::erro(422, $e->codigo, $e->getMessage());
        } catch (SemPermissao $e) {
            return self::erro(403, 'PERMISSAO', $e->getMessage());
        } catch (TokenInvalido) {
            return self::erro(401, 'LOGIN', 'Sua sessão expirou. Entre de novo.');
        } catch (\JsonException) {
            return self::erro(400, 'JSON', 'Pedido inválido.');
        } catch (\TypeError|\ArgumentCountError $e) {
            // argumento com formato errado vindo do navegador (no original, um TypeError do JavaScript)
            Log::warning($e);
            return self::erro(422, 'ARGUMENTOS', 'Argumentos inválidos.');
        } catch (\Throwable $e) {
            Log::error($e);
            return self::erro(500, 'INTERNO', 'Erro interno. Tente de novo em instantes.');
        }
    }
}
