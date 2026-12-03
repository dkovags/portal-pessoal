# DiaCerto – protótipo do piloto

Plataforma de contratação de diaristas, com piloto na região central de Brasília (Asa Norte, Noroeste, Asa Sul,
Sudoeste, Cruzeiro, Lago Norte e Lago Sul) e em Águas Claras (`src/dominio/regioes.js`). Publicado em
`pessoal.kovags.com/diacerto/` direto deste repositório, como o DizTudo.

Há dois modos:

- **Padrão (`/diacerto/`):** login Google e todas as operações feitas pelo servidor (API do DiaCerto no Neon
  Functions, projeto Neon `diacerto`, AWS us-east-1). O navegador não acessa o banco nem calcula cobranças.
- **Demonstração (`/diacerto/?demo`):** dados fictícios em memória no próprio navegador. Enquanto o protótipo
  estiver fechado, só abre depois do login de uma conta autorizada (link na faixa do topo da operação).

**Protótipo fechado:** com a variável `ACESSO_RESTRITO_A` na função (e-mails separados por vírgula), só essas
contas usam a API, inclusive as operações públicas; os demais recebem 401 ou 403 e a tela de entrada avisa que o
protótipo está fechado. `/saude` e os documentos legais (`#/termos/...`) continuam abertos. Sem a variável, volta
o comportamento aberto. O código é público, então o fechamento protege os dados do servidor, não o código.

Os dados de clientes e diaristas ainda são fictícios e nenhum pagamento real é feito: autorizações, capturas,
estornos e avisos ficam registrados na tabela `diacerto.eventos`.

## Servidor em PHP (em migração)

O servidor foi reescrito em PHP (Laravel), com as mesmas camadas e o mesmo contrato da API, em
`../diacerto-api/` (instruções no README de lá). O banco foi copiado para o projeto Neon `diacerto-sp`
(AWS São Paulo). Nesta branch, `src/infraestrutura/api/login.js` já usa o login Google da API nova
(`CONFIG_SERVIDOR.api`). Enquanto a troca não for publicada, o servidor no Neon Functions continua valendo.

## Marca

- `marca/logo.webp`: logo principal (sem subtítulo, fundo transparente), no topo da tela inicial e na tela de entrada.
- `marca/icone.svg` e PNGs de 32, 180, 192 e 512 px: versão simplificada (casa com o check) para a aba do navegador,
  a tela inicial do celular e o `manifest.webmanifest`.
- Rascunhos: a versão final será redesenhada em vetor por designer, com cessão de direitos, antes do registro no INPI.

## Arquitetura em camadas

```
src/
  dominio/          regras de negócio puras: dinheiro, precificação, regras, ciclo do atendimento
  aplicacao/        casos de uso e portas (contratos que a infraestrutura implementa)
  infraestrutura/   adaptadores das portas
    memoria/        repositórios em memória e dados fictícios (modo demonstração e testes)
    postgres/       repositórios em SQL, usados pelo servidor (SQL sobre HTTP do Neon, sem dependências)
    api/            no navegador: login Google e os casos de uso chamados pela API
  apresentacao/     telas, roteador e raiz de composição do navegador (app.js)
    api/            servidor HTTP: login (JWT), permissões por papel e raiz de composição do servidor
servidor/           inicializador da função e lista de arquivos que ela carrega
```

Regra de dependência: cada camada só importa as camadas mais internas.

| Camada | Pode importar |
| --- | --- |
| dominio | dominio |
| aplicacao | dominio, aplicacao |
| infraestrutura | dominio, aplicacao, infraestrutura |
| apresentacao | todas (só `app.js` conhece a infraestrutura concreta) |

O teste `testes/camadas.test.js` verifica isso em cada arquivo. Ele também impede que domínio e aplicação
usem navegador ou rede.

O navegador e o servidor rodam as mesmas camadas de domínio e aplicação. No navegador, a raiz de composição
(`apresentacao/app.js`) usa os casos de uso remotos (`infraestrutura/api`) ou, no `?demo`, os em memória. No servidor,
a raiz (`apresentacao/api/funcao.js`) usa os repositórios Postgres.

## Servidor (Neon Functions)

- Função `api` no projeto Neon `diacerto` (us-east-1): `GET /saude`, `GET /eu` e `POST /casos/<nome>`.
- Login: o navegador envia o JWT do Neon Auth; o servidor verifica a assinatura (Ed25519) com WebCrypto.
- Perfis (`diacerto.perfis`): `operacao` faz tudo; `cliente` e `diarista` só agem em nome próprio, e o servidor
  substitui o cliente ou a diarista informados pelo navegador pelos do perfil logado. Sem login, só o pedido de
  contato (`#/trabalhe`) e a consulta das regras comerciais em vigor. Quem entrou com Google e não tem perfil só
  pode fazer o autocadastro de cliente, com o e-mail do próprio login.
