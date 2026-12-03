<?php

namespace App\Apresentacao\Http;

use App\Dominio\RegraDeNegocioViolada;

use function App\Dominio\aceitesPendentes;

/**
 * Quem pode chamar cada caso de uso, e com quais dados. O servidor nunca confia no cliente ou na
 * diarista informados pelo navegador: troca pelos do perfil de quem está logado.
 */
class Permissoes
{
    private const PUBLICO = ['solicitarContato', 'parametrosVigentes', 'cuponsVigentes', 'perguntasFrequentes'];

    // ações que criam obrigação exigem os termos vigentes aceitos (a tela pede antes; o servidor confere)
    private const EXIGEM_ACEITE = ['solicitarReserva', 'comprarPacote', 'remarcarAtendimento', 'responderPedido', 'pedirSubstituta', 'criarRecorrencia', 'responderSerie'];

    private const OPERACAO_COM_AUTOR = ['abrirMedida', 'decidirMedida', 'responderSolicitacaoTitular'];
    private const OPERACAO_COM_POR = ['acolherOcorrencia', 'acompanharOcorrencia', 'salvarRespostaDeAjuda', 'aprovarRespostaDeAjuda', 'aposentarRespostaDeAjuda', 'registrarDuvida'];

    /**
     * @param array|null $perfil ['email', 'papel', 'clienteId', 'diaristaId']
     * @return array argumentos que serão usados
     */
    public static function autorizar(string $nome, mixed $args, ?array $perfil, array $dep, ?string $email = null): array
    {
        if (!is_array($args) || !array_is_list($args)) throw new RegraDeNegocioViolada('ARGUMENTOS', 'Argumentos inválidos.');
        if (in_array($nome, self::PUBLICO, true)) return $args;
        $p0 = is_array($args[0] ?? null) ? $args[0] : [];

        if (!$perfil) {
            // quem entrou com Google mas ainda não tem acesso só pode se cadastrar como cliente, com o próprio e-mail
            if ($email && $nome === 'autocadastrarCliente') return [[...$p0, 'email' => $email]];
            throw new SemPermissao($email ? 'Sua conta ainda não tem acesso. Faça o seu cadastro primeiro.' : 'Entre com a sua conta para continuar.');
        }

        $aceitarComoEuMesmo = fn () => [['aceites' => $p0['aceites'] ?? null, 'email' => $perfil['email'], 'papel' => $perfil['papel']]];

        if ($perfil['papel'] === 'operacao') {
            // operação: acesso completo, mas o que fica registrado em nome de alguém é sempre de quem está logado
            if ($nome === 'removerAcesso') return [$args[0] ?? null, $perfil['email']];
            if ($nome === 'alterarParametros') return [[...$p0, 'alteradoPor' => $perfil['email']]];
            if (in_array($nome, self::OPERACAO_COM_AUTOR, true)) return [[...$p0, 'autor' => $perfil['email']]];
            if (in_array($nome, self::OPERACAO_COM_POR, true)) return [[...$p0, 'por' => $perfil['email']]];
            if ($nome === 'registrarAceites') return $aceitarComoEuMesmo();
            if ($nome === 'autocadastrarCliente') return [[...$p0, 'email' => $perfil['email']]];
            return $args;
        }

        $regra = self::regras($perfil['papel'])[$nome] ?? null;
        if (!$regra) throw new SemPermissao();
        if (in_array($nome, self::EXIGEM_ACEITE, true) && !empty($dep['aceites'])) {
            $faltam = aceitesPendentes($perfil['papel'], $dep['aceites']->listar($perfil['email']));
            if ($faltam) throw new SemPermissao('Antes de continuar, leia e aceite: ' . implode(' e ', array_column($faltam, 'titulo')) . '.');
        }
        return $regra($args, $p0, $perfil, $dep, $aceitarComoEuMesmo);
    }

    private static function doAtendimento(array $dep, mixed $atendimentoId, string $campo, ?string $id): void
    {
        $a = $dep['atendimentos']->obter(is_string($atendimentoId) ? $atendimentoId : null);
        if (!$a || $a[$campo] !== $id) throw new SemPermissao();
    }

