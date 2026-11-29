// Protótipo fechado: com a lista de e-mails ligada, só essas contas usam a API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCasosDeUso } from '../src/aplicacao/casos-de-uso.js';
import { criarInfraestruturaEmMemoria } from '../src/infraestrutura/memoria/index.js';
import { criarServidor } from '../src/apresentacao/api/servidor.js';
import { TokenInvalido } from '../src/apresentacao/api/jwt.js';

async function montar(emailsPermitidos) {
  const dep = criarInfraestruturaEmMemoria();
  const casos = criarCasosDeUso(dep);
  await casos.concederAcesso({ email: 'dono@x.com', papel: 'operacao' });
  await casos.concederAcesso({ email: 'ana@x.com', papel: 'cliente', clienteId: 'c1' });
  const api = criarServidor({ casos, dep, origens: ['https://pessoal.kovags.com'], registrar: () => {}, emailsPermitidos,
    verificarToken: async (t) => { if (!t.includes('@')) throw new TokenInvalido('x'); return { sub: t, email: t }; } });
  return async (caminho, { token, args = [], metodo = 'POST' } = {}) => {
    const r = await api.fetch(new Request(`https://api.teste${caminho}`, { method: metodo,
      headers: { origin: 'https://pessoal.kovags.com', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(metodo === 'POST' ? { body: JSON.stringify({ args }) } : {}) }));
    return { status: r.status, ...(await r.json()) };
  };
}

test('fechado: anônimo e contas fora da lista são barrados, inclusive nas operações públicas', async () => {
  const pedir = await montar(['Dono@x.com']);
  assert.equal((await pedir('/casos/parametrosVigentes')).status, 401);
  assert.equal((await pedir('/eu', { metodo: 'GET' })).status, 401);
  const ana = await pedir('/casos/buscarProfissionais', { token: 'ana@x.com', args: [{}] });
  assert.deepEqual([ana.status, ana.erro.codigo], [403, 'RESTRITO']);
  assert.equal((await pedir('/eu', { metodo: 'GET', token: 'estranho@gmail.com' })).status, 403);
  assert.equal((await pedir('/casos/autocadastrarCliente', { token: 'estranho@gmail.com', args: [{}] })).status, 403);
  assert.equal((await pedir('/eu', { metodo: 'GET', token: 'dono@x.com' })).resultado.papel, 'operacao');
  assert.equal((await pedir('/casos/parametrosVigentes', { token: 'dono@x.com' })).status, 200);
  assert.equal((await pedir('/saude', { metodo: 'GET' })).status, 200);
});

test('aberto: sem lista, tudo como antes', async () => {
  const pedir = await montar(null);
  assert.equal((await pedir('/casos/parametrosVigentes')).status, 200);
  assert.equal((await pedir('/casos/buscarProfissionais', { token: 'ana@x.com', args: [{}] })).status, 200);
});
