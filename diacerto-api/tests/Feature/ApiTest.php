<?php

namespace Tests\Feature;

use App\Apresentacao\Http\Sessao;
use Tests\TestCase;

/**
 * Contrato HTTP da API (mesmo do servidor original). Precisa de um Postgres com o esquema do
 * DiaCerto: rode com DATABASE_URL apontando para um banco de teste. Sem ele, o teste é pulado.
 */
class ApiTest extends TestCase
{
    private const ORIGEM = 'https://pessoal.kovags.com';

    protected function setUp(): void
    {
        parent::setUp();
        if (!getenv('DIACERTO_TESTE_API')) $this->markTestSkipped('Defina DIACERTO_TESTE_API=1 e DATABASE_URL de um banco de teste.');
    }

    private function caso(string $nome, array $args = [], ?string $email = null)
    {
        $h = ['Origin' => self::ORIGEM];
        if ($email) $h['Authorization'] = 'Bearer ' . app(Sessao::class)->emitir($email, 'teste');
        return $this->withHeaders($h)->postJson("/casos/{$nome}", ['args' => $args]);
    }

    public function test_saude(): void
    {
        $this->getJson('/saude')->assertOk()->assertExactJson(['ok' => true, 'banco' => 'ok']);
    }

    public function test_publico_sem_login(): void
    {
        $this->caso('parametrosVigentes')->assertOk()->assertJsonPath('resultado.janela', ['inicio' => 7, 'fim' => 20]);
    }

    public function test_sem_login_nao_passa(): void
    {
        $this->caso('buscarProfissionais', [[]])->assertStatus(403)->assertJsonPath('erro.codigo', 'PERMISSAO');
    }

    public function test_token_invalido(): void
    {
        $this->withHeaders(['Origin' => self::ORIGEM, 'Authorization' => 'Bearer abc'])->getJson('/eu')->assertStatus(401)->assertJsonPath('erro.codigo', 'LOGIN');
    }

    public function test_origem_nao_autorizada(): void
    {
        $this->withHeaders(['Origin' => 'https://outro.site'])->getJson('/saude')->assertStatus(403)->assertJsonPath('erro.codigo', 'ORIGEM');
    }

    public function test_caso_desconhecido(): void
    {
        $this->caso('naoExiste')->assertStatus(404)->assertJsonPath('erro.codigo', 'CASO');
    }

    public function test_regra_de_negocio_vira_422(): void
    {
        $this->caso('solicitarContato', [['nome' => 'Ma', 'celular' => '1']])->assertStatus(422)->assertJsonPath('erro.codigo', 'NOME');
    }
}
