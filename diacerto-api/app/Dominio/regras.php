<?php

namespace App\Dominio;

use DateTimeImmutable;

/** Segunda-feira (00h, horário local) da semana da data informada. */
function inicioDaSemana(mixed $data): DateTimeImmutable
{
    $d = dt($data);
    $base = novaData((int) $d->format('Y'), (int) $d->format('n') - 1, (int) $d->format('j'));
    $deslocamento = (diaDaSemana($base) + 6) % 7; // segunda = 0
    return novaData((int) $base->format('Y'), (int) $base->format('n') - 1, (int) $base->format('j') - $deslocamento);
}

/** A mesma diarista atende o mesmo cliente no máximo N vezes por semana. */
function verificarLimiteSemanal(mixed $data, array $datasJaAgendadas, ?array $parametros = null): bool
{
    $parametros ??= parametrosPadrao();
    $semana = ms(inicioDaSemana($data));
    $naSemana = count(array_filter($datasJaAgendadas, fn ($d) => ms(inicioDaSemana($d)) === $semana));
    if ($naSemana >= $parametros['limiteSemanalMesmoCliente']) {
        throw new RegraDeNegocioViolada('LIMITE_SEMANAL',
            "A mesma profissional pode atender você até {$parametros['limiteSemanalMesmoCliente']} vezes por semana.");
    }
    return true;
}

/** Horário dentro da janela de funcionamento da plataforma. */
function verificarJanela(mixed $inicio, mixed $fim, ?array $parametros = null): bool
{
    $parametros ??= parametrosPadrao();
    $j = $parametros['janela'];
    if (!is_numeric($inicio) || !is_numeric($fim) || $inicio < $j['inicio'] || $fim > $j['fim'] || $fim <= $inicio) {
        throw new RegraDeNegocioViolada('FORA_DA_JANELA', "Atendimentos acontecem entre {$j['inicio']}h e {$j['fim']}h.");
    }
    return true;
}

/** Política de cancelamento pelo cliente (a gravada na reserva; sem ela, a vigente). */
function calcularCancelamentoPeloCliente(array $atendimento, mixed $agora, ?array $parametros = null): array
{
    $parametros ??= parametrosPadrao();
    $politica = $atendimento['politicaCancelamento'] ?? $parametros['cancelamento'];
    $horas = (ms($atendimento['inicio']) - ms($agora)) / 36e5;
    if ($horas >= $politica['horasGratuitas']) {
        return ['gratuito' => true, 'reembolsoCliente' => $atendimento['totalCliente'], 'devidoDiarista' => 0];
    }
    $devido = percentualDe($atendimento['recebeDiarista'], $politica['percentualDevidoDiarista']);
    return ['gratuito' => false, 'reembolsoCliente' => $atendimento['totalCliente'] - $devido, 'devidoDiarista' => $devido];
}
