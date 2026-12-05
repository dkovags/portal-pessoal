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

Mudou para repositório e endereço próprios: **https://diztudo.kovags.com** (código em `dkovags/DizTudo`).
A pasta `diztudo/` aqui só redireciona para o endereço novo.