- Reservar, comprar pacote, remarcar e aceitar pedido exigem os termos vigentes aceitos (a tela pede antes; o
  servidor confere). O aceite e a alteração de parâmetros ficam sempre em nome de quem está logado.
- O inicializador (`servidor/inicializador/index.mjs`) baixa do GitHub os arquivos de `servidor/arquivos.json`,
  fixados num commit pela variável `CODIGO_VERSAO`. Atualizar o servidor é trocar essa variável na função
  (as outras: `ORIGENS`, `TZ` e, enquanto fechado, `ACESSO_RESTRITO_A`).
- Acessos: na Operação, aba Acessos (cadastrar cliente, dar acesso a diarista ou à operação, remover). O cadastro
  assistido também recebe o e-mail da diarista, e a aprovação já libera o acesso dela.

## Banco

- Projeto atual: `banco/projeto-diacerto/001_esquema.sql` (esquema) e `002_carga_ficticia.sql`
  (gerado por `node banco/gerar-carga.js`).
- `banco/projeto-diacerto/017`: indicação de profissionais (CPF e código de indicação na candidatura, códigos por
  profissional e registro das indicações com o bônus; só acrescenta).
- `banco/projeto-diacerto/016`: perguntas frequentes (base de respostas com as 21 respostas iniciais) e registro de
  dúvidas (só cria tabelas e grava as respostas iniciais).
- `banco/projeto-diacerto/014` e `015`: transporte por região, regiões preferenciais e acompanhamento de ocorrências
  (só acrescentam).
- `banco/projeto-diacerto/013`: mensagens dentro do atendimento (só cria a tabela).
- `banco/projeto-diacerto/012`: pedidos do titular de dados (só cria a tabela).
- `banco/projeto-diacerto/011`: medidas, bloqueios e trilha de auditoria (só cria tabelas).
- `banco/projeto-diacerto/010`: agenda semanal, folgas, pausa e recorrências (só acrescenta).
- `banco/projeto-diacerto/009`: cupons com regras, cupom no atendimento e avisos de agenda (só acrescenta).
- `banco/projeto-diacerto/008`: quem cancelou, quando, motivo e substituição (só acrescenta).
- `banco/projeto-diacerto/007`: local do atendimento, escopo do pedido e repasse com prazo (só acrescenta).
- `banco/projeto-diacerto/003` a `006`: e-mail da candidata, avaliações, remarcação e, no `006`, autocadastro com
  aceites, pacote completo e parâmetros com vigência. O `001` já inclui todas; o `006` só acrescenta (a coluna
  antiga `pacotes.usados` fica, sem uso) e troca o piso fixo do banco por um mínimo absoluto (R$ 50 e R$ 30).
- `banco/001` a `004`: esquema provisório usado antes no projeto Neon `diztudo`; ficou lá sem uso.

## Cadastro assistido de diaristas

- `#/trabalhe`: a candidata deixa nome, WhatsApp e região; o pedido entra na fila da operação.
- `#/operacao`: lista de candidaturas e início de um cadastro na hora.
- `#/operacao/cadastro/<id>`: seis etapas (dados, serviços, preços, agenda, verificação, revisão). A aprovação
  só é liberada sem pendências: preços acima do piso, agenda inicial, os seis itens de verificação conferidos e
  o aceite do código de conduta registrado. Aprovar cria o perfil (primeiro nome e inicial do sobrenome) e a
  agenda das próximas 3 semanas. A reprovação exige motivo, de uso interno.

## Painel da operação (`#/operacao`)

- **Cadastros:** fila de candidaturas e cadastro assistido.
- **Atendimentos:** todos os atendimentos, filtráveis por situação, com valores e ocorrências.
- **Ocorrências:** registro (dano, falta, atraso, qualidade, assédio ou risco, acidente) e resolução com reembolso.
  Assédio, risco e acidente são sempre graves e avisam a operação. Reembolso só em dano (até R$ 500) ou falta da
  profissional (até o valor pago), feito pelo provedor e nunca descontado da profissional.
- **Dúvidas:** registro de cada pergunta recebida por WhatsApp, e-mail ou telefone, sem dados pessoais (contatos
  são ocultados), com canal, categoria, minutos gastos e a resposta da base usada. O resumo do período mostra o
  tempo gasto e quantas dúvidas a base ainda não cobre.
