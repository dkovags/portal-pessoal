<?php
// RF06: cupons controlados pela operação. RF10: indicação usa o mesmo mecanismo (desconto no
// primeiro atendimento de quem chega e crédito para quem indicou).

namespace App\Dominio;

const TIPOS_CUPOM = ['campanha' => 'Campanha', 'indicacao' => 'Indicação', 'credito' => 'Crédito de indicação'];
const RECOMPENSA_INDICACAO = 3000;
const VALIDADE_CREDITO_MESES = 6;
const CUPOM_CONSOME = ['solicitado', 'aceito', 'em_andamento', 'concluido'];

function cupomInvalido(string $m = 'Cupom inválido ou expirado.'): RegraDeNegocioViolada
{
    return new RegraDeNegocioViolada('CUPOM_INVALIDO', $m);
}

function normalizarCodigo(mixed $c): string
{
    return mb_strtoupper(trim(texto($c)));
}

function novoCupom(array $d): array
{
    $codigo = normalizarCodigo($d['codigo'] ?? '');
    if (!preg_match('/^[A-Z0-9]{4,20}$/', $codigo)) throw new RegraDeNegocioViolada('CUPOM', 'O código tem de 4 a 20 letras ou números, sem espaço.');
    $descricao = trim(texto($d['descricao'] ?? ''));
    if (tam($descricao) < 3) throw new RegraDeNegocioViolada('CUPOM', 'Descreva o cupom (ao menos 3 caracteres).');
    $valor = array_key_exists('valor', $d) ? numero($d['valor']) : NAN;
    if (!inteiro($valor) || $valor < reais(1) || $valor > reais(100)) throw new RegraDeNegocioViolada('CUPOM', 'O desconto vai de R$ 1,00 a R$ 100,00.');
    $validoDe = dtValida($d['validoDe'] ?? null);
    $validoAte = dtValida($d['validoAte'] ?? null);
    if (!$validoDe || !$validoAte || ms($validoAte) <= ms($validoDe)) {
        throw new RegraDeNegocioViolada('CUPOM', 'Informe o início e o fim da validade (o fim depois do início).');
    }
    $limite = numero($d['limitePorCliente'] ?? 1);
    if (!inteiro($limite) || $limite < 1 || $limite > 20) throw new RegraDeNegocioViolada('CUPOM', 'O limite por cliente vai de 1 a 20 usos.');
    $om = $d['orcamentoMensal'] ?? null;
    $orcamento = $om === null || $om === '' ? null : numero($om);
    if ($orcamento !== null && (!inteiro($orcamento) || $orcamento < $valor)) {
        throw new RegraDeNegocioViolada('CUPOM', 'O orçamento mensal precisa cobrir ao menos um uso.');
    }
    $tipo = isset(TIPOS_CUPOM[$d['tipo'] ?? '']) ? $d['tipo'] : 'campanha';
    return ['codigo' => $codigo, 'descricao' => corta($descricao, 0, 120), 'tipo' => $tipo, 'valor' => (int) $valor, 'validoDe' => $validoDe, 'validoAte' => $validoAte,
        'limitePorCliente' => (int) $limite, 'orcamentoMensal' => $orcamento === null ? null : (int) $orcamento,
        'apenasNovosClientes' => !empty($d['apenasNovosClientes']), 'ativo' => ($d['ativo'] ?? null) !== false,
        'clienteId' => $d['clienteId'] ?? null, 'indicadorId' => $d['indicadorId'] ?? null, 'origemAtendimentoId' => $d['origemAtendimentoId'] ?? null];
}

/** Atendimentos que gastaram o cupom (recusados e cancelados devolvem o uso). */
function usosDoCupom(string $codigo, array $atendimentos): array
{
    return filtra($atendimentos, fn ($a) => ($a['cupomCodigo'] ?? null) === $codigo && in_array($a['status'], CUPOM_CONSOME, true));
}

function mesmoMes(mixed $a, mixed $b): bool
{
    return dt($a)->format('Y-m') === dt($b)->format('Y-m');
}

