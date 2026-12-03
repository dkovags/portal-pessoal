<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Regra de dependência da arquitetura em camadas: cada camada só usa as mais internas.
 * dominio ← aplicacao ← infraestrutura ← apresentacao. Domínio e aplicação não conhecem
 * o Laravel, a rede nem o banco.
 */
class CamadasTest extends TestCase
{
    private const PROIBIDO = [
        'Dominio' => ['App\\Aplicacao', 'App\\Infraestrutura', 'App\\Apresentacao', 'Illuminate\\', 'Laravel\\', 'PDO', 'curl_'],
        'Aplicacao' => ['App\\Infraestrutura', 'App\\Apresentacao', 'Illuminate\\', 'Laravel\\', 'PDO', 'curl_'],
        'Infraestrutura' => ['App\\Apresentacao', 'Illuminate\\', 'Laravel\\'],
    ];

    public static function arquivos(): array
    {
        $casos = [];
        foreach (array_keys(self::PROIBIDO) as $camada) {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__ . "/../../app/{$camada}")) as $f) {
                if ($f->getExtension() === 'php') $casos[basename($camada) . '/' . $f->getFilename()] = [$camada, $f->getPathname()];
            }
        }
        return $casos;
    }

    /** @dataProvider arquivos */
    #[\PHPUnit\Framework\Attributes\DataProvider('arquivos')]
    public function test_camada_so_usa_as_mais_internas(string $camada, string $arquivo): void
    {
        // tira comentários antes de procurar
        $codigo = '';
        foreach (token_get_all(file_get_contents($arquivo)) as $t) {
            if (is_array($t) && in_array($t[0], [T_COMMENT, T_DOC_COMMENT], true)) continue;
            $codigo .= is_array($t) ? $t[1] : $t;
        }
        foreach (self::PROIBIDO[$camada] as $proibido) {
            $this->assertStringNotContainsString($proibido, $codigo, "{$arquivo} usa {$proibido}");
        }
    }
}
