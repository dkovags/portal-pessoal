# DiaCerto – API em PHP (Laravel)

Servidor do DiaCerto reescrito em PHP, com a mesma arquitetura em camadas do original em JavaScript
e o mesmo contrato HTTP. As telas continuam em `pessoal.kovags.com/diacerto/`; só o servidor mudou
(saiu do Neon Functions) e o banco foi para o Neon de São Paulo.

## Camadas

```
app/
  Dominio/          regras de negócio puras (preço, agenda, cancelamento, pacote, cupom, regulamento...)
  Aplicacao/        casos de uso e portas (portas.php: contratos que a infraestrutura implementa)
  Infraestrutura/   adaptadores das portas
    Postgres/       repositórios SQL, executores (PDO ou SQL por HTTP do Neon) e cópia de banco
    servicos.php    pagamento e avisos simulados (tabela diacerto.eventos), relógio, ids, montagem
  Apresentacao/Http API (rotas /saude, /eu, /casos/{nome}), permissões por papel, login Google, CORS
  Providers/        raiz de composição (só ela conhece as implementações concretas)
```

| Camada | Pode usar |
| --- | --- |
| Dominio | Dominio |
| Aplicacao | Dominio, Aplicacao |
| Infraestrutura | Dominio, Aplicacao, Infraestrutura |
| Apresentacao | todas, e o Laravel |

`tests/Unit/CamadasTest.php` confere isso em cada arquivo (Domínio e Aplicação não usam Laravel, rede nem banco).

## Contrato da API (igual ao original)

- `GET /saude` → `{ ok, banco }`
- `GET /eu` → e-mail, papel, ids e documentos pendentes de quem está logado
- `POST /casos/{nome}` com `{ "args": [...] }` → `{ resultado }` ou `{ erro: { codigo, mensagem } }` (422 regra de negócio, 403 permissão, 401 login)
- `GET /auth/google?volta=URL` e `GET /auth/google/retorno`: login Google; na volta, o token vai no fragmento `#token=...`

O token é um JWT do próprio DiaCerto (HS256, `JWT_SEGREDO`, 12 horas). O e-mail do Google é o que
liga a pessoa ao perfil em `diacerto.perfis`; o Neon Auth não é mais usado.

## Instalação no cPanel (hospedagem compartilhada)

1. **Teste a hospedagem**: preencha `cpanel/teste-conexao.php` com a `DATABASE_URL`, suba para a pasta
   pública, abra no navegador e apague. Precisa de PHP 8.3+. Se a porta 5432 estiver bloqueada, use `DIACERTO_EXECUTOR=http`.
2. **Subdomínio**: crie `diacerto.kovags.com` (ou outro) com a raiz do documento em `diacerto-api/public`.
3. **Código**: envie esta pasta (pelo Git do cPanel ou pelo gerenciador de arquivos) e rode `composer install --no-dev -o`
   no Terminal do cPanel. Sem terminal, rode o comando no seu computador e envie a pasta `vendor/` junto.
4. **Configuração**: copie `.env.example` para `.env`, preencha e rode `php artisan key:generate` e `php artisan config:cache`.
   `storage/` e `bootstrap/cache/` precisam de permissão de escrita.
5. **Google**: em console.cloud.google.com, crie um cliente OAuth "Aplicativo da Web" com o redirecionamento
   `https://diacerto.kovags.com/auth/google/retorno` e ponha o id e o segredo no `.env`.
6. **Telas**: em `diacerto/src/infraestrutura/api/login.js` (repositório portal-pessoal), `CONFIG_SERVIDOR.api` aponta para a API nova.

## Banco

- Projeto Neon `diacerto-sp` (AWS São Paulo, Postgres 17). Esquema em `database/esquema.sql`.
- Para recopiar do projeto antigo na hora da troca (o destino é esvaziado antes):
  `php artisan diacerto:copiar-banco "URL_ORIGEM" "URL_DESTINO"`

## Testes

`php artisan test` (domínio e camadas). Os testes de contrato HTTP rodam com um banco de teste:
`DIACERTO_TESTE_API=1 DATABASE_URL=... php artisan test --filter=ApiTest`.
