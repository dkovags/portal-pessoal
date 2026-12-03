<?php
// Parâmetros comerciais do piloto. São hipóteses de teste e devem ser configuráveis (RF7).

namespace App\Dominio;

function parametrosPadrao(): array
{
    static $p = null;
    return $p ??= [
        'comissao' => ['avulso' => 0.20, 'pacote' => 0.15],
        'taxaCliente' => ['avulso' => reais(15), 'pacote' => reais(12)],
        'piso' => ['diaria' => reais(130), 'meiaDiaria' => reais(70)],
        'pacote' => ['quantidade' => 4, 'descontoMaximo' => 0.30, 'validadeMeses' => 3],
        'limiteSemanalMesmoCliente' => 2,
        'cancelamento' => ['horasGratuitas' => 24, 'percentualDevidoDiarista' => 0.5],
        'janela' => ['inicio' => 7, 'fim' => 20],
        // RF03: horas que o cliente tem para confirmar ou contestar a conclusão
        'conclusao' => ['horasParaContestar' => 24],
        'custosVariaveis' => ['taxaPix' => 0.0099, 'taxaCartao' => 0.038, 'tarifaSplit' => reais(1), 'aliquotaImposto' => 0.06,
            'seguro' => reais(4), 'reserva' => reais(4), 'suporte' => reais(8)],
        'metasPiloto' => ['recompraVerde' => 0.5, 'recompraVermelho' => 0.3, 'vazamentoVerde' => 0.15, 'vazamentoVermelho' => 0.3,
            'cancelamentoVerde' => 0.1, 'cancelamentoVermelho' => 0.2, 'faltaVerde' => 0.05, 'faltaVermelho' => 0.1, 'margemVerde' => reais(15),
            'perdaVerde' => 0.5, 'perdaVermelho' => 0.8],
        // RF21: orçamento do piloto
        'piloto' => ['tetoPerda' => reais(10000), 'custoFixoMensal' => reais(1500), 'divulgacaoMensal' => reais(500)],
        'regioes' => ['preferenciaisMaximo' => 3],
        'ocorrencias' => ['acolhimentoGraveHoras' => 2],
        'indicacaoProfissional' => ['atendimentos' => 5, 'clientesDistintos' => 3, 'avaliacoesMinimas' => 3, 'notaMinima' => 4.5, 'prazoDias' => 60,
            'bonus' => reais(100), 'inatividadeDias' => 365],
    ];
}

/** Parâmetros que a operação pode alterar e seus limites. */
function limitesEditaveis(): array
{
    static $l = null;
    return $l ??= [
        'comissao' => ['avulso' => [0, 0.5], 'pacote' => [0, 0.5]],
        'taxaCliente' => ['avulso' => [0, reais(100)], 'pacote' => [0, reais(100)]],
        'piso' => ['diaria' => [reais(50), reais(1000)], 'meiaDiaria' => [reais(30), reais(1000)]],
        'cancelamento' => ['horasGratuitas' => [0, 168], 'percentualDevidoDiarista' => [0, 1]],
        'pacote' => ['quantidade' => [2, 20], 'descontoMaximo' => [0, 0.3], 'validadeMeses' => [1, 24]],
        'piloto' => ['tetoPerda' => [0, reais(1000000)], 'custoFixoMensal' => [0, reais(100000)], 'divulgacaoMensal' => [0, reais(100000)]],
        'regioes' => ['preferenciaisMaximo' => [1, 8]],
        'ocorrencias' => ['acolhimentoGraveHoras' => [1, 72]],
        'indicacaoProfissional' => ['atendimentos' => [1, 50], 'clientesDistintos' => [1, 20], 'avaliacoesMinimas' => [0, 50], 'notaMinima' => [1, 5], 'prazoDias' => [7, 365],
            'bonus' => [0, reais(2000)], 'inatividadeDias' => [30, 3650]],
    ];
}

const PARAMETROS_INTEIROS = ['taxaCliente.avulso', 'taxaCliente.pacote', 'piso.diaria', 'piso.meiaDiaria',
    'cancelamento.horasGratuitas', 'pacote.quantidade', 'pacote.validadeMeses', 'piloto.tetoPerda', 'piloto.custoFixoMensal', 'piloto.divulgacaoMensal',
    'regioes.preferenciaisMaximo', 'ocorrencias.acolhimentoGraveHoras', 'indicacaoProfissional.atendimentos', 'indicacaoProfissional.clientesDistintos',
    'indicacaoProfissional.avaliacoesMinimas', 'indicacaoProfissional.prazoDias', 'indicacaoProfissional.bonus', 'indicacaoProfissional.inatividadeDias'];

/** Só a parte editável dos parâmetros, validada. */
function validarParametros(mixed $valores): array
{
    $saida = [];
    foreach (limitesEditaveis() as $grupo => $campos) {
        $saida[$grupo] = [];
        foreach ($campos as $campo => [$min, $max]) {
            // Number(undefined) é NaN; Number(null) é 0
            $g = is_array($valores) && is_array($valores[$grupo] ?? null) ? $valores[$grupo] : [];
            $v = array_key_exists($campo, $g) ? numero($g[$campo]) : NAN;
            $nome = "{$grupo}.{$campo}";
            if (!is_finite($v) || $v < $min || $v > $max || (in_array($nome, PARAMETROS_INTEIROS, true) && !inteiro($v))) {
                throw new RegraDeNegocioViolada('PARAMETRO', "Valor fora do permitido em {$nome} (de {$min} a {$max}).");
            }
            $saida[$grupo][$campo] = inteiro($v) && in_array($nome, PARAMETROS_INTEIROS, true) ? (int) $v : $v;
        }
    }
    if ($saida['piso']['meiaDiaria'] > $saida['piso']['diaria']) {
        throw new RegraDeNegocioViolada('PARAMETRO', 'O piso da meia diária não pode passar o da diária.');
    }
    return $saida;
}

/** Parâmetros completos: os padrões com a parte editável da versão vigente por cima. */
function aplicarParametros(array $base, ?array $editaveis): array
{
    if (!$editaveis) return $base;
    $r = $base;
    foreach (array_keys(limitesEditaveis()) as $grupo) {
        if (!empty($editaveis[$grupo])) $r[$grupo] = [...$base[$grupo], ...$editaveis[$grupo]];
    }
    return $r;
}

function parteEditavel(array $parametros): array
{
    $r = [];
    foreach (array_keys(limitesEditaveis()) as $g) $r[$g] = $parametros[$g];
    return $r;
}
