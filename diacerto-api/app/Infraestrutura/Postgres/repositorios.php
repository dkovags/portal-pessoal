<?php
// Adaptadores das portas sobre Postgres (schema diacerto). Mesmo SQL do servidor original.

namespace App\Infraestrutura\Postgres;

use App\Aplicacao\Portas;
use DateTimeImmutable;

use function App\Dominio\{chaveDia, dt, paraJson};

const TABELAS_GRAVAVEIS = ['diaristas', 'atendimentos', 'pacotes', 'candidaturas', 'ocorrencias', 'disponibilidade', 'eventos', 'clientes', 'perfis', 'cupons',
    'recorrencias', 'medidas', 'solicitacoes_titular', 'mensagens', 'respostas_ajuda', 'duvidas', 'codigos_indicacao_profissional', 'indicacoes_profissionais'];

function coluna(string $c): string
{
    if (!preg_match('/^[a-z_]+$/', $c)) throw new \InvalidArgumentException("coluna inválida: {$c}");
    return $c;
}

/** Upsert de uma linha (json_populate_record), como no original. */
function gravar(Executor $db, string $tabela, array $linha, string $chave = 'id'): void
{
    if (!in_array($tabela, TABELAS_GRAVAVEIS, true)) throw new \InvalidArgumentException("tabela inválida: {$tabela}");
    $cols = array_map(__NAMESPACE__ . '\\coluna', array_keys($linha));
    $lista = implode(', ', $cols);
    $atualiza = implode(', ', array_map(fn ($c) => "{$c} = excluded.{$c}", array_filter($cols, fn ($c) => $c !== $chave)));
    $db->executar("insert into diacerto.{$tabela} ({$lista}) select {$lista} from json_populate_record(null::diacerto.{$tabela}, \$1::json)
        on conflict (" . coluna($chave) . ') do ' . ($atualiza ? "update set {$atualiza}" : 'nothing'), [(object) $linha]);
}

function inserirVarias(Executor $db, string $tabela, array $linhas): void
{
    if (!$linhas) return;
    $lista = implode(', ', array_map(__NAMESPACE__ . '\\coluna', array_keys($linhas[0])));
    $db->executar("insert into diacerto.{$tabela} ({$lista}) select {$lista} from json_populate_recordset(null::diacerto.{$tabela}, \$1::json)", [array_values($linhas)]);
}

function primeira(array $linhas): ?array
{
    return $linhas[0] ?? null;
}

class RepositorioDiaristasPg implements Portas\RepositorioDiaristas
{
    public function __construct(private Executor $db, private Portas\Relogio $relogio)
    {
    }

    private function completar(array $linhas): array
    {
        if (!$linhas) return [];
        $ids = array_column($linhas, 'id');
        $disp = $this->db->consultar('select * from diacerto.disponibilidade where diarista_id in (select json_array_elements_text($1::json))', [$ids]);
        $aval = $this->db->consultar('select diarista_id, nota, texto, autor, mes from diacerto.avaliacoes where diarista_id in (select json_array_elements_text($1::json)) order by id desc', [$ids]);
        return array_map(fn ($l) => diaristaDeLinha([...$l,
            'disponibilidade' => array_values(array_filter($disp, fn ($x) => $x['diarista_id'] === $l['id'])),
            'avaliacoes' => array_values(array_filter($aval, fn ($x) => $x['diarista_id'] === $l['id']))]), $linhas);
    }

    private function disponibilidadeEmLinhas(array $d, ?string $aPartirDe = null): array
    {
        $saida = [];
        foreach ($d['disponibilidade'] ?? [] as $data => $j) {
            if ($aPartirDe && (string) $data < $aPartirDe) continue;
            $saida[] = ['diarista_id' => $d['id'], 'data' => (string) $data, 'hora_inicio' => $j['inicio'], 'hora_fim' => $j['fim']];
        }
        return $saida;
    }

    public function listar(array $filtro = []): array
    {
        return $this->completar($this->db->consultar('select * from diacerto.diaristas where $1::text is null or $1 = any(regioes) order by id', [$filtro['regiao'] ?? null]));
    }

    public function obter(?string $id): ?array
    {
        return $this->completar($this->db->consultar('select * from diacerto.diaristas where id = $1', [$id]))[0] ?? null;
    }

    public function salvar(array $d): void
    {
        gravar($this->db, 'diaristas', linhaDeDiarista($d));
        $hoje = chaveDia($this->relogio->agora());
        $this->db->executar('delete from diacerto.disponibilidade where diarista_id = $1 and data >= $2::date', [$d['id'], $hoje]);
        inserirVarias($this->db, 'disponibilidade', $this->disponibilidadeEmLinhas($d, $hoje));
    }

    public function criar(array $d): void
    {
        $this->db->executar('insert into diacerto.diaristas select * from json_populate_record(null::diacerto.diaristas, $1::json)', [(object) linhaDeDiarista($d)]);
        inserirVarias($this->db, 'disponibilidade', $this->disponibilidadeEmLinhas($d));
    }
}

class RepositorioClientesPg implements Portas\RepositorioClientes
{
    public function __construct(private Executor $db)
    {
    }

    private function linha(array $c): array
    {
        return ['id' => $c['id'], 'nome' => $c['nome'], 'endereco' => $c['endereco'], 'regiao' => $c['regiao'], 'celular' => $c['celular'] ?? null, 'imovel' => $c['imovel'] ?? null];
    }

    public function obter(?string $id): ?array
    {
        return primeira($this->db->consultar('select id, nome, endereco, regiao, celular, imovel from diacerto.clientes where id = $1', [$id]));
    }

    public function listar(): array
    {
        return $this->db->consultar('select id, nome, endereco, regiao, celular, imovel from diacerto.clientes order by nome');
    }

    public function criar(array $c): void
    {
        gravar($this->db, 'clientes', $this->linha($c));
    }

    public function salvar(array $c): void
    {
        gravar($this->db, 'clientes', $this->linha($c));
    }
}

class RepositorioLocaisPg implements Portas\RepositorioLocais
{
    public function __construct(private Executor $db)
    {
    }

    public function obter(?string $atendimentoId): ?array
    {
        return primeira($this->db->consultar('select endereco, instrucoes from diacerto.locais_atendimento where atendimento_id = $1', [$atendimentoId]));
    }

    public function salvar(string $atendimentoId, array $local): void
    {
        $this->db->executar('insert into diacerto.locais_atendimento (atendimento_id, endereco, instrucoes) values ($1, $2, $3)
            on conflict (atendimento_id) do update set endereco = excluded.endereco, instrucoes = excluded.instrucoes, atualizado_em = now()',
            [$atendimentoId, $local['endereco'], $local['instrucoes'] ?? '']);
    }
}

class RepositorioAtendimentosPg implements Portas\RepositorioAtendimentos
{
    public function __construct(private Executor $db)
    {
    }

    private function lista(string $sql, array $p = []): array
    {
        return array_map(__NAMESPACE__ . '\\atendimentoDeLinha', $this->db->consultar($sql, $p));
    }

    public function salvar(array $a): void
    {
        gravar($this->db, 'atendimentos', linhaDeAtendimento($a));
    }

    public function obter(?string $id): ?array
    {
        return $this->lista('select * from diacerto.atendimentos where id = $1', [$id])[0] ?? null;
    }

    public function listarPorCliente(?string $clienteId): array
    {
        return $this->lista('select * from diacerto.atendimentos where cliente_id = $1', [$clienteId]);
    }

    public function listarPorDiarista(?string $diaristaId): array
    {
        return $this->lista('select * from diacerto.atendimentos where diarista_id = $1', [$diaristaId]);
    }

    public function listarTodos(): array
    {
        return $this->lista('select * from diacerto.atendimentos');
    }
}

class RepositorioPacotesPg implements Portas\RepositorioPacotes
{
    public function __construct(private Executor $db)
    {
    }

    public function obter(?string $id): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.pacotes where id = $1', [$id]));
        return $l ? pacoteDeLinha($l) : null;
    }

    public function listarPorCliente(?string $clienteId): array
    {
        return array_map(__NAMESPACE__ . '\\pacoteDeLinha', $this->db->consultar('select * from diacerto.pacotes where cliente_id = $1', [$clienteId]));
    }

    public function salvar(array $p): void
    {
        gravar($this->db, 'pacotes', linhaDePacote($p));
    }
}

class RepositorioAceitesPg implements Portas\RepositorioAceites
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(string $email): array
    {
        return array_map(fn ($l) => ['documento' => $l['documento'], 'versao' => $l['versao'], 'aceitoEm' => dt($l['aceito_em'])],
            $this->db->consultar('select documento, versao, aceito_em from diacerto.aceites where email = lower($1) order by aceito_em', [$email]));
    }

    public function registrar(array $a): void
    {
        $this->db->executar('insert into diacerto.aceites (email, documento, versao, aceito_em) values (lower($1), $2, $3, $4::timestamptz) on conflict do nothing',
            [$a['email'], $a['documento'], $a['versao'], iso($a['aceitoEm'])]);
    }
}

