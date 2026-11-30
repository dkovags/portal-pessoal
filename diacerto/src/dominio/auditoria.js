// RF15: trilha de auditoria das ações da operação (quem, o quê, sobre quem e quando).
// Só registra; não muda dado nenhum. Textos longos são cortados para não guardar mais que o necessário.

export const ACOES_AUDITADAS = Object.freeze({
  concederAcesso: 'Concedeu acesso', removerAcesso: 'Removeu acesso', cadastrarCliente: 'Cadastrou cliente',
  aprovarCandidatura: 'Aprovou cadastro', reprovarCandidatura: 'Reprovou cadastro', registrarAceiteDaConduta: 'Registrou aceite da conduta',
  resolverOcorrencia: 'Resolveu ocorrência', registrarOcorrencia: 'Registrou ocorrência', alterarParametros: 'Mudou parâmetros',
  salvarCupom: 'Salvou cupom', liberarRepassesVencidos: 'Liberou repasses', abrirMedida: 'Abriu medida', decidirMedida: 'Decidiu medida',
  responderSolicitacaoTitular: 'Respondeu pedido LGPD',
  salvarRespostaDeAjuda: 'Salvou resposta da base', aprovarRespostaDeAjuda: 'Aprovou resposta da base', aposentarRespostaDeAjuda: 'Aposentou resposta da base',
  registrarDuvida: 'Registrou dúvida', registrarCpfDaProfissional: 'Registrou CPF de profissional',
});

// CPF nunca vai inteiro para a trilha: ficam só os dois últimos dígitos
const semCpf = (k, x) => (k === 'cpf' && x ? `***${String(x).replace(/\D/g, '').slice(-2)}` : x);
const resumir = (v, n = 1500) => {
  const s = JSON.stringify(v ?? null, semCpf);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

/** Alvo legível: o id principal que a ação mexeu. */
function alvoDe(acao, args, resultado) {
  const p = args?.[0];
  if (typeof p === 'string') return p;
  return p?.email ?? p?.solicitacaoId ?? p?.ocorrenciaId ?? p?.medidaId ?? p?.codigo ?? p?.pessoa?.id ?? resultado?.id ?? resultado?.codigo ?? null;
}

export function registroDeAuditoria({ acao, autor, args, resultado, agora }) {
  return { em: agora, autor, acao, alvo: alvoDe(acao, args, resultado), detalhes: resumir({ args, resultado: resultado?.id ?? resultado?.status ?? null }) };
}
