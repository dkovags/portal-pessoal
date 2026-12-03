<?php

namespace Tests\Unit;

use App\Dominio\RegraDeNegocioViolada;
use PHPUnit\Framework\TestCase;

use function App\Dominio\{
    agendaEfetiva, calcularAtendimento, calcularCancelamentoPeloCliente, dt, fimDoDia, normalizarCpf, novaMensagem, novoPacote,
    paraJson, remarcarAtendimento, situacaoDoPacote, validarPausa, validarPrecosDaDiarista, verificarLimiteSemanal
};

/** Regras de negócio puras, com os mesmos valores esperados do sistema original. */
class DominioTest extends TestCase
{
    protected function setUp(): void
    {
        date_default_timezone_set('America/Sao_Paulo');
    }

    public function test_comissao_so_sobre_o_servico_e_cupom_nao_reduz_a_diarista(): void
    {
        $avulso = calcularAtendimento(['servico' => 15000, 'transporte' => 1000, 'modalidade' => 'avulso', 'cupom' => 2000]);
        $this->assertSame(['servico' => 15000, 'transporte' => 1000, 'taxaCliente' => 1500, 'cupom' => 2000, 'totalCliente' => 15500,
            'recebeDiarista' => 13000, 'comissao' => 3000, 'receitaPlataforma' => 2500], $avulso);
        $pacote = calcularAtendimento(['servico' => 15000, 'transporte' => 1000, 'modalidade' => 'pacote', 'descontoPacote' => 0.1]);
        $this->assertSame(15700, $pacote['totalCliente']);
        $this->assertSame(12475, $pacote['recebeDiarista']);
    }

    public function test_cupom_limitado_a_receita_da_plataforma(): void
    {
        $r = calcularAtendimento(['servico' => 13000, 'transporte' => 0, 'modalidade' => 'avulso', 'cupom' => 99999]);
        $this->assertSame(2600 + 1500, $r['cupom']);
        $this->assertSame(0, $r['receitaPlataforma']);
    }

    public function test_piso_da_diaria(): void
    {
        $this->expectException(RegraDeNegocioViolada::class);
        $this->expectExceptionMessage('A diária está abaixo da remuneração mínima (R$ 130,00).');
        validarPrecosDaDiarista(['diaria' => 12000, 'meiaDiaria' => 8000, 'transporte' => 0, 'descontoPacote' => 0]);
    }

    public function test_cancelamento_pelo_cliente(): void
    {
        $a = ['inicio' => dt('2026-12-10T08:00'), 'totalCliente' => 17500, 'recebeDiarista' => 13000];
        $this->assertTrue(calcularCancelamentoPeloCliente($a, dt('2026-12-09T07:59'))['gratuito']);
        $tarde = calcularCancelamentoPeloCliente($a, dt('2026-12-09T09:00'));
        $this->assertSame(['gratuito' => false, 'reembolsoCliente' => 11000, 'devidoDiarista' => 6500], $tarde);
    }

    public function test_limite_semanal_da_dupla(): void
    {
        $this->expectExceptionMessage('A mesma profissional pode atender você até 2 vezes por semana.');
        verificarLimiteSemanal(dt('2026-12-11T08:00'), [dt('2026-12-07T08:00'), dt('2026-12-09T08:00')]);
    }

    public function test_agenda_efetiva_com_semana_padrao_folga_e_pausa(): void
    {
        $d = ['agendaSemanal' => [1 => ['inicio' => 8, 'fim' => 17]], 'disponibilidade' => ['2026-12-05' => ['inicio' => 9, 'fim' => 13]],
            'folgas' => ['2026-12-14'], 'pausadoAte' => null];
        $agenda = agendaEfetiva($d, dt('2026-12-03T10:00'), 14);
        $this->assertSame(['2026-12-05', '2026-12-07'], array_keys($agenda));
        $this->assertSame([], agendaEfetiva([...$d, 'pausadoAte' => '2026-12-31'], dt('2026-12-03T10:00'), 14));
    }

    public function test_pausa_ate_120_dias(): void
    {
        $this->assertSame('2026-12-20', validarPausa('2026-12-20', dt('2026-12-03T10:00')));
        $this->expectExceptionMessage('A pausa vai até 120 dias.');
        validarPausa('2027-06-01', dt('2026-12-03T10:00'));
    }

    public function test_remarcacao_uma_vez_e_24h_antes(): void
    {
        $a = ['status' => 'aceito', 'inicio' => dt('2026-12-10T08:00'), 'remarcacoes' => 0];
        $novo = ['inicio' => dt('2026-12-12T08:00'), 'horaInicio' => 8, 'horaFim' => 17, 'agora' => dt('2026-12-08T08:00')];
        $r = remarcarAtendimento($a, $novo);
        $this->assertSame('solicitado', $r['status']);
        $this->expectExceptionMessage('Este atendimento já foi remarcado uma vez.');
        remarcarAtendimento($r, $novo);
    }

    public function test_mensagem_oculta_contato(): void
    {
        $a = ['id' => 'a1', 'clienteId' => 'c1', 'diaristaId' => 'd1', 'status' => 'aceito', 'inicio' => dt('2026-12-10T08:00'), 'horaFim' => 17];
        $m = novaMensagem(['id' => 'm1', 'atendimento' => $a, 'autor' => ['tipo' => 'cliente', 'id' => 'c1'],
            'texto' => 'Me liga no (61) 99999-1234 ou ana@x.com', 'agora' => dt('2026-12-09T10:00')]);
        $this->assertSame('Me liga no [contato oculto] ou [contato oculto]', $m['texto']);
        $this->assertTrue($m['contatoOculto']);
    }

    public function test_cpf(): void
    {
        $this->assertSame('52998224725', normalizarCpf('529.982.247-25'));
        $this->expectExceptionMessage('CPF inválido.');
        normalizarCpf('111.111.111-11');
    }

    public function test_pacote_saldo_e_desistencia(): void
    {
        $p = novoPacote(['id' => 'p1', 'clienteId' => 'c1', 'diaristaId' => 'd1', 'duracao' => 'diaria', 'metodo' => 'pix', 'agora' => dt('2026-12-01T10:00'),
            'precos' => ['diaria' => 15000, 'meiaDiaria' => 8000, 'transporte' => 1000, 'descontoPacote' => 0.1]]);
        $this->assertSame('2027-03-01', $p['validade']->format('Y-m-d'));
        $s = situacaoDoPacote($p, [['pacoteId' => 'p1', 'status' => 'aceito']], dt('2026-12-03T10:00'));
        $this->assertSame([3, 1, true], [$s['saldo'], $s['agendados'], $s['desistencia']]);
    }

    public function test_datas_em_json_como_no_javascript(): void
    {
        $this->assertSame('2026-12-10T11:00:00.000Z', paraJson(dt('2026-12-10T08:00')));
        $this->assertSame('2026-12-11T03:00:00.000Z', paraJson(fimDoDia(dt('2026-12-10T08:00'))));
        $this->assertSame('2026-12-10T00:00:00.000Z', paraJson(dt('2026-12-10')), 'AAAA-MM-DD é meia-noite UTC, como new Date() do JS');
    }
}