class RepositorioParametrosPg implements Portas\RepositorioParametros
{
    public function __construct(private Executor $db, private Portas\Relogio $relogio)
    {
    }

    public function vigente(): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.parametros where vigente_desde <= $1::timestamptz order by vigente_desde desc, id desc limit 1',
            [iso($this->relogio->agora())]));
        return $l ? parametroDeLinha($l) : null;
    }

    public function historico(): array
    {
        return array_map(__NAMESPACE__ . '\\parametroDeLinha', $this->db->consultar('select * from diacerto.parametros order by vigente_desde desc, id desc limit 50'));
    }

    public function salvar(array $v): void
    {
        $this->db->executar('insert into diacerto.parametros (vigente_desde, valores, motivo, alterado_por) values ($1::timestamptz, $2::jsonb, $3, $4)',
            [iso($v['vigenteDesde']), $v['valores'], $v['motivo'], $v['alteradoPor']]);
    }
}

class RepositorioCuponsPg implements Portas\RepositorioCupons
{
    public function __construct(private Executor $db)
    {
    }

    public function obter(?string $codigo): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.cupons where codigo = upper(trim($1))', [(string) ($codigo ?? '')]));
        return $l ? cupomDeLinha($l) : null;
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\cupomDeLinha', $this->db->consultar('select * from diacerto.cupons'));
    }

    public function salvar(array $c): void
    {
        gravar($this->db, 'cupons', linhaDeCupom($c), 'codigo');
    }
}