- **Perguntas frequentes:** a base de respostas, cada uma com fonte, categoria e público. Toda edição volta para
  rascunho; só as aprovadas aparecem em `#/perguntas`, e aposentar tira da página sem apagar o histórico. O
  futuro chatbot vai usar só esta base.
- **Parâmetros:** comissão, taxas, piso, política de cancelamento e regras do pacote, com motivo obrigatório e
  histórico (quem, quando, o que mudou). Cada versão vale para reservas e pacotes novos; o que já foi contratado
  guarda os valores e a política da época. Quem ficou abaixo de um piso novo é listado, e o painel dela avisa.
- **Indicadores:** os critérios de interrupção do piloto (recompra em 30 dias, pares que sumiram, cancelamentos,
  faltas, margem de contribuição média e ocorrências graves abertas há mais de 72h), com faixa seguir, ajustar ou
  parar, além dos números do mês. Custos e faixas ficam em `src/dominio/parametros.js`.

## Cliente e profissional

- **Autocadastro (`#/boas-vindas`):** quem entra com Google sem ter acesso informa nome, celular, endereço e região
  e aceita os Termos de uso para clientes e a Política de privacidade. Diaristas continuam entrando pelo cadastro
  assistido. Os documentos (`src/apresentacao/textos-legais.js`, rascunhos para revisão jurídica) são versionados
  em `src/dominio/documentos.js`: mudou o texto, muda a versão nos dois lugares, e quem já tinha aceitado aceita
  de novo no próximo acesso (`diacerto.aceites` guarda e-mail, documento, versão e data). Os documentos abrem
  também sem login (`#/termos/<documento>`).
- **Pedido com escopo (RF02):** tipo de imóvel, quartos, banheiros e animais (lembrados para o próximo pedido),
  tarefas escolhidas dentro do que a profissional faz e quem fornece os produtos (ela marca no painel se pode
  levá-los). A diarista vê tudo isso antes de aceitar.
- **Endereço só depois do aceite (RF01):** endereço e instruções de acesso ficam em `diacerto.locais_atendimento`,
  fora do atendimento. A diarista recebe os dois só depois de aceitar e até o fim do dia do atendimento; o
  cliente muda as instruções até o atendimento começar; a operação vê no detalhe.
- **Conclusão com prazo (RF03):** a chegada por código não conclui mais. A diarista marca "Terminei", o cliente
  tem 24 horas para confirmar ou contestar, e só então o repasse é capturado (com chave de idempotência). Sem
  resposta, o repasse sai quando alguém consulta depois do prazo. Contestar, ou pedir ajuda dentro do prazo,
  abre ocorrência e segura o repasse; a operação decide liberar ou reter (o cliente recebe o valor de volta).
- **Cancelamento pela profissional, faltas e ausência (RF04):** a diarista cancela um atendimento aceito com motivo
  (o cliente recebe tudo de volta; menos de 24h avisa a operação). Uma hora depois do horário, o cliente registra a
  falta: reembolso integral e ocorrência de falta resolvida automaticamente, que entra nos indicadores. Meia hora
  depois, a diarista registra que ninguém abriu: recebe a parte da política gravada na reserva e o resto volta.
- **Substituição (RF05):** depois de cancelamento ou falta da profissional, o cliente vê quem está livre no mesmo dia
  e horário (ou na próxima hora cheia, se já passou), com preço e tarefas que a substituta não faz, e escolhe.
  Vira um pedido novo, com o mesmo imóvel, escopo e instruções, que ela precisa aceitar.
- **Cupons (RF06):** aba Cupons na operação: campanhas com desconto, validade, usos por cliente, só primeiro
  atendimento e orçamento do mês, com relatório de retorno (usos, gasto, clientes que voltaram sem cupom e receita
  líquida). Recusa e cancelamento devolvem o uso. A tela inicial mostra só as campanhas vigentes; nenhum cupom
  entra sozinho na reserva (a tela sugere os que o cliente pode usar).
- **Indicação e aviso de agenda (RF10):** cada cliente tem um código que dá R$ 30 no primeiro atendimento de quem
  chega; quando esse atendimento é concluído sem contestação, quem indicou ganha um crédito pessoal de R$ 30 (válido
  por 6 meses). O cliente pede "avise-me" quando a profissional não tem horários, e recebe um aviso quando ela abre
  um dia novo.
