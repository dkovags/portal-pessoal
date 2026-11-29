import { ACOES_AUDITADAS, registroDeAuditoria } from '../dominio/index.js';

/**
 * RF15: devolve os casos de uso com as ações da operação registradas na trilha de auditoria,
 * em nome de quem está logado. Só registra o que deu certo.
 */
export function comAuditoria(casos, dep, autor) {
  if (!dep.auditoria) return casos;
  const auditados = {};
  for (const nome of Object.keys(ACOES_AUDITADAS)) {
    if (typeof casos[nome] !== 'function') continue;
    auditados[nome] = async (...args) => {
      const resultado = await casos[nome](...args);
      await dep.auditoria.registrar(registroDeAuditoria({ acao: nome, autor, args, resultado, agora: dep.relogio.agora() }));
      return resultado;
    };
  }
  return { ...casos, ...auditados };
}

export function criarCasosDeAuditoria(dep) {
  return {
    async listarAuditoria({ limite = 100, acao = null } = {}) {
      return (await dep.auditoria.listar(Math.min(Number(limite) || 100, 500)))
        .filter((r) => !acao || r.acao === acao)
        .map((r) => ({ ...r, acaoNome: ACOES_AUDITADAS[r.acao] ?? r.acao }));
    },
  };
}