    /** Regras por papel: recebem os argumentos e devolvem os argumentos que serão usados. */
    private static function regras(string $papel): array
    {
        if ($papel === 'cliente') {
            $c = fn ($pf) => $pf['clienteId'];
            $comCliente = fn ($a, $p, $pf) => [[...$p, 'clienteId' => $c($pf)]];
            $soCliente = fn ($a, $p, $pf) => [['clienteId' => $c($pf)]];
            $pessoa = fn ($pf) => ['tipo' => 'cliente', 'id' => $c($pf)];
            $soPessoa = fn ($a, $p, $pf) => [['pessoa' => $pessoa($pf)]];
            return [
                'buscarProfissionais' => $comCliente,
                'obterPerfil' => fn ($a, $p, $pf) => [$a[0] ?? null, $a[1] ?? null, ['clienteId' => $c($pf)]], // preço com o transporte da região dele
                'simularReserva' => $comCliente, 'solicitarReserva' => $comCliente, 'cancelarPeloCliente' => $comCliente, 'simularCancelamento' => $comCliente,
                'remarcarAtendimento' => $comCliente,
                'meusAtendimentos' => $soCliente, 'pendentesDeAvaliacao' => $soCliente,
                'avaliarProfissional' => $comCliente,
                'minhasDiaristas' => fn ($a, $p, $pf) => [$c($pf)],
                'comprarPacote' => $comCliente, 'meusDados' => $soCliente, 'atualizarInstrucoesDeAcesso' => $comCliente, 'conclusoesParaConfirmar' => $soCliente,
                'registrarFaltaDaDiarista' => $comCliente, 'meusCupons' => $soCliente, 'criarRecorrencia' => $comCliente,
                'minhasMedidas' => $soPessoa, 'meusDadosCompletos' => $soPessoa,
                'atualizarMeusDados' => $comCliente,
                'solicitarDireito' => fn ($a, $p, $pf) => [['tipo' => $p['tipo'] ?? null, 'detalhes' => $p['detalhes'] ?? null, 'pessoa' => $pessoa($pf)]],
                'minhasSolicitacoes' => $soPessoa,
                'mensagensDoAtendimento' => fn ($a, $p, $pf) => [['atendimentoId' => $p['atendimentoId'] ?? null, 'pessoa' => $pessoa($pf)]],
                'enviarMensagem' => fn ($a, $p, $pf) => [['atendimentoId' => $p['atendimentoId'] ?? null, 'texto' => $p['texto'] ?? null, 'pessoa' => $pessoa($pf)]],
                'mensagensNaoLidas' => $soPessoa,
                'reciboDoAtendimento' => fn ($a, $p, $pf) => [['atendimentoId' => $p['atendimentoId'] ?? null, 'clienteId' => $c($pf)]],
                'meusRecibos' => $soCliente, 'minhaRestricao' => $soPessoa,
                'manifestarMedida' => fn ($a, $p, $pf) => [['medidaId' => $p['medidaId'] ?? null, 'texto' => $p['texto'] ?? null, 'pessoa' => $pessoa($pf)]],
                'minhasRecorrencias' => $soCliente, 'encerrarRecorrencia' => $comCliente, 'minhaIndicacao' => $soCliente,
                'avisarQuandoAbrir' => fn ($a, $p, $pf) => [['diaristaId' => $p['diaristaId'] ?? null, 'clienteId' => $c($pf)]],
                'cancelarAvisoDeAgenda' => fn ($a, $p, $pf) => [['diaristaId' => $p['diaristaId'] ?? null, 'clienteId' => $c($pf)]],
                'substituicoesPendentes' => $soCliente, 'pedirSubstituta' => $comCliente, 'recusarSubstituicao' => $comCliente,
                'confirmarConclusao' => $comCliente, 'contestarConclusao' => $comCliente, 'meusPacotes' => $soCliente, 'encerrarPacote' => $comCliente,
                'registrarAceites' => fn ($a, $p, $pf, $dep, $eu) => $eu(),
                'registrarOcorrencia' => function ($a, $p, $pf, $dep) use ($c) {
                    self::doAtendimento($dep, $p['atendimentoId'] ?? null, 'clienteId', $c($pf));
                    return [[...$p, 'abertoPor' => 'cliente']];
                },
            ];
        }
        if ($papel === 'diarista') {
            $d = fn ($pf) => $pf['diaristaId'];
            $comDiarista = fn ($a, $p, $pf) => [[...$p, 'diaristaId' => $d($pf)]];
            $soDiarista = fn ($a, $p, $pf) => [['diaristaId' => $d($pf)]];
            $pessoa = fn ($pf) => ['tipo' => 'diarista', 'id' => $d($pf)];
            $soPessoa = fn ($a, $p, $pf) => [['pessoa' => $pessoa($pf)]];
            $doAtendimentoDela = function ($a, $p, $pf, $dep) use ($d) {
                self::doAtendimento($dep, $p['atendimentoId'] ?? null, 'diaristaId', $d($pf));
                return [$p];
            };
            return [
                'painelDiarista' => fn ($a, $p, $pf) => [$d($pf)],
                'meusAtendimentos' => $soDiarista, 'pendentesDeAvaliacao' => $soDiarista,
                'avaliarCliente' => $comDiarista, 'responderPedido' => $comDiarista,
                'confirmarChegada' => $doAtendimentoDela, 'concluirAtendimento' => $doAtendimentoDela,
                'atualizarPrecos' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? []],
                'atualizarPreferencias' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? []],
                'cancelarPelaDiarista' => $comDiarista,
                'definirAgendaSemanal' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? null],
                'minhasMedidas' => $soPessoa, 'meusDadosCompletos' => $soPessoa,
                'solicitarDireito' => fn ($a, $p, $pf) => [['tipo' => $p['tipo'] ?? null, 'detalhes' => $p['detalhes'] ?? null, 'pessoa' => $pessoa($pf)]],
                'minhasSolicitacoes' => $soPessoa,
                'mensagensDoAtendimento' => fn ($a, $p, $pf) => [['atendimentoId' => $p['atendimentoId'] ?? null, 'pessoa' => $pessoa($pf)]],
                'enviarMensagem' => fn ($a, $p, $pf) => [['atendimentoId' => $p['atendimentoId'] ?? null, 'texto' => $p['texto'] ?? null, 'pessoa' => $pessoa($pf)]],
                'mensagensNaoLidas' => $soPessoa,
                'extratoDeRepasses' => fn ($a, $p, $pf) => [['mes' => $p['mes'] ?? null, 'diaristaId' => $d($pf)]],
                'minhasIndicacoes' => $soDiarista, 'meuCodigoDeIndicacaoProfissional' => $soDiarista,
                'informeAnualDaDiarista' => fn ($a, $p, $pf) => [['ano' => $p['ano'] ?? null, 'diaristaId' => $d($pf)]],
                'minhaRestricao' => $soPessoa,
                'manifestarMedida' => fn ($a, $p, $pf) => [['medidaId' => $p['medidaId'] ?? null, 'texto' => $p['texto'] ?? null, 'pessoa' => $pessoa($pf)]],
                'bloquearCliente' => fn ($a, $p, $pf) => [['clienteId' => $p['clienteId'] ?? null, 'diaristaId' => $d($pf)]],
                'desbloquearCliente' => fn ($a, $p, $pf) => [['clienteId' => $p['clienteId'] ?? null, 'diaristaId' => $d($pf)]],
                'meusBloqueios' => fn ($a, $p, $pf) => [$d($pf)],
                'marcarFolga' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? null, $a[2] ?? true],
                'pausarPerfil' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? null],
                'responderSerie' => $comDiarista,
                'registrarAusenciaDoCliente' => $comDiarista,
                'definirDisponibilidade' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? null, $a[2] ?? null],
                'definirRegioesPreferenciais' => fn ($a, $p, $pf) => [$d($pf), $a[1] ?? []],
                'obterPerfil' => fn ($a) => [$a[0] ?? null, $a[1] ?? null, ['regiao' => (is_array($a[2] ?? null) ? $a[2] : [])['regiao'] ?? null]],
                'registrarAceites' => fn ($a, $p, $pf, $dep, $eu) => $eu(),
                'registrarOcorrencia' => function ($a, $p, $pf, $dep) use ($d) {
                    self::doAtendimento($dep, $p['atendimentoId'] ?? null, 'diaristaId', $d($pf));
                    return [[...$p, 'abertoPor' => 'diarista']];
                },
            ];
        }
        return [];
    }
}
