import { novaMedida, manifestar, decidir, TIPOS_MEDIDA, RegraDeNegocioViolada } from '../dominio/index.js';

/**
 * RF12: medidas do regulamento com direito de manifestação.
 * @param {{medidas:import('./portas.js').RepositorioMedidas, diaristas:any, clientes:any, notificador:any, relogio:any, ids:any}} dep
 */
export function criarCasosDeRegulamento(dep) {
  const nomeDe = async (p) => (p.tipo === 'diarista' ? (await dep.diaristas.obter(p.id))?.nome : (await dep.clientes.obter(p.id))?.nome) ?? '?';
  const comNome = async (m) => ({ ...m, pessoaNome: await nomeDe(m.pessoa), tipoNome: TIPOS_MEDIDA[m.tipo] });

  return {
    async abrirMedida({ pessoa, tipo, motivo, suspensaoDias = null, ocorrenciaId = null, autor }) {
      if (!(await nomeDe(pessoa)) || (await nomeDe(pessoa)) === '?') throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Pessoa não encontrada.');
      const m = novaMedida({ id: dep.ids.novo(), pessoa, tipo, motivo, suspensaoDias, ocorrenciaId, autor: String(autor ?? 'operacao'), agora: dep.relogio.agora() });
      await dep.medidas.salvar(m);
      await dep.notificador.enviar({ para: pessoa.id, canal: 'whatsapp',
        texto: `O DiaCerto abriu um procedimento (${TIPOS_MEDIDA[tipo].toLowerCase()}) sobre a sua conta. Você tem até ${new Date(m.prazoManifestacao).toLocaleDateString('pt-BR')} para contar a sua versão no app.` });
      return comNome(m);
    },

    /** Pessoas a quem a operação pode aplicar medida. */
    async pessoasParaMedida() {
      const [ds, cs] = await Promise.all([dep.diaristas.listar({}), dep.clientes.listar()]);
      return [...ds.map((d) => ({ tipo: 'diarista', id: d.id, nome: d.nome })), ...cs.map((c) => ({ tipo: 'cliente', id: c.id, nome: c.nome }))];
    },

    async listarMedidas({ status = 'todas' } = {}) {
      const lista = (await dep.medidas.listar()).filter((m) => status === 'todas' || m.status === status)
        .sort((a, b) => new Date(b.abertaEm) - new Date(a.abertaEm));
      return Promise.all(lista.map(comNome));
    },

    /** A pessoa vê as medidas sobre ela (o servidor garante que é ela). */
    async minhasMedidas({ pessoa }) {
      return Promise.all((await dep.medidas.daPessoa(pessoa.tipo, pessoa.id)).sort((a, b) => new Date(b.abertaEm) - new Date(a.abertaEm)).map(comNome));
    },

    async manifestarMedida({ medidaId, pessoa, texto }) {
      const m = await dep.medidas.obter(medidaId);
      if (!m || m.pessoa.tipo !== pessoa?.tipo || m.pessoa.id !== pessoa?.id) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Medida não encontrada.');
      const atualizada = manifestar(m, texto, dep.relogio.agora());
      await dep.medidas.salvar(atualizada);
      await dep.notificador.enviar({ para: 'operacao', canal: 'email', texto: `Manifestação recebida na medida ${m.id}.` });
      return comNome(atualizada);
    },

    async decidirMedida({ medidaId, decisao, fundamentacao, autor }) {
      const m = await dep.medidas.obter(medidaId);
      if (!m) throw new RegraDeNegocioViolada('NAO_ENCONTRADA', 'Medida não encontrada.');
      const decidida = decidir(m, { decisao, fundamentacao, autor: String(autor ?? 'operacao'), agora: dep.relogio.agora() });
      await dep.medidas.salvar(decidida);
      const efeito = decidida.status === 'arquivada' ? 'foi arquivado, sem efeito sobre a sua conta'
        : m.tipo === 'advertencia' ? 'terminou com advertência registrada'
          : m.tipo === 'suspensao' ? `terminou com suspensão até ${new Date(decidida.vigenteAte).toLocaleDateString('pt-BR')}` : 'terminou com descredenciamento';
      await dep.notificador.enviar({ para: m.pessoa.id, canal: 'whatsapp', texto: `O procedimento sobre a sua conta ${efeito}. A fundamentação está no app.` });
      return comNome(decidida);
    },
  };
}
