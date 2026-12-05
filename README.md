# pessoal.kovags.com

Porta de entrada da área **Pessoal** do portal kovags.com, publicada pelo GitHub Pages com domínio próprio.

As páginas **não ficam aqui**: continuam no cPanel, em `kovags.com/pessoal/` (inclusive o que é publicado pelo
`publicar.php`). O `index.html` (e o `404.html`, para os demais caminhos) busca a página do caminho pedido
em `https://kovags.com/pessoal/<caminho>/index.html?carregar=1` e a abre neste endereço, com um `<base>` que faz
os links e arquivos apontarem para o kovags.com.

No kovags.com, o `.htaccess` libera CORS para este endereço e redireciona `kovags.com/pessoal/` para cá
(o parâmetro `carregar=1` evita o redirecionamento quando a página é buscada por esta porta).

## DiaCerto (`/diacerto/`)

Protótipo da plataforma de contratação de diaristas, em camadas (domínio, aplicação, infraestrutura,
apresentação), publicado em `pessoal.kovags.com/diacerto/` direto deste repositório, com servidor no Neon Functions
(projeto Neon `diacerto`). Detalhes e testes em [`diacerto/README.md`](diacerto/README.md).

## SplitApp (`/splitapp/`)

Mudou para `splitapp.kovags.com`, publicado pelo repositório [dkovags/SplitApp](https://github.com/dkovags/SplitApp).
`/splitapp/` só redireciona para o endereço novo, mantendo o link (grupo, relatório) que a pessoa abriu.

## DizTudo (`/diztudo/`)

Planejador de estudos para concursos. Mesmo padrão arquitetural do SplitApp: a interface é publicada em
`pessoal.kovags.com/diztudo/` direto deste repositório (GitHub Pages) e fala só com a API PHP em
`kovags.com/api/diztudo` (`diztudo/backend/`, implantada pelo `.cpanel.yml` da raiz), que é a única a acessar o banco
Neon e a IA. A mesma interface também roda como protótipo no Claude (com IA); `js/main.js` detecta o ambiente.

### Camadas

```
diztudo/
  index.html              marcação das telas
  css/diztudo.css         visual (marca roxo e laranja, impressão)
  js/main.js              ponto de entrada: escolhe repositório e IA conforme o ambiente
  js/dominio/             regras puras, sem tela nem banco (testáveis em Node)
    edital.js             leitura do conteúdo programático e busca no catálogo
    prioridade.js         domínio estimado e prioridade dos tópicos (3 focos)
    plano.js              plano até a prova, revisões 1/7/30, reta final, véspera só revisão,
                          7 dias fixos, atrasados (redistribuir até metade do dia ou descartar)
    proficiencia.js       domínio por respostas e lacunas
    material.js           índice de cursos e associação aula -> tópico
    provas.js             gabaritos, incidência, pareamento, itens reais
    bancas.js, datas.js
  js/dados/               onde os dados ficam
    estado.js             forma do estado e migrações
    api.js                cliente da API (cookie, X-DizTudo) e virada (API_LIGADA, ?api=1)
    repositorio-api.js    portal pela API: login Google, gravação e registro de acessos
    repositorio-local.js  navegador (protótipo)
    repositorio-neon.js   versão anterior (Neon Auth + Data API), mantida até a virada
    catalogo.js           editais estruturados, exemplo e banco de questões de exemplo
  js/servicos/            integrações
    ia.js                 pedidos à IA (os mesmos no protótipo e no portal)
    ia-api.js             IA pela API (chave e limite diário no servidor)
    pdf.js                leitura de PDF no navegador (pdf.js)
  js/ui/                  uma tela por aba + app.js, que junta tudo
  backend/                API PHP: Http → Controller → Application → Domain → Repository → Infra
                          (detalhes, rotas, publicação e virada em backend/README.md)
  tests/                  testes do domínio e do cliente da API
```

Testes: `node --test diztudo/tests/*.test.mjs` e `php diztudo/backend/tests/rodar.php`
(a API inteira, com banco: `diztudo/backend/tests/integracao.php` num Postgres local).

- **Acesso:** login Google feito pela API (OAuth com PKCE), sessão em cookie HttpOnly. Entram o dono e os e-mails de `diztudo.autorizados`.
- **Dados:** schema `diztudo` no projeto Neon `diztudo` (sa-east-1), acessado só pela API com o papel `diztudo_api`.
  Até a virada (`API_LIGADA` em `js/dados/api.js`), o portal segue na versão anterior (Neon Auth + Data API, tabela `estado`);
  `?api=1` testa a API, que traz o estado antigo na primeira carga.
- **IA:** pela API, com o Gemini (nível gratuito do Google AI Studio) ou a Anthropic; a chave fica no `config.php` do servidor, com limite diário por usuário. Sem chave, a interface esconde os recursos.