class RepositorioRecorrenciasPg implements Portas\RepositorioRecorrencias
{
    public function __construct(private Executor $db)
    {
    }

    private function lista(string $sql, array $p = []): array
    {
        return array_map(__NAMESPACE__ . '\\recorrenciaDeLinha', $this->db->consultar($sql, $p));
    }

    public function obter(?string $id): ?array
    {
        return $this->lista('select * from diacerto.recorrencias where id = $1', [$id])[0] ?? null;
    }

    public function listarPorCliente(?string $clienteId): array
    {
        return $this->lista('select * from diacerto.recorrencias where cliente_id = $1', [$clienteId]);
    }

    public function listarAtivas(): array
    {
        return $this->lista('select * from diacerto.recorrencias where ativa');
    }

    public function salvar(array $r): void
    {
        gravar($this->db, 'recorrencias', linhaDeRecorrencia($r));
    }
}

class RepositorioMedidasPg implements Portas\RepositorioMedidas
{
    public function __construct(private Executor $db)
    {
    }

    private function lista(string $sql, array $p = []): array
    {
        return array_map(__NAMESPACE__ . '\\medidaDeLinha', $this->db->consultar($sql, $p));
    }

    public function obter(?string $id): ?array
    {
        return $this->lista('select * from diacerto.medidas where id = $1', [$id])[0] ?? null;
    }

    public function listar(): array
    {
        return $this->lista('select * from diacerto.medidas');
    }

