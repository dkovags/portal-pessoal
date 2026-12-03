<?php
// Serviços da infraestrutura: pagamento e avisos ainda simulados (registrados na tabela de
// eventos), relógio, gerador de ids e a montagem de todas as dependências dos casos de uso.

namespace App\Infraestrutura;

use App\Aplicacao\Portas;
use App\Infraestrutura\Postgres as Pg;
use DateTimeImmutable;

class PagamentoRegistrado implements Portas\ServicoPagamento
{
    public function __construct(private Pg\Executor $db)
    {
    }

    private function registrar(string $tipo, array $dados): void
    {
        $this->db->executar('insert into diacerto.eventos (tipo, dados) values ($1, $2::jsonb)', [$tipo, (object) $dados]);
    }

    public function autorizar(array $p): array
    {
        $autorizacao = 'sim-' . uuid();
        $this->registrar('pagamento.autorizacao', [...$p, 'autorizacao' => $autorizacao]);
        return ['autorizacao' => $autorizacao];
    }

    public function capturarComSplit(array $p): void
    {
        $this->registrar('pagamento.captura', $p);
    }

    public function estornar(array $p): void
    {
        $this->registrar('pagamento.estorno', $p);
    }

    public function transferirBonus(array $p): void
    {
        $this->registrar('pagamento.bonus', $p);
    }
}

class NotificadorRegistrado implements Portas\Notificador
{
    public function __construct(private Pg\Executor $db)
    {
    }

    public function enviar(array $m): void
    {
        $this->db->executar('insert into diacerto.eventos (tipo, dados) values ($1, $2::jsonb)', ['notificacao', (object) $m]);
    }
}

class RelogioDoSistema implements Portas\Relogio
{
    public function agora(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new \DateTimeZone(date_default_timezone_get()));
    }
}

class IdsAleatorios implements Portas\GeradorDeIds
{
    public function novo(): string
    {
        return uuid();
    }

    public function codigo(): string
    {
        return (string) random_int(1000, 9999);
    }
}

/** UUID v4 (crypto.randomUUID do original). */
function uuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

/** Monta todas as dependências dos casos de uso sobre um executor de SQL. */
function criarInfraestruturaPostgres(Pg\Executor $db, ?Portas\Relogio $relogio = null): array
{
    $relogio ??= new RelogioDoSistema();
    return [
        'diaristas' => new Pg\RepositorioDiaristasPg($db, $relogio),
        'clientes' => new Pg\RepositorioClientesPg($db),
        'locais' => new Pg\RepositorioLocaisPg($db),
        'atendimentos' => new Pg\RepositorioAtendimentosPg($db),
        'pacotes' => new Pg\RepositorioPacotesPg($db),
        'aceites' => new Pg\RepositorioAceitesPg($db),
        'configuracao' => new Pg\RepositorioParametrosPg($db, $relogio),
        'cupons' => new Pg\RepositorioCuponsPg($db),
        'recorrencias' => new Pg\RepositorioRecorrenciasPg($db),
        'medidas' => new Pg\RepositorioMedidasPg($db),
        'codigosDeIndicacao' => new Pg\RepositorioCodigosDeIndicacaoPg($db),
        'indicacoesProfissionais' => new Pg\RepositorioIndicacoesProfissionaisPg($db),
        'respostasDeAjuda' => new Pg\RepositorioRespostasDeAjudaPg($db),
        'duvidas' => new Pg\RepositorioDuvidasPg($db),
        'mensagens' => new Pg\RepositorioMensagensPg($db),
        'solicitacoes' => new Pg\RepositorioSolicitacoesPg($db),
        'bloqueios' => new Pg\RepositorioBloqueiosPg($db),
        'auditoria' => new Pg\RepositorioAuditoriaPg($db),
        'interesses' => new Pg\RepositorioInteressesPg($db),
        'candidaturas' => new Pg\RepositorioCandidaturasPg($db),
        'ocorrencias' => new Pg\RepositorioOcorrenciasPg($db),
        'avaliacoes' => new Pg\RepositorioAvaliacoesPg($db),
        'perfis' => new Pg\RepositorioPerfisPg($db),
        'pagamento' => new PagamentoRegistrado($db),
        'notificador' => new NotificadorRegistrado($db),
        'relogio' => $relogio,
        'ids' => new IdsAleatorios(),
    ];
}