- **Agenda semanal (RF09):** a diarista define o horário de cada dia da semana (os dias abrem sozinhos nos próximos
  60 dias), abre dias avulsos, marca folgas (não em dia com pedido) e pausa o perfil por até 120 dias (some da
  busca; o que já está marcado continua). Dia novo aberto avisa quem pediu aviso.
- **Recorrência (RF08):** na reserva, "toda semana" ou "a cada 15 dias". A série cria os pedidos das próximas 4
  semanas e vai criando os seguintes quando cliente ou diarista abrem o app; data que não dá (folga, pausa, limite
  semanal) fica registrada e o cliente é avisado. A diarista aceita a série de uma vez; o cliente encerra quando
  quiser (os não aceitos são cancelados sem custo).
- **Regulamento (RF12):** aba Regulamento: advertência, suspensão (1 a 90 dias) ou descredenciamento, com fatos
  descritos para a pessoa, 5 dias para ela contar a versão dela no app e decisão fundamentada. O efeito (sair da
  busca, não aceitar nem fazer pedidos) só começa depois da decisão; a suspensão acaba sozinha.
- **Segurança entre as partes (RF13):** a profissional recusa e bloqueia um cliente sem justificar (ninguém fica
  sabendo; ela some da busca dele) e vê, antes de aceitar, a média das avaliações e quantos atendimentos o cliente
  já teve.
- **Auditoria (RF15):** concessão e remoção de acesso, cadastros, ocorrências, reembolsos, parâmetros, cupons,
  repasses e medidas da operação ficam registrados com autor, data e alvo (aba Auditoria), só por inserção.
- **Direitos do titular (RF16, `#/meus-dados`):** cliente e profissional baixam em JSON tudo o que existe sobre elas
  (a profissional não recebe dados de clientes), o cliente corrige o cadastro (o endereço novo vale para os
  atendimentos que não começaram) e qualquer uma faz pedidos de exclusão, correção, informação ou revogação, com
  prazo de 15 dias. Na aba LGPD, a operação responde; a exclusão atendida anonimiza nome, contato e endereços,
  encerra recorrências e tira o acesso, mas espera atendimentos em aberto e saldo de pacote. Ficam os registros de
  pagamento e de aceite exigidos por lei, sem identificar a pessoa.
- **Mensagens (RF18, `#/conversa/<atendimento>`):** cliente e profissional conversam pelo app do pedido até 7 dias
  depois do atendimento. Telefone, e-mail e links de mensageiro são trocados por "[contato oculto]"; o aviso no
  WhatsApp não leva o conteúdo. A operação lê a conversa na tela do atendimento para apurar reclamações.
- **Acessibilidade (RF19):** "Ouvir pedido" lê o pedido novo em voz alta para a profissional (voz do aparelho, sem
  endereço). O cliente troca a interface para inglês na faixa do topo; telas da profissional e da operação, mensagens
  de erro e documentos legais ficam em português (a versão em português prevalece).
- **Busca (RF20):** filtros por tarefas, preço máximo, avaliação mínima e "leva os produtos", e ordem por indicação,
  preço ou avaliação.
- **Acompanhamento do piloto (RF21):** na aba Indicadores, perda acumulada comparada ao teto, custo por cliente
  conquistado (divulgação e cupons do 1º atendimento contra a margem por cliente) e frequência por dupla nas últimas
  5 semanas, com as duplas no limite semanal destacadas. Teto, custo fixo e divulgação mensal ficam na aba Parâmetros
  e só a operação os vê.
- **Recibos e extratos (RF17):** recibo por atendimento (`#/recibo/<id>`, para imprimir ou salvar em PDF; não é nota
  fiscal), extrato mensal e informe anual da profissional (`#/informe/<ano>`) e, na aba Receita, a receita da
  plataforma no mês (comissão + taxa do cliente, menos cupons) com CSV para o contador emitir a nota.
- **Pacote (`#/pacote/<diarista>`, `#/pacotes`):** compra explícita, paga de uma vez, com preço e política de
  cancelamento travados na compra. O saldo é calculado pelos atendimentos ligados ao pacote: pedido recusado ou
  cancelado no prazo devolve o atendimento; cancelado fora do prazo gasta o atendimento, paga a parte da
  profissional e devolve o resto. O cliente encerra quando quiser (inclusive vencido) e recebe o saldo; em até
  7 dias da compra, sem atendimento realizado, é a desistência com reembolso integral.

- **Cancelar:** antes de confirmar, o cliente vê quanto volta para ele e quanto fica com a profissional.
- **Remarcar:** uma vez, até 24 horas antes; o pedido volta para a profissional aceitar o novo dia, sem nova
  cobrança e sem gastar outro atendimento do pacote.