    public function daPessoa(?string $tipo, ?string $id): array
    {
        return $this->lista('select * from diacerto.medidas where pessoa_tipo = $1 and pessoa_id = $2', [$tipo, $id]);
    }

    public function salvar(array $m): void
    {
        gravar($this->db, 'medidas', linhaDeMedida($m));
    }
}

class RepositorioCodigosDeIndicacaoPg implements Portas\RepositorioCodigosDeIndicacao
{
    public function __construct(private Executor $db)
    {
    }

    public function porDiarista(?string $diaristaId): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.codigos_indicacao_profissional where diarista_id = $1', [$diaristaId]));
        return $l ? codigoDeIndicacaoDeLinha($l) : null;
    }

    public function porCodigo(?string $codigo): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.codigos_indicacao_profissional where codigo = $1', [$codigo]));
        return $l ? codigoDeIndicacaoDeLinha($l) : null;
    }

    public function salvar(array $c): void
    {
        gravar($this->db, 'codigos_indicacao_profissional', linhaDeCodigoDeIndicacao($c), 'codigo');
    }
}

class RepositorioIndicacoesProfissionaisPg implements Portas\RepositorioIndicacoesProfissionais
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\indicacaoDeLinha', $this->db->consultar('select * from diacerto.indicacoes_profissionais'));
    }

    public function porCandidatura(?string $candidaturaId): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.indicacoes_profissionais where candidatura_id = $1', [$candidaturaId]));
        return $l ? indicacaoDeLinha($l) : null;
    }

    public function salvar(array $i): void
    {
        gravar($this->db, 'indicacoes_profissionais', linhaDeIndicacao($i));
    }
}

class RepositorioRespostasDeAjudaPg implements Portas\RepositorioRespostasDeAjuda
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\respostaDeAjudaDeLinha', $this->db->consultar('select * from diacerto.respostas_ajuda'));
    }

    public function obter(?string $id): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.respostas_ajuda where id = $1', [$id]));
        return $l ? respostaDeAjudaDeLinha($l) : null;
    }

    public function salvar(array $r): void
    {
        gravar($this->db, 'respostas_ajuda', linhaDeRespostaDeAjuda($r));
    }
}

class RepositorioDuvidasPg implements Portas\RepositorioDuvidas
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\duvidaDeLinha', $this->db->consultar('select * from diacerto.duvidas'));
    }

    public function salvar(array $d): void
    {
        gravar($this->db, 'duvidas', linhaDeDuvida($d));
    }
}

class RepositorioMensagensPg implements Portas\RepositorioMensagens
{
    public function __construct(private Executor $db)
    {
    }

    public function doAtendimento(?string $atendimentoId): array
    {
        return array_map(__NAMESPACE__ . '\\mensagemDeLinha', $this->db->consultar('select * from diacerto.mensagens where atendimento_id = $1', [$atendimentoId]));
    }

    public function doAtendimentos(array $atendimentoIds): array
    {
        if (!$atendimentoIds) return [];
        return array_map(__NAMESPACE__ . '\\mensagemDeLinha',
            $this->db->consultar('select * from diacerto.mensagens where atendimento_id = any(string_to_array($1, $2))', [implode(',', $atendimentoIds), ',']));
    }

    public function salvar(array $m): void
    {
        gravar($this->db, 'mensagens', linhaDeMensagem($m));
    }
}

class RepositorioSolicitacoesPg implements Portas\RepositorioSolicitacoes
{
    public function __construct(private Executor $db)
    {
    }

    private function lista(string $sql, array $p = []): array
    {
        return array_map(__NAMESPACE__ . '\\solicitacaoDeLinha', $this->db->consultar($sql, $p));
    }

    public function obter(?string $id): ?array
    {
        return $this->lista('select * from diacerto.solicitacoes_titular where id = $1', [$id])[0] ?? null;
    }

    public function listar(): array
    {
        return $this->lista('select * from diacerto.solicitacoes_titular');
    }

