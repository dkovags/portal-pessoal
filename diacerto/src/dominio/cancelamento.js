import { RegraDeNegocioViolada } from './erros.js';
import { STATUS, mudarStatus } from './atendimento.js';
import { fimDoDia } from './local.js';
import { percentualDe } from './dinheiro.js';
import { PARAMETROS_PADRAO } from './parametros.js';

// RF04: além do cliente, a profissional pode cancelar; o cliente registra a falta dela e ela
// registra a ausência do cliente. RF05: depois de cancelamento ou falta da profissional, o
// cliente pode pedir outra profissional para o mesmo dia.

export const CANCELADO_POR = Object.freeze({
  cliente: 'Cancelado pelo cliente',
  diarista: 'Cancelado pela profissional',
  falta_diarista: 'A profissional não compareceu',
  ausencia_cliente: 'O cliente não estava no local',
});

/** Minutos depois do horário marcado a partir dos quais cada lado pode registrar o não comparecimento. */
export const TOLERANCIA = Object.freeze({ faltaDiaristaMinutos: 60, ausenciaClienteMinutos: 30 });

const minutosDesdeOInicio = (a, agora) => (agora.getTime() - new Date(a.inicio).getTime()) / 6e4;

function cancelar(a, por, agora, extra = {}) {
  return { ...mudarStatus(a, STATUS.CANCELADO), cancelamento: { por, em: agora, motivo: '', tardio: false, ...extra } };
}

/** Cancelamento pelo cliente (a política de valores fica em regras.js). */
export function canceladoPeloCliente(a, agora, tardio) {
  return cancelar(a, 'cliente', agora, { tardio });
}

/** A profissional desiste de um atendimento já aceito. O cliente recebe tudo de volta. */
export function cancelarPelaDiarista(a, agora, motivo, parametros = PARAMETROS_PADRAO) {
  if (a.status !== STATUS.ACEITO) throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'Só dá para cancelar um atendimento aceito que ainda não começou.');
  if (agora.getTime() >= new Date(a.inicio).getTime()) {
    throw new RegraDeNegocioViolada('NAO_CANCELAVEL', 'O horário já começou. Se não puder ir, fale com o suporte.');
  }
  const m = String(motivo ?? '').trim();
  if (m.length < 10) throw new RegraDeNegocioViolada('MOTIVO', 'Conte o motivo do cancelamento (ao menos 10 caracteres). O cliente não vê o texto.');
  const horas = (new Date(a.inicio).getTime() - agora.getTime()) / 36e5;
  return cancelar(a, 'diarista', agora, { motivo: m.slice(0, 500), tardio: horas < parametros.cancelamento.horasGratuitas });
}

/** O cliente registra que a profissional não veio. Reembolso integral. */
export function registrarFalta(a, agora) {
  if (a.status !== STATUS.ACEITO) throw new RegraDeNegocioViolada('NAO_PERMITIDO', 'A chegada já foi confirmada ou o atendimento não está marcado.');
  if (minutosDesdeOInicio(a, agora) < TOLERANCIA.faltaDiaristaMinutos) {
    throw new RegraDeNegocioViolada('CEDO', `Espere até ${TOLERANCIA.faltaDiaristaMinutos} minutos depois do horário marcado. Antes disso, peça ajuda se precisar.`);
  }
  if (agora.getTime() >= fimDoDia(new Date(a.inicio)).getTime() + 864e5) {
    throw new RegraDeNegocioViolada('PRAZO', 'O prazo para registrar a falta terminou. Peça ajuda à operação.');
  }
  return cancelar(a, 'falta_diarista', agora);
}

/**
 * A profissional registra que o cliente não estava (ninguém abriu a porta). Ela recebe a parte
 * da política de cancelamento gravada na reserva; o restante volta para o cliente.
 */
export function registrarAusencia(a, agora, parametros = PARAMETROS_PADRAO) {
  if (a.status !== STATUS.ACEITO) throw new RegraDeNegocioViolada('NAO_PERMITIDO', 'Este atendimento não está marcado.');
  if (minutosDesdeOInicio(a, agora) < TOLERANCIA.ausenciaClienteMinutos) {
    throw new RegraDeNegocioViolada('CEDO', `Espere ao menos ${TOLERANCIA.ausenciaClienteMinutos} minutos depois do horário marcado e tente falar com o cliente.`);
  }
  if (agora.getTime() >= fimDoDia(new Date(a.inicio)).getTime()) {
    throw new RegraDeNegocioViolada('PRAZO', 'A ausência é registrada no dia do atendimento. Peça ajuda à operação.');
  }
  const politica = a.politicaCancelamento ?? parametros.cancelamento;
  const devido = percentualDe(a.valores.recebeDiarista, politica.percentualDevidoDiarista);
  return { ...cancelar(a, 'ausencia_cliente', agora, { tardio: true }), taxaCancelamento: devido };
}

/** Cabe oferecer substituta? Cancelado pela profissional ou falta, ainda no dia, sem decisão do cliente. */
export function substituicaoAberta(a, agora) {
  return a.status === STATUS.CANCELADO && ['diarista', 'falta_diarista'].includes(a.cancelamento?.por)
    && !a.substitutoId && !a.substituicaoRecusada && agora.getTime() < fimDoDia(new Date(a.inicio)).getTime();
}

/** Escopo do pedido original ajustado ao que a substituta faz. */
export function escopoParaSubstituta(a, substituta) {
  const tarefas = (a.tarefas ?? []).filter((t) => substituta.tarefas.includes(t));
  return {
    tarefas: tarefas.length ? tarefas : substituta.tarefas.slice(),
    materiais: a.materiais === 'profissional' && substituta.levaMateriais ? 'profissional' : 'cliente',
    faltam: (a.tarefas ?? []).filter((t) => !substituta.tarefas.includes(t)),
  };
}