- **Pedir ajuda:** cliente ou profissional escolhe o atendimento e o que aconteceu; vira uma ocorrência na operação.
  Assédio, risco e acidente são graves e avisam a operação. A profissional pede ajuda sem o cliente saber.
- **Avaliações:** até 30 dias depois do atendimento concluído, uma por lado. A do cliente aparece no perfil da
  profissional sem identificar o cliente; a da profissional sobre o cliente é interna. A operação vê as duas.

- Indicação de profissionais: cada profissional tem um código (aba Indicações da área dela, com link para o WhatsApp),
  um contador de indicações, aprovadas, serviços prestados por cada indicada e bônus recebidos. A indicada informa o
  código em `#/trabalhe?indicacao=<código>` ou a operação informa no cadastro. Na aprovação, o CPF confere se ela
  nunca teve perfil aprovado ou está inativa há mais do prazo (365 dias); o bônus (R$ 100) é pago uma vez quando ela
  conclui 5 atendimentos sem contestação, com 3 clientes diferentes, média 4,5 em 3 avaliações e nenhuma ocorrência
  grave, em até 60 dias. Sem limite de indicações e sem comissão sobre o trabalho da indicada. Valores na aba
  Parâmetros; o bônus entra no extrato e no informe anual.
- Perguntas frequentes (`#/perguntas`): busca sem acento nas respostas aprovadas, com link na tela inicial, em
  "Pedir ajuda" e no painel da profissional; cada perfil vê as respostas para ele e as gerais.

## Regras de negócio implementadas

Os valores iniciais são hipóteses do piloto (`src/dominio/parametros.js`); os marcados com * a operação altera
na aba Parâmetros, e a versão em vigor fica em `diacerto.parametros`:

- Comissão sobre o serviço*: 20% no avulso e 15% no pacote. Nunca incide sobre o transporte.
- Transporte definido pela diarista: um valor padrão e, se quiser, um valor por região que atende. O cliente paga o da
  região do endereço dele (travado no pacote), e o transporte vai inteiro para ela.
- Regiões preferenciais*: a diarista marca até 3 entre as que atende; na busca, quem prefere a região aparece primeiro.
  A operação vê a cobertura de cada região (principal = preferencial, alternativa = só atende).
- Ocorrência grave: acolhimento em até 2h* (responsável, medidas iniciais e próxima ação com prazo), separado da
  resolução. O indicador mede falta de acolhimento e próxima ação vencida, não a duração do caso.
- Indicadores em três situações (seguir, ajustar e reavaliar, suspender), com as fronteiras escritas em cada um.
- Taxa de serviço do cliente*: R$ 15 no avulso e R$ 12 no pacote.
- Cupom custeado pela plataforma, limitado à receita dela; nunca reduz o que a diarista recebe. Não vale no pacote.
- Pacote* de 4 atendimentos, desconto definido pela diarista (até 30%), validade de 3 meses.
- Piso*: diária R$ 130 e meia diária R$ 70.
- Até 2 atendimentos por semana da mesma diarista no mesmo cliente.
- Janela de funcionamento das 7h às 20h; a diarista define a própria agenda dentro dela.
- Cobrança avulsa só depois do aceite da diarista; pacote pago na compra. Repasse com split na conclusão.
- Código de confirmação libera o pagamento; não mede jornada.
- Cancelamento* gratuito até 24h antes; depois, 50% do valor da diarista fica com ela. Vale a política gravada
  na reserva (ou no pacote).
- O endereço do cliente vai para a profissional depois que ela aceita o pedido.

## Testes

Requer Node 20 ou superior, sem dependências externas.

```
cd diacerto
npm test
```

Os repositórios Postgres e a API são testados contra um Postgres local, quando há um:

```
DIACERTO_PG="host=127.0.0.1 port=5432 user=postgres" npm test
```

Sem `DIACERTO_PG`, esses testes são pulados.

## Pendências para sair do protótipo

- Provedor de pagamento com split e WhatsApp reais.
- Tarefa agendada para liberar repasses vencidos sem depender de consulta (hoje a liberação roda quando alguém abre as telas).
- Emissão de nota fiscal da taxa de intermediação (hoje só o CSV para o contador); razão social e CNPJ no recibo.
- Revisão jurídica dos termos e da política de privacidade, com os dados entre colchetes preenchidos.
- Operações com várias gravações (aprovar cadastro) ainda não são atômicas.
- Este repositório é público: dados reais de clientes e diaristas nunca devem entrar aqui.