    public function daPessoa(?string $tipo, ?string $id): array
    {
        return $this->lista('select * from diacerto.solicitacoes_titular where pessoa_tipo = $1 and pessoa_id = $2', [$tipo, $id]);
    }

    public function salvar(array $s): void
    {
        gravar($this->db, 'solicitacoes_titular', linhaDeSolicitacao($s));
    }
}

class RepositorioBloqueiosPg implements Portas\RepositorioBloqueios
{
    public function __construct(private Executor $db)
    {
    }

    public function existe(?string $diaristaId, ?string $clienteId): bool
    {
        return (bool) $this->db->consultar('select 1 as x from diacerto.bloqueios where diarista_id = $1 and cliente_id = $2', [$diaristaId, $clienteId]);
    }

    public function daDiarista(?string $diaristaId): array
    {
        return array_map(fn ($l) => ['clienteId' => $l['cliente_id'], 'criadoEm' => dt($l['criado_em'])],
            $this->db->consultar('select cliente_id, criado_em from diacerto.bloqueios where diarista_id = $1 order by criado_em desc', [$diaristaId]));
    }

    public function salvar(array $b): void
    {
        $this->db->executar('insert into diacerto.bloqueios (diarista_id, cliente_id) values ($1, $2) on conflict do nothing', [$b['diaristaId'], $b['clienteId']]);
    }

    public function remover(?string $diaristaId, ?string $clienteId): void
    {
        $this->db->executar('delete from diacerto.bloqueios where diarista_id = $1 and cliente_id = $2', [$diaristaId, $clienteId]);
    }
}

class RepositorioAuditoriaPg implements Portas\RepositorioAuditoria
{
    public function __construct(private Executor $db)
    {
    }

    public function registrar(array $r): void
    {
        $this->db->executar('insert into diacerto.auditoria (em, autor, acao, alvo, detalhes) values ($1::timestamptz, $2, $3, $4, $5)',
            [iso($r['em']), $r['autor'], $r['acao'], $r['alvo'] ?? null, $r['detalhes']]);
    }

    public function listar(int $limite): array
    {
        $n = max(1, min(500, $limite ?: 100));
        return array_map(fn ($l) => ['id' => (int) $l['id'], 'em' => dt($l['em']), 'autor' => $l['autor'], 'acao' => $l['acao'], 'alvo' => $l['alvo'], 'detalhes' => $l['detalhes']],
            $this->db->consultar("select * from diacerto.auditoria order by id desc limit {$n}"));
    }
}

class RepositorioInteressesPg implements Portas\RepositorioInteresses
{
    public function __construct(private Executor $db)
    {
    }

    private function lista(string $sql, array $p): array
    {
        return array_map(fn ($l) => ['clienteId' => $l['cliente_id'], 'diaristaId' => $l['diarista_id']], $this->db->consultar($sql, $p));
    }

    public function listarPorDiarista(?string $diaristaId): array
    {
        return $this->lista('select cliente_id, diarista_id from diacerto.interesses_agenda where diarista_id = $1', [$diaristaId]);
    }

    public function doCliente(?string $clienteId): array
    {
        return $this->lista('select cliente_id, diarista_id from diacerto.interesses_agenda where cliente_id = $1', [$clienteId]);
    }

    public function salvar(array $i): void
    {
        $this->db->executar('insert into diacerto.interesses_agenda (cliente_id, diarista_id) values ($1, $2) on conflict do nothing', [$i['clienteId'], $i['diaristaId']]);
    }

    public function remover(?string $clienteId, ?string $diaristaId): void
    {
        $this->db->executar('delete from diacerto.interesses_agenda where cliente_id = $1 and diarista_id = $2', [$clienteId, $diaristaId]);
    }
}

class RepositorioCandidaturasPg implements Portas\RepositorioCandidaturas
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\candidaturaDeLinha', $this->db->consultar('select * from diacerto.candidaturas'));
    }

    public function obter(?string $id): ?array
    {
        $l = primeira($this->db->consultar('select * from diacerto.candidaturas where id = $1', [$id]));
        return $l ? candidaturaDeLinha($l) : null;
    }

    public function salvar(array $c): void
    {
        $atual = $this->db->consultar('select criada_em from diacerto.candidaturas where id = $1', [$c['id']]);
        $linha = linhaDeCandidatura($c);
        if ($atual) unset($linha['criada_em']);
        gravar($this->db, 'candidaturas', $linha);
    }
}

