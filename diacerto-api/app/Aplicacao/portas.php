<?php
// Portas da camada de aplicação: contratos que a infraestrutura implementa. Os casos de uso
// dependem só destes contratos, nunca de uma implementação. Entidades circulam como arrays
// associativos (os mesmos campos do sistema original) e datas como DateTimeImmutable.

namespace App\Aplicacao\Portas;

use DateTimeImmutable;

interface RepositorioDiaristas
{
    public function listar(array $filtro = []): array;
    public function obter(?string $id): ?array;
    public function salvar(array $d): void;
    public function criar(array $d): void;
}

interface RepositorioClientes
{
    public function obter(?string $id): ?array;
    public function listar(): array;
    public function criar(array $c): void;
    public function salvar(array $c): void;
}

interface RepositorioLocais
{
    /** Endereço e instruções de acesso, guardados à parte do atendimento (RF01). */
    public function obter(?string $atendimentoId): ?array;
    public function salvar(string $atendimentoId, array $local): void;
}

interface RepositorioAtendimentos
{
    public function salvar(array $a): void;
    public function obter(?string $id): ?array;
    public function listarPorCliente(?string $clienteId): array;
    public function listarPorDiarista(?string $diaristaId): array;
    public function listarTodos(): array;
}

interface RepositorioPacotes
{
    public function obter(?string $id): ?array;
    public function listarPorCliente(?string $clienteId): array;
    public function salvar(array $p): void;
}

interface RepositorioAceites
{
    public function listar(string $email): array;
    public function registrar(array $a): void;
}

interface RepositorioParametros
{
    /** Versão em vigor da parte editável dos parâmetros (RF7). */
    public function vigente(): ?array;
    public function historico(): array;
    public function salvar(array $v): void;
}

interface RepositorioCupons
{
    public function obter(?string $codigo): ?array;
    public function listar(): array;
    public function salvar(array $c): void;
}

interface RepositorioRecorrencias
{
    public function obter(?string $id): ?array;
    public function listarPorCliente(?string $clienteId): array;
    public function listarAtivas(): array;
    public function salvar(array $r): void;
}

interface RepositorioMedidas
{
    public function obter(?string $id): ?array;
    public function listar(): array;
    public function daPessoa(?string $tipo, ?string $id): array;
    public function salvar(array $m): void;
}

interface RepositorioCodigosDeIndicacao
{
    public function porDiarista(?string $diaristaId): ?array;
    public function porCodigo(?string $codigo): ?array;
    public function salvar(array $c): void;
}

interface RepositorioIndicacoesProfissionais
{
    public function listar(): array;
    public function porCandidatura(?string $candidaturaId): ?array;
    public function salvar(array $i): void;
}

interface RepositorioRespostasDeAjuda
{
    public function listar(): array;
    public function obter(?string $id): ?array;
    public function salvar(array $r): void;
}

interface RepositorioDuvidas
{
    public function listar(): array;
    public function salvar(array $d): void;
}

interface RepositorioMensagens
{
    public function doAtendimento(?string $atendimentoId): array;
    public function doAtendimentos(array $atendimentoIds): array;
    public function salvar(array $m): void;
}

interface RepositorioSolicitacoes
{
    public function obter(?string $id): ?array;
    public function listar(): array;
    public function daPessoa(?string $tipo, ?string $id): array;
    public function salvar(array $s): void;
}

interface RepositorioBloqueios
{
    public function existe(?string $diaristaId, ?string $clienteId): bool;
    public function daDiarista(?string $diaristaId): array;
    public function salvar(array $b): void;
    public function remover(?string $diaristaId, ?string $clienteId): void;
}

interface RepositorioAuditoria
{
    /** Só acrescenta (RF15). */
    public function registrar(array $r): void;
    public function listar(int $limite): array;
}

interface RepositorioInteresses
{
    public function listarPorDiarista(?string $diaristaId): array;
    public function doCliente(?string $clienteId): array;
    public function salvar(array $i): void;
    public function remover(?string $clienteId, ?string $diaristaId): void;
}

interface RepositorioCandidaturas
{
    public function listar(): array;
    public function obter(?string $id): ?array;
    public function salvar(array $c): void;
}

interface RepositorioOcorrencias
{
    public function listar(): array;
    public function salvar(array $o): void;
}

interface RepositorioAvaliacoes
{
    /** @return array{doCliente: ?array, daDiarista: ?array} */
    public function doAtendimento(?string $atendimentoId): array;
    /** RF13: notas que as profissionais deram ao cliente. */
    public function notasDoCliente(?string $clienteId): array;
    public function salvar(array $av, array $ctx): void;
}

interface RepositorioPerfis
{
    public function porEmail(?string $email): ?array;
    public function listar(): array;
    public function salvar(array $p): void;
    public function remover(string $email): void;
}

/** Provedor de pagamento com split. O dinheiro nunca fica em conta da DiaCerto. */
interface ServicoPagamento
{
    /** @return array{autorizacao: string} */
    public function autorizar(array $p): array;
    public function capturarComSplit(array $p): void;
    public function estornar(array $p): void;
    public function transferirBonus(array $p): void;
}

interface Notificador
{
    public function enviar(array $m): void;
}

interface Relogio
{
    public function agora(): DateTimeImmutable;
}

interface GeradorDeIds
{
    public function novo(): string;
    /** Código de 4 dígitos (confirmação de chegada). */
    public function codigo(): string;
}