/** Confere se o cliente pode usar o cupom agora; devolve o valor do desconto. */
function validarUsoDoCupom(?array $cupom, array $c): int
{
    if (!$cupom || !$cupom['ativo'] || ms($c['agora']) < ms($cupom['validoDe']) || ms($c['agora']) > ms($cupom['validoAte'])) throw cupomInvalido();
    if (!empty($cupom['clienteId']) && $cupom['clienteId'] !== ($c['clienteId'] ?? null)) throw cupomInvalido();
    if (($cupom['indicadorId'] ?? null) === ($c['clienteId'] ?? null)) throw cupomInvalido('Este é o seu código de indicação: ele vale para quem você indicar.');
    if (!empty($cupom['apenasNovosClientes']) && algum($c['doCliente'], fn ($a) => in_array($a['status'], CUPOM_CONSOME, true))) throw cupomInvalido('Este cupom vale só no primeiro atendimento.');
    if (count(usosDoCupom($cupom['codigo'], $c['doCliente'])) >= $cupom['limitePorCliente']) throw cupomInvalido('Você já usou este cupom o número de vezes permitido.');
    if ($cupom['orcamentoMensal'] !== null) {
        $gasto = array_sum(array_map(fn ($a) => $a['valores']['cupom'],
            filtra(usosDoCupom($cupom['codigo'], $c['todos']), fn ($a) => mesmoMes($a['criadoEm'] ?? $a['inicio'], $c['agora']))));
        if ($gasto + $cupom['valor'] > $cupom['orcamentoMensal']) throw cupomInvalido('Este cupom esgotou neste mês.');
    }
    return $cupom['valor'];
}

/** Relatório de retorno: quanto custou e quantos clientes voltaram a contratar sem cupom. */
function relatorioDoCupom(array $cupom, array $atendimentos, mixed $agora): array
{
    $usos = usosDoCupom($cupom['codigo'], $atendimentos);
    $clientes = unicos(array_map(fn ($a) => $a['clienteId'], $usos));
    $voltaram = filtra($clientes, function ($id) use ($usos, $atendimentos) {
        $primeiro = ordenar(filtra($usos, fn ($a) => $a['clienteId'] === $id), fn ($x, $y) => ms($x['inicio']) - ms($y['inicio']))[0];
        return algum($atendimentos, fn ($a) => $a['clienteId'] === $id && empty($a['cupomCodigo']) && $a['status'] === 'concluido' && ms($a['inicio']) > ms($primeiro['inicio']));
    });
    $soma = fn ($l, $campo) => array_sum(array_map(fn ($a) => $a['valores'][$campo], $l));
    return [
        'usos' => count($usos), 'clientes' => count($clientes), 'gasto' => $soma($usos, 'cupom'),
        'gastoNoMes' => $soma(filtra($usos, fn ($a) => mesmoMes($a['criadoEm'] ?? $a['inicio'], $agora)), 'cupom'),
        'receitaLiquida' => $soma(filtra($usos, fn ($a) => $a['status'] === 'concluido'), 'receitaPlataforma'),
        'voltaram' => count($voltaram), 'taxaRetorno' => $clientes ? count($voltaram) / count($clientes) : null,
    ];
}

/** Crédito para quem indicou, quando o primeiro atendimento do indicado é concluído. */
function creditoDeIndicacao(array $d): array
{
    $a = dt($d['agora']);
    $validoAte = novaData((int) $a->format('Y'), (int) $a->format('n') - 1 + VALIDADE_CREDITO_MESES, (int) $a->format('j'))
        ->setTime((int) $a->format('G'), (int) $a->format('i'), (int) $a->format('s'), (int) $a->format('u'));
    return novoCupom(['codigo' => $d['codigo'], 'descricao' => 'Crédito por indicação', 'tipo' => 'credito', 'valor' => RECOMPENSA_INDICACAO,
        'validoDe' => $a, 'validoAte' => $validoAte, 'limitePorCliente' => 1, 'clienteId' => $d['indicadorId'], 'origemAtendimentoId' => $d['atendimentoId']]);
}