class RepositorioOcorrenciasPg implements Portas\RepositorioOcorrencias
{
    public function __construct(private Executor $db)
    {
    }

    public function listar(): array
    {
        return array_map(__NAMESPACE__ . '\\ocorrenciaDeLinha', $this->db->consultar('select * from diacerto.ocorrencias'));
    }

    public function salvar(array $o): void
    {
        gravar($this->db, 'ocorrencias', linhaDeOcorrencia($o));
    }
}

class RepositorioAvaliacoesPg implements Portas\RepositorioAvaliacoes
{
    public function __construct(private Executor $db)
    {
    }

    public function doAtendimento(?string $atendimentoId): array
    {
        $c = primeira($this->db->consultar('select nota, texto as comentario, criada_em from diacerto.avaliacoes where atendimento_id = $1', [$atendimentoId]));
        $d = primeira($this->db->consultar('select nota, comentario, criada_em from diacerto.avaliacoes_cliente where atendimento_id = $1', [$atendimentoId]));
        $conv = fn ($x, $lado) => $x ? ['atendimentoId' => $atendimentoId, 'lado' => $lado, 'nota' => $x['nota'] + 0, 'comentario' => $x['comentario'], 'criadaEm' => dt($x['criada_em'])] : null;
        return ['doCliente' => $conv($c, 'cliente'), 'daDiarista' => $conv($d, 'diarista')];
    }

    public function notasDoCliente(?string $clienteId): array
    {
        return array_map(fn ($l) => $l['nota'] + 0, $this->db->consultar('select nota from diacerto.avaliacoes_cliente where cliente_id = $1', [$clienteId]));
    }

    public function salvar(array $av, array $ctx): void
    {
        if ($av['lado'] === 'cliente') {
            $this->db->executar('insert into diacerto.avaliacoes (diarista_id, nota, texto, autor, mes, atendimento_id, criada_em) values ($1, $2, $3, $4, $5, $6, $7::timestamptz)',
                [$ctx['diaristaId'], $av['nota'], $ctx['publica']['texto'], $ctx['publica']['autor'], $ctx['publica']['mes'], $av['atendimentoId'], iso($av['criadaEm'])]);
        } else {
            $this->db->executar('insert into diacerto.avaliacoes_cliente (atendimento_id, cliente_id, nota, comentario, criada_em) values ($1, $2, $3, $4, $5::timestamptz)',
                [$av['atendimentoId'], $ctx['clienteId'], $av['nota'], $av['comentario'], iso($av['criadaEm'])]);
        }
    }
}

class RepositorioPerfisPg implements Portas\RepositorioPerfis
{
    public function __construct(private Executor $db)
    {
    }

    private function perfil(array $p): array
    {
        return ['email' => $p['email'], 'papel' => $p['papel'], 'clienteId' => $p['cliente_id'], 'diaristaId' => $p['diarista_id']];
    }

    public function porEmail(?string $email): ?array
    {
        $p = primeira($this->db->consultar('select email, papel, cliente_id, diarista_id from diacerto.perfis where email = lower($1)', [$email]));
        return $p ? $this->perfil($p) : null;
    }

    public function listar(): array
    {
        return array_map(fn ($p) => $this->perfil($p), $this->db->consultar('select email, papel, cliente_id, diarista_id from diacerto.perfis'));
    }

    public function salvar(array $p): void
    {
        gravar($this->db, 'perfis', ['email' => $p['email'], 'papel' => $p['papel'], 'cliente_id' => $p['clienteId'], 'diarista_id' => $p['diaristaId']], 'email');
    }

    public function remover(string $email): void
    {
        $this->db->executar('delete from diacerto.perfis where email = $1', [$email]);
    }
}
