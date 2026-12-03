<?php
// RF03: repasse à profissional. A captura leva uma chave de idempotência: o provedor real não
// paga duas vezes o mesmo repasse se duas chamadas chegarem juntas.

namespace App\Aplicacao;

use function App\Dominio\{algum, creditoDeIndicacao, liberarPorPrazo, repasseVencido};

/** Captura o valor e paga a profissional pelo split do provedor. */
function pagarRepasse(array $dep, array $a): void
{
    $dep['pagamento']->capturarComSplit([
        'autorizacao' => $a['autorizacao'] ?? null, 'repasseDiarista' => $a['valores']['recebeDiarista'], 'motivo' => "repasse:{$a['id']}", 'idempotencia' => "repasse:{$a['id']}",
    ]);
    recompensarIndicacao($dep, $a);
}

/** RF10: atendimento feito com código de indicação e concluído sem contestação dá crédito a quem indicou (uma vez). */
function recompensarIndicacao(array $dep, array $a): void
{
    if (empty($a['cupomCodigo']) || empty($dep['cupons'])) return;
    $cupom = $dep['cupons']->obter($a['cupomCodigo']);
    if (($cupom['tipo'] ?? null) !== 'indicacao' || empty($cupom['indicadorId'])) return;
    if (algum($dep['cupons']->listar(), fn ($c) => ($c['origemAtendimentoId'] ?? null) === $a['id'])) return;
    do {
        $codigo = 'CRED' . $dep['ids']->codigo() . $dep['ids']->codigo();
    } while ($dep['cupons']->obter($codigo));
    $dep['cupons']->salvar(creditoDeIndicacao(['codigo' => $codigo, 'indicadorId' => $cupom['indicadorId'], 'atendimentoId' => $a['id'], 'agora' => $dep['relogio']->agora()]));
    $dep['notificador']->enviar(['para' => $cupom['indicadorId'], 'canal' => 'whatsapp', 'texto' => "Quem você indicou fez o primeiro atendimento. Você ganhou o cupom {$codigo}."]);
}

/** Libera os repasses cujo prazo de contestação terminou e devolve a lista atualizada. */
function comRepassesEmDia(array $dep, array $lista): array
{
    $agora = $dep['relogio']->agora();
    $saida = [];
    foreach ($lista as $a) {
        if (!repasseVencido($a, $agora)) { $saida[] = $a; continue; }
        $liberado = liberarPorPrazo($a, $agora);
        pagarRepasse($dep, $a);
        $dep['atendimentos']->salvar($liberado);
        $saida[] = $liberado;
    }
    return $saida;
}
