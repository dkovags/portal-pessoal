import { gerarDadosFicticios } from './dados-ficticios.js';
import { respostasIniciais } from '../../dominio/index.js';
import {
  repositorioDiaristasEmMemoria, repositorioClientesEmMemoria, repositorioAtendimentosEmMemoria,
  repositorioPacotesEmMemoria, repositorioCuponsEmMemoria, repositorioRecorrenciasEmMemoria, repositorioMedidasEmMemoria, repositorioBloqueiosEmMemoria, repositorioAuditoriaEmMemoria, repositorioSolicitacoesEmMemoria, repositorioMensagensEmMemoria, repositorioRespostasDeAjudaEmMemoria, repositorioDuvidasEmMemoria, repositorioCodigosDeIndicacaoEmMemoria, repositorioIndicacoesProfissionaisEmMemoria, repositorioInteressesEmMemoria, repositorioCandidaturasEmMemoria, repositorioOcorrenciasEmMemoria, repositorioPerfisEmMemoria, repositorioAvaliacoesEmMemoria,
  repositorioAceitesEmMemoria, repositorioParametrosEmMemoria, repositorioLocaisEmMemoria,
} from './repositorios.js';
import { pagamentoSimulado, notificadorSimulado, relogio as criarRelogio, geradorDeIds } from './servicos.js';

/** Monta todas as dependências em memória. @param {{agora?:Date}} [op] */
export function criarInfraestruturaEmMemoria(op = {}) {
  const relogio = criarRelogio(op.agora);
  const dados = gerarDadosFicticios(relogio.agora());
  const diaristas = repositorioDiaristasEmMemoria(dados.diaristas);
  return {
    diaristas,
    avaliacoes: repositorioAvaliacoesEmMemoria(diaristas),
    clientes: repositorioClientesEmMemoria(dados.clientes),
    atendimentos: repositorioAtendimentosEmMemoria(dados.atendimentos),
    pacotes: repositorioPacotesEmMemoria(dados.pacotes),
    aceites: repositorioAceitesEmMemoria(dados.aceites),
    locais: repositorioLocaisEmMemoria(dados.locais),
    configuracao: repositorioParametrosEmMemoria(dados.parametros, relogio),
    cupons: repositorioCuponsEmMemoria(dados.cupons),
    interesses: repositorioInteressesEmMemoria(),
    recorrencias: repositorioRecorrenciasEmMemoria(dados.recorrencias),
    medidas: repositorioMedidasEmMemoria(),
    bloqueios: repositorioBloqueiosEmMemoria(),
    auditoria: repositorioAuditoriaEmMemoria(),
    solicitacoes: repositorioSolicitacoesEmMemoria(),
    mensagens: repositorioMensagensEmMemoria(),
    respostasDeAjuda: repositorioRespostasDeAjudaEmMemoria(respostasIniciais(relogio.agora())),
    duvidas: repositorioDuvidasEmMemoria(),
    codigosDeIndicacao: repositorioCodigosDeIndicacaoEmMemoria(),
    indicacoesProfissionais: repositorioIndicacoesProfissionaisEmMemoria(),
    candidaturas: repositorioCandidaturasEmMemoria(dados.candidaturas),
    ocorrencias: repositorioOcorrenciasEmMemoria(dados.ocorrencias),
    perfis: repositorioPerfisEmMemoria(dados.perfis),
    pagamento: pagamentoSimulado(),
    notificador: notificadorSimulado(),
    relogio,
    ids: geradorDeIds('at'),
  };
}
