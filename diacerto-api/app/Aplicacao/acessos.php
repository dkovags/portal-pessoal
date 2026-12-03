<?php
// Casos de uso de acesso: cadastro de clientes e de perfis (operação, cliente, diarista).

namespace App\Aplicacao;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\{aceitesPendentes, algum, filtra, mapeia, normalizarCelular, normalizarEmail, novoCliente, novoPerfil, ordenar, validarAceites};

function criarCasosDeAcesso(array $dep): array
{
    $garantirLivre = function (string $email) use ($dep) {
        $atual = $dep['perfis']->porEmail($email);
        if ($atual) throw new RegraDeNegocioViolada('EMAIL_EM_USO', "O e-mail {$email} já tem acesso como {$atual['papel']}.");
    };

    return [
        'listarAcessos' => function () use ($dep) {
            $perfis = $dep['perfis']->listar();
            $clientes = $dep['clientes']->listar();
            $diaristas = $dep['diaristas']->listar();
            $nomeCliente = array_column($clientes, 'nome', 'id');
            $nomeDiarista = array_column($diaristas, 'nome', 'id');
            $comAcesso = array_flip(filtra(array_column($perfis, 'diaristaId'), fn ($x) => (bool) $x));
            $clientesComAcesso = array_flip(filtra(array_column($perfis, 'clienteId'), fn ($x) => (bool) $x));
            return [
                'perfis' => ordenar(mapeia($perfis, fn ($p) => [...$p, 'nome' => !empty($p['clienteId']) ? ($nomeCliente[$p['clienteId']] ?? null)
                    : (!empty($p['diaristaId']) ? ($nomeDiarista[$p['diaristaId']] ?? null) : null)]),
                    fn ($a, $b) => strcmp($a['papel'], $b['papel']) ?: strcmp($a['email'], $b['email'])),
                'diaristasSemAcesso' => mapeia(filtra($diaristas, fn ($d) => !isset($comAcesso[$d['id']])), fn ($d) => ['id' => $d['id'], 'nome' => $d['nome']]),
                'clientesSemAcesso' => filtra($clientes, fn ($c) => !isset($clientesComAcesso[$c['id']])),
            ];
        },

        /** Cadastra o cliente e, se houver e-mail, já libera o acesso dele. */
        'cadastrarCliente' => function (array $p = []) use ($dep, $garantirLivre) {
            $emailOk = !empty($p['email']) ? normalizarEmail($p['email']) : null;
            if ($emailOk) $garantirLivre($emailOk);
            $cliente = novoCliente(['id' => $dep['ids']->novo(), 'nome' => $p['nome'] ?? null, 'endereco' => $p['endereco'] ?? null, 'regiao' => $p['regiao'] ?? null, 'celular' => $p['celular'] ?? null]);
            $dep['clientes']->criar($cliente);
            if ($emailOk) $dep['perfis']->salvar(novoPerfil(['email' => $emailOk, 'papel' => 'cliente', 'clienteId' => $cliente['id']]));
            return $cliente;
        },

        /** Autocadastro (RF14): quem entrou com Google e ainda não tem acesso vira cliente. */
        'autocadastrarCliente' => function (array $p = []) use ($dep) {
            $emailOk = normalizarEmail($p['email'] ?? null);
            $atual = $dep['perfis']->porEmail($emailOk);
            if ($atual) throw new RegraDeNegocioViolada('JA_CADASTRADO', "Este e-mail já tem acesso como {$atual['papel']}.");
            $documentos = validarAceites('cliente', $p['aceites'] ?? null);
            $cliente = novoCliente(['id' => $dep['ids']->novo(), 'nome' => $p['nome'] ?? null, 'endereco' => $p['endereco'] ?? null, 'regiao' => $p['regiao'] ?? null,
                'celular' => normalizarCelular($p['celular'] ?? null)]);
            $dep['clientes']->criar($cliente);
            $perfil = novoPerfil(['email' => $emailOk, 'papel' => 'cliente', 'clienteId' => $cliente['id']]);
            $dep['perfis']->salvar($perfil);
            $agora = $dep['relogio']->agora();
            foreach ($documentos as $d) $dep['aceites']->registrar(['email' => $emailOk, ...$d, 'aceitoEm' => $agora]);
            $dep['notificador']->enviar(['para' => 'operacao', 'canal' => 'email', 'texto' => "Novo cliente cadastrado: {$cliente['nome']} ({$cliente['regiao']})."]);
            return ['perfil' => $perfil, 'cliente' => $cliente];
        },

        'aceitesPendentes' => function (array $p) use ($dep) {
            if (empty($dep['aceites'])) return [];
            return aceitesPendentes($p['papel'] ?? null, $dep['aceites']->listar(normalizarEmail($p['email'] ?? null)));
        },

        'registrarAceites' => function (array $p) use ($dep) {
            $e = normalizarEmail($p['email'] ?? null);
            $papel = $p['papel'] ?? null;
            $documentos = validarAceites($papel, $p['aceites'] ?? null);
            $ja = $dep['aceites']->listar($e);
            $agora = $dep['relogio']->agora();
            foreach ($documentos as $d) {
                if (!algum($ja, fn ($a) => $a['documento'] === $d['documento'] && $a['versao'] === $d['versao'])) $dep['aceites']->registrar(['email' => $e, ...$d, 'aceitoEm' => $agora]);
            }
            return aceitesPendentes($papel, $dep['aceites']->listar($e));
        },

        'concederAcesso' => function (array $p) use ($dep, $garantirLivre) {
            $perfil = novoPerfil(['email' => $p['email'] ?? null, 'papel' => $p['papel'] ?? null, 'clienteId' => $p['clienteId'] ?? null, 'diaristaId' => $p['diaristaId'] ?? null]);
            $garantirLivre($perfil['email']);
            if ($perfil['clienteId'] && !$dep['clientes']->obter($perfil['clienteId'])) throw new RegraDeNegocioViolada('CLIENTE', 'Cliente não encontrado.');
            if ($perfil['diaristaId'] && !$dep['diaristas']->obter($perfil['diaristaId'])) throw new RegraDeNegocioViolada('DIARISTA', 'Profissional não encontrada.');
            $dep['perfis']->salvar($perfil);
            return $perfil;
        },

        'removerAcesso' => function ($p, $solicitante = null) use ($dep) {
            $e = normalizarEmail($p['email'] ?? null);
            $atual = $dep['perfis']->porEmail($e);
            if (!$atual) throw new RegraDeNegocioViolada('NAO_ENCONTRADO', 'Acesso não encontrado.');
            if ($solicitante && $e === $solicitante) throw new RegraDeNegocioViolada('PROPRIO', 'Você não pode remover o próprio acesso.');
            if ($atual['papel'] === 'operacao' && count(filtra($dep['perfis']->listar(), fn ($x) => $x['papel'] === 'operacao')) <= 1) {
                throw new RegraDeNegocioViolada('ULTIMA_OPERACAO', 'É preciso manter ao menos uma pessoa na operação.');
            }
            $dep['perfis']->remover($e);
            return ['email' => $e];
        },
    ];
}
