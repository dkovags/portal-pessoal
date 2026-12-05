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

Planejador de estudos para concursos, publicado em `pessoal.kovags.com/diztudo/` direto deste repositório.
A mesma base de código também roda como protótipo no Claude (com IA); `js/main.js` detecta o ambiente.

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
    repositorio-local.js  navegador (protótipo)
    repositorio-neon.js   Neon + login Google (portal) e registro de acessos
    catalogo.js           editais estruturados, exemplo e banco de questões de exemplo
  js/servicos/            integrações
    ia.js                 IA (Claude no protótipo; ausente no portal por enquanto)
    pdf.js                leitura de PDF no navegador (pdf.js)
  js/ui/                  uma tela por aba + app.js, que junta tudo
  tests/dominio.test.mjs  testes do domínio
```

Testes: `node --test diztudo/tests/dominio.test.mjs`

- **Acesso:** login Google pelo Neon Auth do projeto Neon `diztudo` (sa-east-1). Só `kovags@gmail.com` entra.
- **Dados:** schema `diztudo` (tabelas `estado` e `autorizados`), lido pela Data API, com RLS por usuário e e-mail autorizado.
- **IA:** desligada no portal. Ligá-la exige uma função no servidor com a chave da API da Anthropic, implementando a mesma interface de `js/servicos/ia.js`.
