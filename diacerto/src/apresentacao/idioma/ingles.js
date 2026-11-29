// RF19: interface em inglês para clientes estrangeiros. Dicionário do português das telas do
// cliente para o inglês, mais padrões para as frases com números, nomes e datas.

const DIAS = { dom: 'Sun', seg: 'Mon', ter: 'Tue', qua: 'Wed', qui: 'Thu', sex: 'Fri', 'sáb': 'Sat' };
const DIAS_LONGOS = { domingo: 'Sunday', segunda: 'Monday', 'terça': 'Tuesday', quarta: 'Wednesday', quinta: 'Thursday', sexta: 'Friday', 'sábado': 'Saturday' };
const MESES = { jan: 'Jan', fev: 'Feb', mar: 'Mar', abr: 'Apr', mai: 'May', jun: 'Jun', jul: 'Jul', ago: 'Aug', set: 'Sep', out: 'Oct', nov: 'Nov', dez: 'Dec' };
const decimal = (n) => n.replace(',', '.');
const plural = (n, um, varios) => (Number(n) === 1 ? um : varios);

export const EXATOS = {
  // faixa e navegação
  'Demonstração com dados fictícios, só neste navegador': 'Demo with fictitious data, only in this browser',
  'Protótipo': 'Prototype', Sair: 'Sign out', 'Ver como cliente': 'View as client', 'Ver como diarista': 'View as cleaner',
  'Ver como operação': 'View as operations', 'Ver cadastro': 'View sign-up',
  'Minhas diaristas': 'My cleaners', Pacotes: 'Packages', 'Meus dados': 'My data', 'Início': 'Home', Voltar: 'Back',
  // início
  'Plano Piloto, Brasília': 'Plano Piloto, Brasília', 'Qual o DiaCerto?': 'What is DiaCerto?',
  'Escolha sua diarista e agende de novo com quem você confia.': 'Choose your cleaner and book again with someone you trust.',
  'Compare perfis e horários. Pagamento organizado e suporte antes, durante e depois do atendimento.': 'Compare profiles and times. Organized payment and support before, during and after each visit.',
  'Encontrar profissional': 'Find a cleaner', 'Quero trabalhar com o DiaCerto': 'I want to work with DiaCerto',
  'Lançamento do piloto:': 'Pilot launch:', 'Como funciona': 'How it works', 'Escolha pelo perfil.': 'Choose by profile.',
  'Preço total, tarefas, experiência e avaliações de atendimentos reais.': 'Total price, tasks, experience and reviews from real visits.',
  'Reserve pelo app.': 'Book in the app.', 'Você só paga depois que a profissional aceita.': 'You only pay after the cleaner accepts.',
  'Gostou? Agende de novo': 'Liked it? Book again', 'com a mesma pessoa, avulso ou em pacote com desconto.': 'with the same person, one-off or in a discounted package.',
  'Acabou de chegar a Brasília?': 'Just arrived in Brasília?',
  'Sem indicação de ninguém, você encontra profissionais verificadas perto de casa.': 'No referrals needed: find verified cleaners near your home.',
  // busca
  Data: 'Date', 'Qualquer dia': 'Any day', 'Região': 'Area', Todas: 'All', '4 horas': '4 hours', '8 horas': '8 hours', 'Duração': 'Length',
  'Mais filtros': 'More filters', 'Precisa que ela faça': 'She needs to do', 'Até (R$, total)': 'Up to (R$, total)', 'Avaliação': 'Rating',
  Qualquer: 'Any', '4 ou mais': '4 or more', '4,5 ou mais': '4.5 or more', 'Leva os produtos de limpeza': 'Brings cleaning products',
  Limpar: 'Clear', Aplicar: 'Apply', 'Ordenar por': 'Sort by', 'Mais indicadas': 'Recommended', 'Menor preço': 'Lowest price',
  'Melhor avaliadas': 'Best rated', 'Sem limite': 'No limit', 'Identidade e antecedentes verificados': 'ID and background checked',
  'Ninguém disponível com esses filtros. Tente outro dia, outra região ou menos filtros.': 'No one available with these filters. Try another day, area or fewer filters.',
  'Nova no DiaCerto': 'New on DiaCerto',
  // tarefas
  'Limpeza geral': 'General cleaning', Banheiros: 'Bathrooms', Cozinha: 'Kitchen', 'Roupa de cama': 'Bed linen',
  'Passar roupas leves': 'Light ironing', 'Organização de armários': 'Closet organizing', 'Limpeza de manutenção': 'Maintenance cleaning',
  // perfil
  'O que foi verificado': 'What was verified', 'O que ela faz': 'What she does', 'Como contratar': 'How to hire',
  'Agendar pelo pacote': 'Book with the package', 'Avaliações de atendimentos realizados': 'Reviews from completed visits',
  'Ainda sem avaliações. Toda avaliação vem de um atendimento concluído.': 'No reviews yet. Every review comes from a completed visit.',
  'Escolher data e horário': 'Choose date and time', 'Ver o pacote': 'See the package', 'Comprar pacote': 'Buy package',
  'Pode levar os produtos de limpeza, se você pedir; os equipamentos são seus.': 'She can bring cleaning products if you ask; equipment is yours.',
  'Produtos e equipamentos ficam por conta do cliente.': 'The client provides products and equipment.',
  'Por sua conta: produtos e equipamentos de limpeza.': 'On you: cleaning products and equipment.',
  // reserva
  'Revisar reserva': 'Review booking', Quando: 'When', 'Horário de início': 'Start time', 'O imóvel': 'The home', Tipo: 'Type',
  Apartamento: 'Apartment', Casa: 'House', 'Quitinete ou estúdio': 'Studio', Animais: 'Pets', Quartos: 'Bedrooms',
  'O que precisa ser feito': 'What needs to be done', 'Produtos e equipamentos': 'Products and equipment',
  'O cliente fornece produtos e equipamentos': 'The client provides products and equipment',
  'A profissional leva os produtos de limpeza; os equipamentos são do cliente': 'The cleaner brings cleaning products; equipment is the client’s',
  Onde: 'Where', 'Endereço do seu cadastro.': 'Address from your profile.', 'Instruções de acesso (opcional)': 'Access instructions (optional)',
  'A profissional só vê o endereço e as instruções depois de aceitar o pedido, e só até o fim do dia do atendimento.': 'The cleaner only sees the address and instructions after accepting, and only until the end of the visit day.',
  'Observações para a profissional': 'Notes for the cleaner',
  'As observações aparecem no pedido, antes do aceite. Não coloque aqui chave ou senha.': 'Notes appear in the request before she accepts. Do not include keys or passwords.',
  Valores: 'Amounts', 'Atendimento do pacote (preço travado na compra)': 'Package visit (price locked at purchase)', 'Atendimento avulso': 'One-off visit',
  'A pagar agora': 'Pay now', Repetir: 'Repeat', 'Só esta vez': 'Just this once', 'Toda semana': 'Every week', 'A cada 15 dias': 'Every 2 weeks',
  'Antes de confirmar': 'Before you confirm', 'Enviar pedido pelo pacote': 'Send request with the package', 'Enviar pedido': 'Send request',
  'Escolha um dia com horário livre.': 'Choose a day with a free slot.', Cupom: 'Coupon', 'Serviço': 'Service', Transporte: 'Transport',
  'Taxa DiaCerto': 'DiaCerto fee', Total: 'Total', 'Forma de pagamento': 'Payment method', Pix: 'Pix', 'Cartão de crédito': 'Credit card',
  'Pedido enviado': 'Request sent', 'Ver minhas diaristas': 'See my cleaners',
  'Aguardando a profissional aceitar. Você só é cobrado depois do aceite.': 'Waiting for the cleaner to accept. You are only charged after she accepts.',
  'Aguardando a profissional aceitar. Saiu do saldo do seu pacote, sem cobrança nova.': 'Waiting for the cleaner to accept. It came out of your package balance, with no new charge.',
  'Informe à profissional quando ela chegar. O código libera o pagamento dela.': 'Give it to the cleaner when she arrives. The code releases her payment.',
  'Mesmo dia da semana e horário. Os pedidos das próximas 4 semanas já saem agora e os seguintes vão sendo criados; cada um é cobrado só depois do aceite. Você encerra a série quando quiser em "Minhas diaristas".':
    'Same weekday and time. Requests for the next 4 weeks go out now and later ones are created over time; each is charged only after she accepts. End the series anytime in "My cleaners".',
  'Danos materiais: reembolso de até R$ 500 por ocorrência, conforme a Política de Reembolso. Não há seguro contra furto.': 'Property damage: refund of up to R$ 500 per incident, under the Refund Policy. There is no theft insurance.',
  'Danos materiais: reembolso de até R$ 500 por ocorrência, conforme a Política de Reembolso.': 'Property damage: refund of up to R$ 500 per incident, under the Refund Policy.',
  // minhas
  'Algo deu errado': 'Something went wrong', 'Está tudo certo': 'All good', 'Como foi?': 'How did it go?', Nota: 'Rating',
  'Comentário (opcional)': 'Comment (optional)', 'Enviar avaliação': 'Send review', 'Agendar de novo': 'Book again',
  'Primeiro atendimento solicitado': 'First visit requested', 'Sem horários livres no momento.': 'No free slots right now.',
  'Avise-me quando ela abrir horários': 'Let me know when she opens slots', 'Não avisar': 'Don’t notify', 'Ver outras profissionais': 'See other cleaners',
  'Indique o DiaCerto.': 'Refer DiaCerto.', 'Ver meu código': 'See my code', 'Confirmar atendimento': 'Confirm visit', Mensagens: 'Messages',
  'Sua avaliação aparece no perfil da profissional, sem o seu nome.': 'Your review appears on the cleaner’s profile, without your name.',
  'Agendamentos recorrentes': 'Recurring bookings', 'Encerrar série': 'End series', Remarcar: 'Reschedule', Cancelar: 'Cancel', Manter: 'Keep',
  'Falar com o suporte': 'Contact support', 'A profissional não veio': 'The cleaner didn’t come', 'Cancelamento sem custo': 'Free cancellation',
  'Cancelamento fora do prazo gratuito': 'Cancellation after the free window', 'Não, obrigado': 'No, thanks', Entendi: 'Got it',
  'Incluir instruções de acesso': 'Add access instructions', 'Mudar as instruções de acesso': 'Change access instructions', 'Salvar instruções': 'Save instructions',
  'O atendimento volta para o saldo do seu pacote.': 'The visit goes back to your package balance.', 'Você recebe tudo de volta.': 'You get everything back.',
  'Quer outra profissional no mesmo dia? Ela ainda precisa aceitar.': 'Want another cleaner on the same day? She still needs to accept.',
  'Ninguém está livre nesse dia.': 'No one is free that day.', 'Obrigado pela avaliação.': 'Thanks for your review.',
  'Obrigado! O pagamento da profissional foi liberado.': 'Thanks! The cleaner’s payment was released.', 'Reserva cancelada.': 'Booking cancelled.',
  'Instruções de acesso salvas.': 'Access instructions saved.', 'Combinado: avisamos quando ela abrir horários.': 'Done: we’ll let you know when she opens slots.',
  'Falta registrada. Você recebe tudo de volta.': 'No-show recorded. You get everything back.', Enviar: 'Send',
  'O que aconteceu': 'What happened', 'Conte com detalhes': 'Tell us the details',
  // pacotes
  'Meus pacotes': 'My packages', Saldo: 'Balance', 'Cada atendimento': 'Each visit', 'Serviço com desconto': 'Discounted service',
  'Por atendimento': 'Per visit', 'Total agora': 'Total now', 'Você paga o pacote agora, e o preço de cada atendimento fica travado.': 'You pay for the package now, and the price of each visit is locked.',
  'Cancelamento dentro do prazo devolve o atendimento ao saldo.': 'Cancelling within the window returns the visit to your balance.',
  'Você pode encerrar o pacote quando quiser e receber de volta o valor dos atendimentos não usados, inclusive depois do vencimento.': 'You can end the package anytime and get back the value of unused visits, even after it expires.',
  'Desistência: em até 7 dias da compra, sem nenhum atendimento realizado, o valor volta inteiro.': 'Withdrawal: within 7 days of purchase, with no visit done, you get a full refund.',
  'Termos de uso': 'Terms of use', 'Pacote comprado': 'Package bought', 'Pacote encerrado': 'Package ended', 'Compra desfeita': 'Purchase undone',
  'Desistir da compra': 'Withdraw from purchase', 'Encerrar o pacote': 'End the package', 'Pelo pacote': 'With the package',
  // meus dados e recibos
  'Tudo o que guardamos sobre você': 'Everything we keep about you',
  'Cadastro, aceites, atendimentos, endereços, pacotes, cupons, medidas e pedidos, num arquivo que você pode abrir ou levar para outro serviço.': 'Profile, consents, visits, addresses, packages, coupons, measures and requests, in a file you can open or take to another service.',
  'Baixar meus dados': 'Download my data', 'Corrigir cadastro': 'Correct my profile', Nome: 'Name', 'Celular com DDD': 'Mobile with area code',
  'Endereço': 'Address', 'O novo endereço vale também para os atendimentos que ainda não começaram.': 'The new address also applies to visits that haven’t started.',
  Salvar: 'Save', Recibos: 'Receipts', 'Ver recibo': 'See receipt', 'Pedido sobre os seus dados': 'Request about your data', 'O que você quer': 'What you want',
  'Exclusão dos meus dados': 'Delete my data', 'Correção de dados': 'Correct my data', 'Informação sobre compartilhamento': 'Information on data sharing',
  'Revogação de consentimento': 'Withdraw consent', 'Outro pedido': 'Other request', 'Detalhes (opcional)': 'Details (optional)', Detalhes: 'Details',
  'Resposta em até 15 dias, pelo app e pelo WhatsApp.': 'Answer within 15 days, in the app and on WhatsApp.',
  'Excluímos nome, contato e endereço. Guardamos só o que a lei exige (registros de pagamento e de aceite), sem identificar você. Atendimentos em aberto e saldo de pacote precisam ser resolvidos antes.': 'We delete name, contact and address. We keep only what the law requires (payment and consent records), without identifying you. Open visits and package balances must be settled first.',
  'Cadastro atualizado.': 'Profile updated.', 'Pedido enviado.': 'Request sent.', 'Arquivo gerado.': 'File created.',
  'Em análise': 'Under review', Atendido: 'Done', Negado: 'Denied', Recibo: 'Receipt', 'Serviço de limpeza (profissional autônoma)': 'Cleaning service (independent cleaner)',
  'Taxa de intermediação DiaCerto': 'DiaCerto intermediation fee', 'Imprimir ou salvar em PDF': 'Print or save as PDF',
  // ajuda
  'Pedir ajuda': 'Get help', 'Em risco agora? Ligue 190 (Polícia) ou 192 (SAMU).': 'In danger now? Call 190 (Police) or 192 (Ambulance).',
  'Depois, registre aqui para a operação acompanhar.': 'Then report it here so our team can follow up.', Atendimento: 'Visit',
  'Falta da profissional': 'Cleaner didn’t show', Atraso: 'Late', 'Dano material': 'Property damage', 'Qualidade do serviço': 'Service quality',
  'Assédio ou risco no local': 'Harassment or risk on site', Outro: 'Other', 'Enviar pedido de ajuda': 'Send help request', 'Outros contatos': 'Other contacts',
  'Pedido de ajuda registrado': 'Help request recorded', 'Recebemos o seu relato.': 'We got your report.',
  'Recebemos o seu relato. A operação vai ouvir as duas partes e responder pelo WhatsApp.': 'We got your report. Our team will hear both sides and reply on WhatsApp.',
  'Uma pessoa da operação fica responsável pelo caso e fala com você o quanto antes.': 'Someone from our team takes charge of your case and contacts you as soon as possible.', 'A operação foi avisada agora.': 'Our team has just been alerted.', 'Atende principalmente aqui': 'Mainly works in this area',
  'Pedido de remarcação enviado': 'Reschedule request sent',
  // mensagens
  'Nenhuma mensagem ainda.': 'No messages yet.', Mensagem: 'Message',
  'Ocultamos um telefone, e-mail ou link da sua mensagem. Combinem tudo por aqui: é o que protege vocês dois numa reclamação.': 'We hid a phone number, e-mail or link in your message. Arrange everything here: it protects you both if there’s a complaint.',
};

/** [padrão, troca]: frases com números, nomes e datas. */
export const PADROES = [
  [/^(\d+) (profissionais disponíveis|profissional disponível)\. Preço total por atendimento, já com o transporte até o seu endereço e a taxa\.$/, (_, n) => `${n} ${plural(n, 'cleaner', 'cleaners')} available. Total price per visit, including transport to your address and fee.`],
  [/^(Nova no DiaCerto|[\d,]+) · (\d+) atendimentos? · (\d+) anos$/, (_, nota, n, a) => `${nota === 'Nova no DiaCerto' ? 'New on DiaCerto' : decimal(nota)} · ${n} ${plural(n, 'visit', 'visits')} · ${a} years`],
  [/^([\d,]+) em (\d+) atendimentos? · (\d+) anos de experiência$/, (_, nota, n, a) => `${decimal(nota)} in ${n} ${plural(n, 'visit', 'visits')} · ${a} years of experience`],
  [/^Nova no DiaCerto · (\d+) anos de experiência$/, (_, a) => `New on DiaCerto · ${a} years of experience`],
  [/^Atende principalmente (.+)\. Também: (.+)$/, (_, a, b) => `Mainly serves ${a}. Also: ${b}`],
  [/^Atende principalmente (.+)$/, (_, r) => `Mainly serves ${r}`],
  [/^Atende (.+)$/, (_, r) => `Serves ${r}`],
  [/^(\d+) de (\d+) atendimentos disponíveis$/, (_, a, b) => `${a} of ${b} visits available`],
  [/^Já pago\. Válido até (.+)\.$/, (_, d) => `Already paid. Valid until ${d}.`],
  [/^Seu pacote com (.+)$/, (_, n) => `Your package with ${n}`],
  [/^Cliente d[aoe] (.+), (\w{3})\/(\d{4})$/, (_, r, m, a) => `Client in ${r}, ${MESES[m] ?? m}/${a}`],
  [/^(.+) · Pelo pacote$/, (_, n) => `${n} · With the package`],
  [/^(.+) · Avulso$/, (_, n) => `${n} · One-off`],
  [/^(\d+) horas de serviço, com 1 hora de intervalo$/, (_, h) => `${h} hours of service, with a 1-hour break`],
  [/^(\d+) horas de serviço$/, (_, h) => `${h} hours of service`],
  [/^Saldo do pacote: (\d+) de (\d+)\. Este atendimento já está pago\.$/, (_, a, b) => `Package balance: ${a} of ${b}. This visit is already paid.`],
  [/^(\S+) não faz: (.+)$/, (_, n, l) => `${n} doesn’t do: ${l}`],
  [/^Não faz: (.+?)\. (.+)$/, (_, l, r) => `Doesn’t do: ${l}. ${EXATOS[r] ?? r}`],
  [/^(\S+) recebe (R\$ [\d.,]+) quando o atendimento for concluído\.$/, (_, n, v) => `${n} gets ${v} when the visit is completed.`],
  [/^Cancelamento gratuito até (\d+)h antes: o atendimento volta para o saldo do pacote\. Depois disso, ele sai do saldo, (\d+%) do valor da profissional fica com ela e o restante volta para você\.$/,
    (_, h, p) => `Free cancellation up to ${h}h before: the visit goes back to your package balance. After that, it comes out of the balance, ${p} of the cleaner’s share stays with her and the rest comes back to you.`],
  [/^Cancelamento gratuito até (\d+)h antes\. Depois disso, (\d+%) do valor da profissional fica com ela e o restante volta para você\.$/,
    (_, h, p) => `Free cancellation up to ${h}h before. After that, ${p} of the cleaner’s share stays with her and the rest comes back to you.`],
  [/^(.+) marcou o atendimento de (.+) como concluído$/, (_, n, d) => `${n} marked the visit on ${d} as completed`],
  [/^Está tudo certo\? Confirme ou conte o que aconteceu até (.+)\. Sem resposta, o pagamento dela é liberado\.$/, (_, d) => `All good? Confirm or tell us what happened by ${d}. Without an answer, her payment is released.`],
  [/^Mais (\d+) atendimentos? para avaliar$/, (_, n) => `${n} more ${plural(n, 'visit', 'visits')} to review`],
  [/^(\d+) atendimentos? com você( · última vez em (.+))?$/, (_, n, __, d) => `${n} ${plural(n, 'visit', 'visits')} with you${d ? ` · last on ${d}` : ''}`],
  [/^Pacote: (\d+) de (\d+) disponíveis$/, (_, a, b) => `Package: ${a} of ${b} available`],
  [/^Próximos horários livres: (.+)$/, (_, l) => `Next free slots: ${l}`],
  [/^Agendar com (\S+) pelo pacote$/, (_, n) => `Book with ${n} using the package`],
  [/^Agendar com (\S+)$/, (_, n) => `Book with ${n}`],
  [/^Quem você indicar ganha (R\$ [\d.,]+) no primeiro atendimento\. Quando esse atendimento for concluído, você ganha um cupom de (R\$ [\d.,]+)\.$/,
    (_, a, b) => `Whoever you refer gets ${a} off their first visit. When that visit is completed, you get a ${b} coupon.`],
  [/^Seu código:$/, () => 'Your code:'],
  [/^Cupons para usar: (.+)\.$/, (_, l) => `Coupons to use: ${l}.`],
  [/^use o cupom (\S+) e ganhe (R\$ [\d.,]+) de desconto em um atendimento, até (.+)\. Sujeito à disponibilidade do mês\.$/,
    (_, c, v, d) => `use coupon ${c} and get ${v} off one visit, until ${d}. Subject to this month’s availability.`],
  [/^(\d) de 5$/, (_, n) => `${n} of 5`],
  [/^Válido até (.+)$/, (_, d) => `Valid until ${d}`],
  [/^(\d+) (diárias|meias diárias) · (R\$ [\d.,]+) cada · pago (R\$ [\d.,]+) em (.+)$/, (_, n, t, v, p, d) => `${n} ${t === 'diárias' ? 'full days' : 'half days'} · ${v} each · paid ${p} on ${d}`],
  [/^(\d+) realizados?$/, (_, n) => `${n} done`],
  [/^Encerrar e receber (R\$ .+)$/, (_, v) => `End and get back ${v}`],
  [/^(\d+) diárias de 8 horas com (.+)\.$/, (_, n, d) => `${n} full days of 8 hours with ${d}.`],
  [/^(\d+) meias diárias de 4 horas com (.+)\.$/, (_, n, d) => `${n} half days of 4 hours with ${d}.`],
  [/^(\d+)% de desconto no serviço, definido pela (\S+)\. Validade de (\d+) meses a partir de hoje\.$/, (_, p, n, m) => `${p}% off the service, set by ${n}. Valid for ${m} months from today.`],
  [/^Você economiza (R\$ [\d.,]+) em relação a (\d+) atendimentos avulsos\.$/, (_, v, n) => `You save ${v} compared to ${n} one-off visits.`],
  [/^Os dias são marcados um a um, conforme a agenda da (\S+)\. Ela confirma cada pedido\.$/, (_, n) => `Days are booked one by one, according to ${n}’s schedule. She confirms each request.`],
  [/^Pagar (R\$ .+) e comprar$/, (_, v) => `Pay ${v} and buy`],
  [/^Nº (.+)$/, (_, n) => `No. ${n}`],
  [/^Cliente: (.+)$/, (_, n) => `Client: ${n}`],
  [/^Profissional autônoma: (.+)$/, (_, n) => `Independent cleaner: ${n}`],
  [/^Atendimento: (.+)$/, (_, d) => `Visit: ${d}`],
  [/^(Pago na compra do pacote\.|Pago por (Pix|cartão)\.) Documento de controle; não substitui nota fiscal\. A taxa de intermediação é faturada por (.+)\.$/,
    (_, p, m, f) => `${p.startsWith('Pago na') ? 'Paid when buying the package.' : `Paid by ${m === 'Pix' ? 'Pix' : 'card'}.`} Control document; not a tax invoice. The intermediation fee is invoiced by ${f}.`],
  [/^Mensagens com (.+?)( \((\d+) novas?\))?$/, (_, n, __, k) => `Messages with ${n}${k ? ` (${k} new)` : ''}`],
  [/^Mensagens( \((\d+) novas?\))?$/, (_, __, k) => `Messages${k ? ` (${k} new)` : ''}`],
  [/^(.+)\. Telefone, e-mail e links são ocultados: combinem tudo por aqui\. A conversa fica guardada e a operação pode ler se houver uma reclamação\.$/,
    (_, q) => `${q}. Phone numbers, e-mails and links are hidden: arrange everything here. The conversation is kept and our team can read it if there is a complaint.`],
  [/^Pedido em (.+) · prazo (.+)$/, (_, a, b) => `Requested on ${a} · due ${b}`],
  [/^Próximo atendimento · aguardando aceite$/, () => 'Next visit · waiting for acceptance'],
  [/^Próximo atendimento · confirmado$/, () => 'Next visit · confirmed'],
  [/^Código de confirmação:$/, () => 'Confirmation code:'],
  [/^Prazo (.+)$/, (_, d) => `Due ${d}`],
];

/** Datas ("sáb, 28 nov", "sábado, 28 de nov"), horários ("8h às 17h", "23h45") e "lida/enviada". */
export function trocarDatasEHoras(t) {
  return t
    .replace(/\b(domingo|segunda|terça|quarta|quinta|sexta|sábado), (\d{1,2}) de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g, (_, w, d, m) => `${DIAS_LONGOS[w]}, ${MESES[m]} ${d}`)
    .replace(/(^|[^\p{L}])(dom|seg|ter|qua|qui|sex|sáb), (\d{1,2}) (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?!\p{L})/gu, (_, a, w, d, m) => `${a}${DIAS[w]}, ${MESES[m]} ${d}`)
    .replace(/(\d{1,2})h às (\d{1,2})h/g, (_, i, f) => `${i}:00–${f}:00`)
    .replace(/, (\d{1,2})h(\d{2})?(?![\d\p{L}])/gu, (_, h, m) => `, ${h}:${m ?? '00'}`)
    .replace(/ · lida$/, ' · read').replace(/ · enviada$/, ' · sent');
}

/** Traduz um texto: exato, depois padrões; datas e horários em qualquer caso. */
export function traduzir(texto) {
  const t = texto.trim();
  if (!t) return texto;
  let saida = EXATOS[t];
  // "texto ·" (separador colado no fim do nó)
  if (saida === undefined && / ·$/.test(t) && EXATOS[t.slice(0, -2)] !== undefined) saida = `${EXATOS[t.slice(0, -2)]} ·`;
  if (saida === undefined) {
    for (const [p, troca] of PADROES) {
      if (p.test(t)) { saida = t.replace(p, troca); break; }
    }
  }
  const final = trocarDatasEHoras(saida ?? t);
  return final === t ? texto : texto.replace(t, final);
}
