import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie portugalskie (pt_PT) pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Política de privacidade: RGPD e cookies | KalkMate",
  metaDescription:
    "Como a KalkMate protege os seus dados: o que recolhemos e para quê, durante quanto tempo os conservamos, estatísticas sem cookies, Microsoft Clarity, a newsletter, o chat com IA e os seus direitos ao abrigo do RGPD.",
  badge: "RGPD · em conformidade com o Regulamento (UE) 2016/679",
  dateLabel: "Atualização · 2026-12-22",
  eyebrow: "[ privacidade ] · 14 secções",
  h1: "Política",
  h1Accent: "de privacidade",
  intro: "Que dados recolhemos, por que razão os tratamos, quem tem acesso a eles e como pode exercer os seus direitos. Em conformidade com o RGPD.",
  bindingNote: (
    <>
      A presente tradução é disponibilizada apenas para sua conveniência. A versão juridicamente vinculativa
      é a polaca: em caso de divergência, prevalece a <A href="/polityka-prywatnosci">versão polaca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposições gerais", title: "Disposições", accent: "gerais",
      body: (
        <>
          <P>
            A presente Política de privacidade estabelece as regras de tratamento e proteção dos dados pessoais dos
            Utilizadores do sítio web KalkMate.pl (doravante «Serviço»), incluindo a loja online, o painel de cliente, o
            assistente do chat, o blogue e os serviços disponíveis a partir da calculadora KalkMate (em conjunto, «Serviços»).
          </P>
          <Gap>
            <P>
              O Responsável pelo tratamento atribui especial importância ao respeito pela privacidade dos Utilizadores e à
              segurança dos seus dados pessoais. Os dados pessoais são tratados em conformidade com o Regulamento (UE) 2016/679
              do Parlamento Europeu e do Conselho, de 27 de abril de 2016 (RGPD), e com a legislação polaca, incluindo a Lei
              polaca das comunicações eletrónicas, de 12 de julho de 2024 (no que respeita aos cookies e ao marketing eletrónico).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Responsável pelo tratamento", title: "Responsável", accent: "pelo tratamento",
      body: (
        <>
          <P>
            O responsável pelo tratamento dos dados pessoais recolhidos através do Serviço é <B>Kacper Popko</B>, que exerce
            atividade empresarial sob a firma <B>KAJPA Kacper Popko</B> (doravante «Responsável pelo tratamento»):
          </P>
          <CompanyBox
            rows={[
              { label: "NIF polaco (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Sede", value: "ul. Zastawie I 37, 16-070 Choroszcz, Polónia" },
              { label: "Nome abreviado", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefone", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              O Responsável pelo tratamento não designou um encarregado da proteção de dados. Pode contactar o Responsável
              pelo tratamento sobre questões relativas ao tratamento de dados pessoais através de:
            </P>
          </Gap>
          <UL>
            <li>e-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefone: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>formulário de contacto disponível no sítio web.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Dados recolhidos", title: "Dados", accent: "recolhidos",
      body: (
        <>
          <P>
            Tratamos as categorias de dados descritas abaixo. As finalidades, os fundamentos jurídicos e os prazos de
            conservação são resumidos nas secções 4 e 5, e os destinatários na secção 6.
          </P>

          <SubH>3.1. Dados fornecidos por si (encomenda, conta, contacto)</SubH>
          <UL>
            <li>nome e apelido, endereço de e-mail, número de telefone,</li>
            <li>o endereço do ponto de recolha InPost (cacifo automático Paczkomat) ou, em caso de envio para o estrangeiro, o endereço de entrega (rua, código postal, localidade, país),</li>
            <li>a personalização da sua unidade: o código de desbloqueio de IA que escolher e o nome ou alcunha impresso na etiqueta do dispositivo,</li>
            <li>o código de desconto ou de parceiro utilizado na encomenda,</li>
            <li>
              ao criar uma conta: endereço de e-mail, palavra-passe (conservamos apenas o seu hash bcrypt) e, opcionalmente,
              o seu nome; ao iniciar sessão com o Google, o endereço de e-mail, o nome e a fotografia de perfil fornecidos pelo Google,
            </li>
            <li>os conteúdos guardados na sua conta: notas e testes sincronizados com a calculadora, conversas do AI Chat no painel (incluindo as imagens anexadas), o modelo de IA e a língua escolhidos,</li>
            <li>o conteúdo da sua correspondência connosco (e-mail, formulário de contacto, reclamação).</li>
          </UL>

          <SubH>3.2. Estatísticas de visitas (sem cookies)</SubH>
          <P>Quando uma página é apresentada, o seu navegador envia uma breve mensagem ao nosso servidor. Registamos:</P>
          <UL>
            <li>um hash do seu endereço IP: 16 caracteres de um hash SHA-256 com uma chave secreta; o endereço IP propriamente dito não é conservado,</li>
            <li>informações sobre o navegador (user agent), o endereço da página visitada (sem parâmetros que contenham tokens ou dados de pagamento) e o domínio,</li>
            <li>
              na primeira página de uma visita: a página de origem (referrer), os parâmetros de campanha do endereço
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) e se o endereço continha um
              identificador de clique num anúncio (p. ex., <Mono>gclid</Mono>, <Mono>fbclid</Mono>; o valor propriamente dito
              não é conservado); com base nisso determinamos a origem do tráfego (motor de pesquisa, anúncio, redes sociais,
              e-mail, chat de IA, ligação de recomendação, visita direta).
            </li>
          </UL>
          <P>
            Este mecanismo não guarda nem lê nada no seu dispositivo. Se o seu navegador enviar o sinal «Do Not Track», as
            visitas não são registadas. O hash do IP é um dado pseudonimizado: tratamo-lo como dado pessoal. Conservamos estes
            dados durante 180 dias.
          </P>

          <SubH>3.3. Análise anónima de compras</SubH>
          <P>
            Para compreender em que passo os clientes abandonam a compra, contabilizamos eventos anónimos: visualização da página
            de destino, visualização da secção de compra, profundidade de deslocamento (25/50/75/100%), secções vistas, cliques
            em botões assinalados, perguntas frequentes abertas, abertura e envio do formulário de encomenda, alteração da
            quantidade ou do país, resultado da verificação de um código de desconto (sem o código propriamente dito), tipo de
            erro do formulário, fecho da janela de encomenda, início de um pagamento e resultado do regresso do gateway de pagamento (pago / pendente / erro). Com cada evento conservamos apenas: a
            língua da página, o tipo de dispositivo (telemóvel/computador), o país de entrega selecionado no formulário, o
            prestador de pagamento, o tempo aproximado desde o carregamento da página, o canal de tráfego, o nome da campanha
            e o respetivo meio (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Não conservamos endereços IP, user agents, qualquer identificador de uma pessoa, dispositivo ou sessão, dados de
            formulários nem cookies: os eventos de uma mesma pessoa não podem ser ligados entre si. Estes dados não permitem
            identificá-lo, pelo que são recolhidos independentemente da sua escolha no banner de cookies. São apagados
            automaticamente após 395 dias (13 meses).
          </P>

          <SubH>3.4. Origem da encomenda</SubH>
          <P>
            Quando efetua uma encomenda, registamos como nos encontrou: a primeira e a última visita (canal, origem, meio,
            campanha, primeira página visitada, data). Se tiver dado consentimento para cookies analíticos, o seu navegador
            memoriza esta informação (chave <Mono>km-attr</Mono>, até 90 dias) e envia-a com a encomenda. Sem esse
            consentimento, nada é guardado no seu dispositivo e determinamos a origem comparando o hash do IP da encomenda com as
            estatísticas de visitas dos últimos 30 dias (ponto 3.2). Conservamos a origem juntamente com os dados da encomenda e
            utilizamo-la apenas para avaliar os canais de venda e liquidar o programa de parceiros, não para publicidade nem
            para definição de perfis.
          </P>

          <SubH>3.5. Dados de transações</SubH>
          <UL>
            <li>histórico de encomendas, estado de execução, números de envio e estado do seguimento,</li>
            <li>
              dados de pagamento, tratados pela Przelewy24 (BLIK, transferência, cartão) e pela Stripe (cartões e outros métodos
              indicados no formulário de pagamento, p. ex., Klarna, para encomendas internacionais e pacotes de tokens de IA);
              nunca recebemos nem conservamos os números completos dos cartões de pagamento,
            </li>
            <li>faturas e recibos fiscais,</li>
            <li>informações sobre o saldo, as compras e as ativações de tokens de IA (incluindo os códigos de licença da caixa que tenham sido ativados).</li>
          </UL>
          <P>
            Após uma compra concluída com êxito, pode aparecer a janela «Avaliações de Clientes do Google» a perguntar se deseja
            receber do Google um inquérito sobre a sua compra. Para a apresentar, transmitimos ao script do Google o seu endereço
            de e-mail, o número da encomenda, o país de entrega e a data prevista de entrega. O Google envia o inquérito apenas se
            concordar nessa janela; a partir desse momento, o Google trata os dados como responsável independente nos termos da{" "}
            <A href="https://policies.google.com/privacy">Política de privacidade do Google</A>.
          </P>

          <SubH>3.6. Chat com o assistente de IA no sítio web</SubH>
          <P>Quando inicia uma conversa na janela de chat do sítio web (Termos e condições, §8), tratamos:</P>
          <UL>
            <li>o endereço de e-mail indicado ao iniciar a conversa,</li>
            <li>o conteúdo das suas mensagens e das respostas do assistente, com data e hora,</li>
            <li>o endereço da página a partir da qual a mensagem foi enviada, a língua da página e as informações sobre o navegador (user agent),</li>
            <li>
              <B>apenas se tiver aceitado os cookies analíticos</B>: o percurso da sua visita ao sítio web (páginas visitadas e
              secções vistas, com a hora) e um identificador da conversa adicionado à gravação da sessão no Microsoft Clarity;
              assim podemos ver o que procurava e responder-lhe melhor. Sem este consentimento, o percurso da visita não é recolhido.
            </li>
          </UL>
          <P>
            A verificação «Não sou um robô» efetua um cálculo no seu navegador: não utiliza serviços de terceiros nem guarda
            cookies. A conversa (sem o seu endereço de e-mail) é transmitida ao fornecedor do modelo de IA — a Anthropic (Claude),
            com a OpenRouter como alternativa (ver secção 6) — apenas para gerar a resposta.
          </P>

          <SubH>3.7. Fotografias de exercícios e soluções da calculadora KalkMate</SubH>
          <P>
            Quando resolve um exercício com uma calculadora KalkMate associada à sua conta, a calculadora envia para o nosso
            servidor uma fotografia do exercício tirada com a câmara integrada (ficheiro JPEG) ou o texto do exercício
            introduzido no teclado. Tratamos:
          </P>
          <UL>
            <li>a fotografia do exercício ou o texto introduzido e a solução gerada, com data e hora,</li>
            <li>as definições da calculadora utilizadas (língua da resposta, nível de detalhe),</li>
            <li>a associação à sua conta: a fotografia e a solução são atribuídas à conta à qual a calculadora estava associada no momento do envio do exercício,</li>
            <li>o identificador da calculadora (Device ID), a versão do seu firmware, o último endereço IP a partir do qual se ligou ao servidor e um registo técnico de eventos do dispositivo (p. ex., reinícios, erros de Wi-Fi; apenas são conservadas as entradas mais recentes).</li>
          </UL>
          <P>
            A fotografia serve para resolver o exercício, mas pode conter acidentalmente dados pessoais, p. ex., a sua caligrafia,
            um nome numa ficha de exercícios ou dados de outras pessoas. <B>Pedimos-lhe que fotografe apenas o enunciado do
            exercício</B>, sem nomes, assinaturas, documentos ou outros dados pessoais.
          </P>
          <P>
            Transmitimos a fotografia (ou o texto do exercício) através da OpenRouter, Inc. (EUA) ao fornecedor do modelo de IA
            — por predefinição, a Google (Gemini) ou, se tiver sido escolhido outro modelo no painel de cliente, o fornecedor
            desse modelo (ver secções 6 e 7) — apenas para gerar a solução. Não anexamos ao pedido o seu endereço de e-mail, o seu
            nome nem o identificador da calculadora. Isto faz parte do serviço que solicita (artigo 6.º, n.º 1, alínea b), do
            RGPD). Não utilizamos as fotografias de exercícios nem as soluções para treinar modelos de IA.
          </P>
          <P>
            As fotografias são conservadas no nosso servidor. Pode consultá-las juntamente com o histórico de exercícios no painel
            de cliente, e as pessoas autorizadas pelo Responsável pelo tratamento podem consultá-las no painel de administração,
            apenas para diagnosticar erros, tratar os seus pedidos e prevenir abusos (interesse legítimo, artigo 6.º, n.º 1,
            alínea f), do RGPD). As fotografias são apagadas automaticamente 180 dias após terem sido tiradas ou antes, com a
            eliminação da conta. O histórico de exercícios e soluções é conservado enquanto a conta existir e apagado juntamente
            com ela. Pode pedir um apagamento antecipado escrevendo para{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Uma calculadora pode passar para outra conta no máximo uma vez a cada 30 dias. Para fazer cumprir esta regra e evitar que os limites sejam contornados, guardamos junto da calculadora o identificador da última conta a que esteve associada e a data da última mudança de conta, também depois de a calculadora ser desassociada (interesse legítimo, artigo 6.º, n.º 1, alínea f), do RGPD). O identificador é apagado automaticamente 30 dias após a desassociação e a data 30 dias após a mudança de conta. Se eliminar a sua conta, o identificador desaparece de imediato e, até ao fim desse prazo, fica apenas a data. Pode opor-se a este tratamento escrevendo para{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Ajuda remota na calculadora</SubH>
          <P>
            Se ativar por si próprio a «Ajuda remota» na calculadora (Definições → WiFi e conta), durante a sessão enviamos para
            o painel de administração uma imagem em direto do ecrã da calculadora e uma pessoa do apoio ao cliente pode premir
            teclas remotamente. Durante toda a sessão é apresentado um indicador no canto do ecrã; a sessão expira
            automaticamente. A imagem do ecrã não é arquivada: cada nova imagem substitui a anterior.
          </P>

          <SubH>3.9. Newsletter e consentimento de marketing</SubH>
          <P>
            Enviamos a newsletter (novidades, promoções e cupões) apenas às pessoas que assinalaram o consentimento voluntário:
            no registo, no formulário de encomenda ou no painel de cliente. Como prova do consentimento conservamos: o endereço de
            e-mail, a data, o local em que foi prestado, o texto do consentimento e o endereço IP (sem endereço IP nas encomendas
            sem conta). No envio utilizamos também o seu nome e a sua língua, e as ligações da newsletter contêm uma etiqueta de
            campanha (<Mono>utm_source=newsletter</Mono>) para que possamos ver o número total de visitas provenientes de cada
            edição. Não rastreamos a abertura dos e-mails.
          </P>
          <P>
            Pode também subscrever a newsletter através de um formulário no sítio web (p. ex., o que oferece o PDF gratuito «30
            problemas da matura»). Esta subscrição é confirmada através de uma ligação enviada para o endereço indicado (até à
            confirmação conservamos o endereço, a língua, a origem da subscrição e o endereço IP; sem confirmação, cerca de 7
            dias); o consentimento só é registado após a confirmação. Recebe o material após confirmar, e cancelar a subscrição
            não lhe retira o ficheiro descarregado.
          </P>
          <P>
            No âmbito do consentimento de marketing enviamos também mensagens automáticas: uma série de boas-vindas (até três
            mensagens no prazo de cerca de 7 dias após a subscrição), campanhas sazonais (p. ex., antes da matura ou do início do
            ano letivo), um convite para o programa «Recomende a um amigo» e mensagens com códigos de desconto pessoais. O código
            pessoal é conservado na nossa base de dados juntamente com o endereço de e-mail ao qual está associado (o código só
            funciona numa encomenda efetuada com esse endereço), a sua data de expiração e a mensagem de que provém. As ligações
            destas mensagens contêm uma etiqueta do tipo de mensagem (<Mono>utm_source=email&amp;utm_medium=flow</Mono>) para que
            possamos ver o número total de visitas e encomendas provenientes de cada mensagem.
          </P>
          <P>
            Pode retirar o consentimento a qualquer momento, através da ligação «cancelar subscrição» incluída em cada mensagem
            ou no painel de cliente. Sem consentimento enviamos apenas mensagens de serviço (ponto 3.15), sem conteúdo publicitário.
          </P>

          <SubH>3.10. Lembretes de pagamento</SubH>
          <UL>
            <li>
              <B>Encomendas com pagamento por BLIK ou transferência (Przelewy24)</B> que continuem por pagar: recebem um único
              lembrete por e-mail com uma ligação para concluir o pagamento (algumas horas após a encomenda). As encomendas não
              pagas são canceladas automaticamente após 30 dias.
            </li>
            <li>
              <B>Pagamentos com cartão (Stripe)</B>: se iniciar um pagamento e não o concluir, registamos o seu endereço de
              e-mail, nome, língua, país, montante e resumo do carrinho, e enviamos <B>um único</B> lembrete (2 a 48 horas depois,
              no máximo um a cada 7 dias). Se não tiver um consentimento de marketing ativo (ponto 3.9), o lembrete não contém
              descontos nem publicidade (fundamento: interesse legítimo). Se o tiver, o lembrete pode conter um código pessoal de
              5% — válido durante 4 dias, de utilização única, associado ao seu endereço de e-mail (no máximo um código deste tipo
              a cada 30 dias) — e, se o código não for utilizado, uma mensagem pouco antes de expirar (fundamento: consentimento).
              A mensagem contém uma ligação «cancelar subscrição»; memorizamos o cancelamento (apenas o endereço de e-mail) para
              não voltarmos a enviar-lhe lembretes. Os registos de pagamentos abandonados são apagados após 30 dias.
            </li>
          </UL>

          <SubH>3.11. Pedidos de avaliação e publicação de opiniões</SubH>
          <P>
            Entre 5 e 14 dias após a entrega de uma encomenda paga, podemos enviar um único pedido de avaliação (no máximo uma
            vez a cada 60 dias por endereço; não escrevemos para endereços que cancelaram a subscrição da newsletter). Se deixar
            uma opinião, conservamos a classificação, o texto, a assinatura (p. ex., «João S.»), a língua e a data. Publicamos a
            opinião no sítio web (com assinatura, classificação e data) apenas com o consentimento que assinalar no formulário de
            opinião e após verificarmos que está em conformidade com os Termos e condições. Através do formulário da loja só
            podem deixar opinião as pessoas que compraram e receberam o produto (ligação da encomenda). Publicamos também
            opiniões anteriores de clientes recolhidas antes do lançamento da loja (formulário de opiniões, Allegro), com o nome
            próprio e a inicial do apelido, a localidade, a classificação e a data, apenas com o consentimento dos respetivos
            autores (Termos e condições, §11).
          </P>

          <SubH>3.12. Programa de parceiros</SubH>
          <P>
            Se participar no programa de parceiros (Termos e condições, §9), tratamos o seu código de parceiro, as encomendas
            efetuadas com o seu código (sem dados dos compradores: vê apenas o número e o valor), as comissões e, para os
            pagamentos, o nome do titular da conta, o número da conta bancária (IBAN) e os dados necessários para efeitos
            fiscais. O código de parceiro proveniente de uma ligação de recomendação (<Mono>?ref=</Mono>) é memorizado pelo seu
            navegador durante um máximo de 30 dias para que o desconto seja aplicado na encomenda (secção 9).
          </P>

          <SubH>3.13. Correspondência e apoio ao cliente</SubH>
          <P>
            As mensagens enviadas para <Mono>kontakt@kalkmate.pl</Mono> ou através do formulário de contacto são conservadas na
            nossa caixa de correio. Para responder mais rapidamente, podemos preparar um <B>rascunho</B> de resposta com um modelo
            de IA (Anthropic — Claude, com a OpenRouter como alternativa), ao qual transmitimos a mensagem e os dados das suas
            encomendas necessários para responder. Uma pessoa lê, corrige e envia sempre o rascunho: a IA nunca envia mensagens
            por si própria nem toma decisões sobre o seu caso.
          </P>

          <SubH>3.14. Envios internacionais e alfândega</SubH>
          <P>
            Nos envios para o estrangeiro, transmitimos à transportadora o nome do destinatário, o endereço de entrega, o telefone
            e o e-mail (ver secção 6). Nos envios para fora da União Europeia, a transportadora e as autoridades aduaneiras do
            país de destino recebem também os documentos aduaneiros (descrição e valor da mercadoria, dados do destinatário);
            isto é necessário para a execução do contrato.
          </P>

          <SubH>3.15. Mensagens automáticas e registo de envios</SubH>
          <P>
            Algumas mensagens são enviadas automaticamente quando ocorre um determinado evento. <B>Mensagens de serviço</B> (sem
            publicidade, para a execução do contrato ou com base no nosso interesse legítimo no apoio ao cliente): aviso de que a
            encomenda está a ser preparada (embalada) e de que foi expedida, sugestões para configurar e utilizar a calculadora
            após a entrega, aviso de saldo baixo de tokens de IA na sua conta (no máximo uma vez a cada 30 dias), mensagens
            relativas a um cartão-oferta e à recompensa do programa «Recomende a um amigo», e mensagens para os parceiros do
            programa de parceiros (resumos de vendas, lembretes sobre o saldo disponível para levantamento; os resumos podem ser
            desativados no painel). <B>Mensagens de marketing</B> (série de boas-vindas, campanhas sazonais, convite para
            «Recomende a um amigo», códigos de desconto pessoais): são enviadas apenas com consentimento ativo (ponto 3.9).
          </P>
          <P>
            Cada envio é anotado num registo: endereço de e-mail, tipo de mensagem, identificador do evento (p. ex., número da
            encomenda), língua, estado e data. O registo garante que a mesma mensagem não é enviada duas vezes, permite-nos
            demonstrar que uma mensagem de marketing foi enviada com um consentimento válido e serve para contabilizar os envios.
            Não rastreamos a abertura dos e-mails (sem píxeis de seguimento).
          </P>

          <SubH>3.16. Aviso de disponibilidade</SubH>
          <P>
            Se se inscrever através do formulário «Avise-me quando estiver disponível», conservamos o seu endereço de e-mail, o
            produto, a língua e a data de inscrição apenas para lhe enviar uma mensagem quando o produto voltar a estar à venda
            (fundamento: artigo 6.º, n.º 1, alínea b), do RGPD — serviço prestado a seu pedido). A inscrição não constitui
            consentimento para a newsletter. Apagamos o endereço após o envio do aviso e, o mais tardar, 180 dias após a
            inscrição; antes, a seu pedido.
          </P>

          <SubH>3.17. Cartões-oferta</SubH>
          <P>
            Na compra de um cartão-oferta, tratamos o nome e o endereço de e-mail do comprador, o nome e o endereço de e-mail do
            destinatário, a dedicatória, o valor do cartão, a data de envio escolhida, os dados de pagamento e o código do cartão.
            O endereço do destinatário é utilizado apenas para lhe enviar o cartão no dia escolhido (e eventuais mensagens de
            serviço relativas a esse cartão); não é adicionado à newsletter. Ao indicar os dados do destinatário, o comprador deve
            informá-lo disso; o destinatário pode exercer os seus direitos a qualquer momento (secção 8).
          </P>

          <SubH>3.18. Programa «Recomende a um amigo»</SubH>
          <P>
            O cliente que tenha uma conta e uma encomenda paga recebe um código de recomendação pessoal. Quando alguém encomenda
            com esse código, registamos a associação: código, número da encomenda, conta ou endereço de e-mail da pessoa
            recomendada, número de tokens e estado da recompensa (pendente / atribuída / anulada). Verificamos se a pessoa
            recomendada compra pela primeira vez e se não se trata de uma autorrecomendação. No painel, quem recomenda vê apenas o
            número de recomendações e de recompensas, sem os dados das pessoas recomendadas. Fundamento: artigo 6.º, n.º 1, alínea
            b), do RGPD (condições do programa, Termos e condições, §13).
          </P>
          <P>
            O aluguer da calculadora e a verificação de identidade para o aluguer sem caução são oferecidos apenas na Polónia e
            estão descritos na <A href="/polityka-prywatnosci#sek-3">versão polaca</A> desta política.
          </P>
          <SubH>3.19. Aplicação móvel KalkMate (Bluetooth)</SubH>
          <P>
            A aplicação móvel KalkMate (iOS e Android) liga-se à sua calculadora através de Bluetooth Low Energy.
            Permite que a calculadora envie exercícios através da ligação à internet do telemóvel quando não tem Wi-Fi
            («Internet através do telemóvel»), bem como alterar as definições da calculadora, consultar o histórico,
            as notas e os testes nela guardados, editar notas e atualizar o software da calculadora. As funções
            Bluetooth funcionam sem conta nem início de sessão; iniciar sessão na sua conta KalkMate na aplicação é
            opcional (ver abaixo).
          </P>
          <UL>
            <li>
              <B>Emparelhamento.</B> O telemóvel liga-se apenas à calculadora com a qual foi emparelhado através do
              código apresentado no ecrã da calculadora (o modo de emparelhamento é ativado no menu da calculadora). A
              ligação Bluetooth é cifrada. A calculadora memoriza no máximo 3 telemóveis emparelhados; pode removê-los
              na calculadora, e a reposição de fábrica remove-os todos.
            </li>
            <li>
              <B>Internet através do telemóvel, sem acesso ao conteúdo.</B> A calculadora cifra a ligação ao nosso
              servidor (TLS) em todo o percurso, desde a calculadora até ao servidor. A aplicação reencaminha apenas
              dados cifrados e apenas para os servidores KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>);
              nem a aplicação nem o telemóvel têm acesso ao conteúdo do exercício, à fotografia, à solução ou às
              credenciais da calculadora, nem os guardam. O exercício é tratado exatamente como por Wi-Fi (ponto 3.7).
            </li>
            <li>
              <B>O que registamos no servidor.</B> Para um exercício enviado através do telemóvel registamos ainda que
              chegou através da aplicação, bem como a plataforma e a versão da aplicação (p. ex., <Mono>ios/1.0.0</Mono>),
              juntamente com o identificador da calculadora. O último endereço IP da calculadora é então o endereço da
              rede utilizada pelo telemóvel. Isto serve para estatísticas, diagnóstico de erros e prevenção de abusos
              (limites de pedidos). Numa atualização de software, a aplicação descarrega o ficheiro diretamente do
              nosso servidor com um bilhete válido durante 24 horas emitido para a sua calculadora; o servidor vê
              então o endereço IP do telemóvel e o identificador da calculadora constante do bilhete.
            </li>
            <li>
              <B>O que fica no telemóvel.</B> Apenas os dados necessários para voltar a ligar: as chaves de
              emparelhamento Bluetooth (geridas pelo sistema do telemóvel), o identificador e o nome da calculadora e,
              se assim o escolher, o código de IA no armazenamento protegido do sistema (Porta-chaves do iOS / Android
              Keystore), desbloqueado por biometria ou pelo código do telemóvel e excluído das cópias de segurança. A
              aplicação apenas apresenta o histórico, as notas e os testes, lendo-os da calculadora, e não os guarda
              no telemóvel. O ficheiro de atualização é conservado temporariamente e apagado após a instalação, o mais
              tardar ao fim de 7 dias. A aplicação não contém anúncios nem ferramentas de análise.
            </li>
            <li>
              <B>Conta KalkMate na aplicação (iOS, opcional).</B> Pode iniciar sessão na aplicação na mesma conta que
              utiliza em kalkmate.pl (com o seu e-mail e palavra-passe ou com «Iniciar sessão com a Apple»), bem como
              criar uma conta, repor a palavra-passe (enviamos a ligação por e-mail) e <B>eliminar a conta diretamente
              na aplicação</B> (com o mesmo âmbito que no painel, secção 8). Após iniciar sessão, a aplicação
              descarrega do nosso servidor e apresenta os dados da sua conta: perfil, encomendas e estado do envio,
              calculadoras associadas, saldo e histórico de tokens de IA, histórico de soluções, notas e testes, o seu
              código «Recomende a um amigo», dados do programa de parceiros e definições das notificações por e-mail,
              tal como o painel web, sem os guardar de forma permanente no telemóvel. Com «Iniciar sessão com a Apple»
              recebemos da Apple o identificador da sua conta Apple (associado à sua conta KalkMate), o seu endereço
              de e-mail e, apenas no primeiro início de sessão e se o partilhar, o seu nome; se escolher «Ocultar o
              meu e-mail», recebemos apenas o endereço de reencaminhamento da Apple
              (<Mono>…@privaterelay.appleid.com</Mono>), para o qual enviamos as mensagens relativas à conta.
              Associamos a Apple a uma conta existente apenas quando a Apple confirma o endereço de e-mail. Após
              iniciar sessão, a aplicação guarda um token de sessão (aleatório, válido até 60 dias, renovado) no
              Porta-chaves do iOS, apenas neste dispositivo e sem cópia no iCloud; no servidor guardamos apenas o
              respetivo hash, o nome do dispositivo e a hora da última utilização. Terminar sessão, alterar ou repor a
              palavra-passe ou eliminar a conta invalida a sessão. Ao eliminar a conta revogamos também o acesso
              «Iniciar sessão com a Apple». A aplicação não vende tokens de IA nem qualquer outro conteúdo; apenas
              mostra o saldo.
            </li>
            <li>
              <B>Notificações push (iOS e Android, opcionais).</B> Se, após iniciar sessão, permitir as
              notificações, guardamos no nosso servidor o token de notificações deste telemóvel — da Apple (APNs) no
              iPhone, da Google (Firebase Cloud Messaging) no Android —, associado à sua conta e à sessão da
              aplicação, bem como o idioma da aplicação e as categorias escolhidas (encomendas e envios, tokens de
              IA, atualizações da calculadora). As notificações são enviadas através do Apple Push Notification
              service (iOS) ou do Firebase Cloud Messaging da Google (Android) e contêm, por exemplo, o número da
              encomenda, o estado do envio, o saldo de tokens ou a versão do software — nunca o conteúdo dos
              exercícios ou das soluções. Eliminamos o token quando termina a sessão, elimina a conta ou quando a
              Apple ou a Google indica que deixou de ser válido. Pode desativar categorias na aplicação (Conta →
              Notificações push) e todas as notificações nas Definições do iOS ou do Android. Fundamento jurídico:
              art. 6.º, n.º 1, alínea b), do RGPD.
            </li>
            <li>
              <B>Permissões.</B> Bluetooth (no Android: «Dispositivos próximos»; no Android 11 e versões anteriores, o
              sistema exige também a permissão de localização para procurar dispositivos Bluetooth, mas a aplicação
              não lê a sua localização), acesso à internet, notificações (opcional; p. ex., que a calculadora está a
              enviar um exercício através do telemóvel) e execução em segundo plano (para que a calculadora possa
              enviar um exercício mesmo com a aplicação fechada; no Android é então apresentada uma notificação
              permanente). Pode revogar estas permissões a qualquer momento nas definições do telemóvel; a calculadora
              continua a funcionar por Wi-Fi.
            </li>
          </UL>
          <P>
            A aplicação é descarregada da App Store (Apple) ou do Google Play (Google); os operadores das lojas tratam
            os dados relacionados com a descarga e a atualização da aplicação como responsáveis distintos, segundo as
            suas próprias regras. Fundamento jurídico: artigo 6.º, n.º 1, alínea b), do RGPD (serviço que solicita) e,
            quanto às estatísticas e à prevenção de abusos, artigo 6.º, n.º 1, alínea f), do RGPD (interesse
            legítimo).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Finalidade e fundamento jurídico", title: "Finalidade", accent: "do tratamento",
      body: (
        <>
          <P>Panorâmica das finalidades do tratamento e dos respetivos fundamentos jurídicos previstos no RGPD.</P>
          <BasisTable
            head={["Finalidade do tratamento", "Fundamento jurídico (RGPD)"]}
            rows={[
              ["Execução do contrato de compra e venda, incluindo a personalização da unidade (código de IA, nome na etiqueta)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Processamento de pagamentos (Przelewy24, Stripe)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Gestão da conta, início de sessão (incluindo com o Google), notas e testes", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Prestação do serviço AI Chat no painel", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Resolução de exercícios com a calculadora KalkMate (envio da fotografia ou do texto do exercício ao modelo de IA, histórico de exercícios e fotografias no painel de cliente)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Aplicação móvel KalkMate: reencaminhamento de exercícios cifrados através do telemóvel, definições, notas e atualizações da calculadora", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Forma de envio do exercício (Wi-Fi / telemóvel, versão da aplicação): estatísticas, diagnóstico, limites de pedidos", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Conservação e consulta das fotografias de exercícios para diagnosticar erros, tratar pedidos e prevenir abusos", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Limitação da mudança de conta da calculadora (identificador da última conta, data da mudança) para evitar que os limites sejam contornados", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Ajuda remota na calculadora (a seu pedido)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Chat com o assistente de IA no sítio web (conversa, e-mail, resposta por e-mail)", "Artigo 6.º, n.º 1, alínea b), do RGPD (serviço prestado a seu pedido)"],
              ["Análise das conversas do chat para melhorar o apoio e o assistente", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Associação do percurso da visita e da gravação do Clarity à conversa", "Artigo 6.º, n.º 1, alínea a), do RGPD (consentimento para cookies analíticos)"],
              ["Envio dos produtos, incluindo envios internacionais e desalfandegamento", "Artigo 6.º, n.º 1, alíneas b) e c), do RGPD"],
              ["Declaração, exercício e defesa de direitos num processo judicial", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Tratamento de reclamações e correspondência, incluindo rascunhos de resposta preparados com IA", "Artigo 6.º, n.º 1, alíneas b), c) e f), do RGPD"],
              ["Emissão de faturas e recibos, manutenção da contabilidade", "Artigo 6.º, n.º 1, alínea c), do RGPD (obrigação jurídica)"],
              ["Programa de parceiros (código, comissões, pagamentos)", "Artigo 6.º, n.º 1, alíneas b) e c), do RGPD"],
              ["Newsletter e informações comerciais por e-mail", "Artigo 6.º, n.º 1, alínea a), do RGPD (consentimento) em conjugação com o artigo 398.º da Lei polaca das comunicações eletrónicas"],
              ["Conservação das provas do consentimento de marketing e da lista de endereços que cancelaram a subscrição", "Artigo 6.º, n.º 1, alíneas c) e f), do RGPD (responsabilidade)"],
              ["Lembrete de uma encomenda não paga (Przelewy24)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Um único lembrete de um pagamento com cartão não concluído (Stripe), sem desconto", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo; possibilidade de cancelamento)"],
              ["Lembrete de pagamento não concluído com código de desconto pessoal, série de boas-vindas, campanhas sazonais, convite para «Recomende a um amigo»", "Artigo 6.º, n.º 1, alínea a), do RGPD (consentimento) em conjugação com o artigo 398.º da Lei polaca das comunicações eletrónicas"],
              ["Código de desconto pessoal associado a um endereço de e-mail (verificação no pagamento)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Mensagens de serviço automáticas (envio, sugestões após a compra, saldo baixo de tokens, mensagens para parceiros)", "Artigo 6.º, n.º 1, alíneas b) e f), do RGPD"],
              ["Registo de mensagens automáticas (proteção contra duplicados, responsabilidade quanto aos consentimentos)", "Artigo 6.º, n.º 1, alíneas c) e f), do RGPD"],
              ["Aviso de disponibilidade", "Artigo 6.º, n.º 1, alínea b), do RGPD (serviço prestado a seu pedido)"],
              ["Cartão-oferta (comprador e destinatário)", "Artigo 6.º, n.º 1, alínea b), do RGPD; dados do destinatário: artigo 6.º, n.º 1, alínea f), do RGPD (entrega do cartão)"],
              ["Programa «Recomende a um amigo» (código, desconto, recompensa em tokens)", "Artigo 6.º, n.º 1, alínea b), do RGPD"],
              ["Pedido de avaliação após a entrega", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Publicação de uma opinião com assinatura", "Artigo 6.º, n.º 1, alínea a), do RGPD (consentimento)"],
              ["Estatísticas de visitas sem cookies (hash do IP, página, origem do tráfego)", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Determinação da origem da encomenda com base nas estatísticas de visitas", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
              ["Memorização da origem do tráfego no navegador (km-attr) e Microsoft Clarity", "Artigo 6.º, n.º 1, alínea a), do RGPD (consentimento para cookies analíticos)"],
              ["Análise anónima de compras (funil)", "Dados anónimos: o RGPD não se aplica"],
              ["Cópias de segurança, segurança, limitação de pedidos, prevenção de abusos", "Artigo 6.º, n.º 1, alínea f), do RGPD (interesse legítimo)"],
            ]}
          />
          <Gap>
            <P>
              O fornecimento dos dados é voluntário, mas necessário para celebrar e executar o contrato (p. ex., não podemos
              enviar uma encomenda sem um endereço de entrega). O fornecimento de dados para a newsletter e as opiniões é
              totalmente voluntário.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Prazo de conservação", title: "Prazo", accent: "de conservação",
      body: (
        <>
          <P>
            Conservamos os dados pessoais durante os prazos exigidos por lei ou durante o tempo necessário para cumprir as
            finalidades do tratamento:
          </P>
          <ULWide>
            <li><B>Dados de transações, faturas e recibos:</B> 5 anos a contar do final do ano civil em que surgiu a obrigação fiscal.</li>
            <li><B>Dados relativos ao contrato:</B> durante a vigência do contrato e durante o período exigido por lei (p. ex., 6 anos tendo em conta a prescrição dos direitos).</li>
            <li><B>Origem da encomenda:</B> juntamente com os dados da encomenda.</li>
            <li><B>Conta, notas, testes:</B> até à eliminação da conta (pode fazê-lo por si próprio no painel). As encomendas são então conservadas sem associação à conta, na medida exigida por lei.</li>
            <li><B>Dados relacionados com os tokens de IA</B> (saldo, compras de pacotes, códigos ativados)<B>:</B> enquanto a conta existir e durante 3 anos após a sua eliminação.</li>
            <li><B>Histórico do AI Chat:</B> até o utilizador eliminar a conversa ou a conta.</li>
            <li><B>Fotografias de exercícios da calculadora:</B> 180 dias a contar da data em que a fotografia foi tirada; depois são apagadas automaticamente; antes, com a eliminação da conta ou a seu pedido.</li>
            <li><B>Forma de envio do exercício</B> (Wi-Fi / telemóvel, versão da aplicação)<B>:</B> juntamente com o histórico de exercícios; a última forma de ligação da calculadora, juntamente com os dados da calculadora.</li>
            <li><B>Histórico de exercícios e soluções da calculadora</B> (texto introduzido do exercício, solução, data)<B>:</B> enquanto a conta existir; é apagado juntamente com a conta ou antes, a seu pedido.</li>
            <li><B>Associação da calculadora a uma conta:</B> identificador da última conta — 30 dias após a desassociação da calculadora (apagado de imediato com a eliminação da conta); data da última mudança de conta — 30 dias a contar da mudança.</li>
            <li><B>Estatísticas de visitas</B> (hash do IP, navegador, páginas, origem do tráfego)<B>:</B> 180 dias; depois são apagadas automaticamente.</li>
            <li><B>Análise anónima de compras:</B> 395 dias (13 meses); depois é apagada automaticamente.</li>
            <li><B>Microsoft Clarity</B> (apenas mediante consentimento)<B>:</B> de acordo com as regras da Microsoft: gravações de sessões, em regra, até 30 dias; dados agregados, até 13 meses.</li>
            <li><B>Newsletter:</B> até à retirada do consentimento. As provas do consentimento e da sua retirada são conservadas durante o prazo de prescrição dos direitos (até 6 anos) ou até à eliminação da conta; o endereço que cancelou a subscrição da newsletter ou dos lembretes permanece na lista de cancelamentos para que não voltemos a escrever-lhe.</li>
            <li><B>Pagamentos com cartão não concluídos:</B> 30 dias.</li>
            <li><B>Registo de mensagens automáticas:</B> 24 meses a contar do envio; depois é apagado automaticamente.</li>
            <li><B>Códigos de desconto pessoais associados a um endereço de e-mail:</B> o endereço é desassociado automaticamente do código 24 meses após a sua expiração; um código utilizado numa encomenda permanece nos dados da encomenda.</li>
            <li><B>Inscrições em «Avise-me quando estiver disponível»:</B> até ao envio do aviso, no máximo 180 dias.</li>
            <li><B>Subscrições da newsletter não confirmadas:</B> até à expiração da ligação de confirmação (7 dias); depois são apagadas automaticamente (o mais tardar no dia seguinte).</li>
            <li><B>Cartões-oferta:</B> como os dados de transações: 5 anos a contar do final do ano civil em que o cartão foi pago.</li>
            <li><B>Programa «Recomende a um amigo»:</B> enquanto existir a conta de quem recomenda; os dados da recompensa (tokens), como os dados relacionados com os tokens de IA.</li>
            <li><B>Opiniões:</B> a opinião publicada, até à sua remoção a seu pedido (ou por nós); os restantes dados do pedido de avaliação, juntamente com os dados da encomenda.</li>
            <li><B>Conversas do chat do sítio web</B> (e-mail, conteúdo, percurso da visita)<B>:</B> 12 meses a contar da última mensagem da conversa; depois são apagadas automaticamente; antes, a seu pedido.</li>
            <li><B>Correspondência por e-mail:</B> durante o tempo necessário para tratar o assunto e, depois, até à prescrição de eventuais direitos.</li>
            <li><B>Programa de parceiros:</B> durante a participação; dados dos pagamentos, 5 anos a contar do final do ano fiscal.</li>
            <li><B>Cópias de segurança da base de dados:</B> cópias no servidor, 30 dias (sempre, pelo menos, as 7 mais recentes); cópias fora do servidor (num servidor privado próprio do Responsável pelo tratamento na Polónia), 90 dias. Os dados apagados da base de dados desaparecem das cópias à medida que estas são substituídas.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Partilha de dados", title: "Destinatários", accent: "",
      body: (
        <>
          <P>Os dados pessoais podem ser partilhados com as seguintes categorias de destinatários:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań, Polónia – operador de pagamentos BLIK, transferências e cartões.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irlanda) – operador de pagamentos com cartão e outros métodos nas encomendas internacionais e nos pacotes de tokens de IA. Se escolher o pagamento diferido <B>Klarna</B>, a Klarna trata os seus dados como responsável independente (incluindo para avaliação da solvabilidade).</li>
            <li><B>InPost</B> – entrega em cacifos automáticos Paczkomat; o mapa de seleção de cacifos (InPost Geowidget) é carregado a partir dos servidores da InPost apenas quando o abre no formulário de encomenda.</li>
            <li><B>Intermediários de envio e transportadoras</B> – Base Courier (antiga BLPaczka) e Furgonetka (reserva de envios) e as transportadoras que entregam a encomenda (InPost, DPD, UPS, GLS e outras indicadas no aviso de envio); nos envios para fora da UE, também os agentes e as autoridades aduaneiras do país de destino.</li>
            <li><B>Fornecedor de alojamento de e-mail</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Polónia (KRS 0000939910, NIP 9721323212) (envio de e-mails transacionais e da newsletter, caixa de correio kontakt@kalkmate.pl).</li>
            <li><B>Fornecedor do servidor (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Polónia (KRS 0000220286, NIP 8992520556), centro de dados em Milão (Itália, UE) (armazenamento da base de dados, das fotografias de exercícios e dos ficheiros do Serviço).</li>
            <li><B>OpenRouter, Inc.</B> (EUA) – intermediário no acesso a modelos de IA; recebe as mensagens do AI Chat do painel e as fotografias e os textos de exercícios enviados a partir da calculadora KalkMate (ponto 3.7) e, como alternativa, as mensagens do chat do sítio web. Não lhe transmitimos o seu endereço de e-mail.</li>
            <li><B>Fornecedores de modelos de IA</B> (através da OpenRouter) – por predefinição, a Google (Gemini); se tiver sido escolhido outro modelo no painel de cliente, o respetivo fornecedor (atualmente estão disponíveis, entre outros, modelos da Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI e Perplexity) ou a entidade que disponibiliza esse modelo por conta da OpenRouter. Recebem o conteúdo do pedido, incluindo a fotografia ou o texto do exercício da calculadora, apenas para gerar a resposta; desativámos nas definições da OpenRouter a utilização dos pedidos para treino de modelos, e os modelos DeepSeek e Qwen são servidos por fornecedores escolhidos pela OpenRouter, e não pelos seus criadores chineses.</li>
            <li><B>Anthropic, PBC</B> (EUA) – modelo de IA Claude: respostas no chat do sítio web (ponto 3.6), rascunhos de resposta à correspondência (ponto 3.13) e tradução dos conteúdos da newsletter.</li>
            <li><B>Google</B> – início de sessão com uma conta Google (se o escolher), a janela «Avaliações de Clientes do Google» após uma compra (ponto 3.5) e a entrega de notificações push no Android — Firebase Cloud Messaging (se as ativar, ponto 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – ferramenta de análise (mapas de calor, gravações de sessões) utilizada apenas após o consentimento para cookies analíticos; ver secção 9.</li>
            <li><B>Fornecedor do software de contabilidade</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varsóvia, Polónia (KRS 0000424600, NIP 5222885734) — sistema de contabilidade online (contabilidade, dados de faturas).</li>
            <li><B>Entidades autorizadas por lei</B> – autoridades públicas, incluindo as autoridades tributárias e aduaneiras, e tribunais (quando exigido por lei).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              As entidades que tratam dados por nossa conta fazem-no com base em contratos de subcontratação do tratamento e
              estão obrigadas a manter a confidencialidade dos dados e a aplicar medidas de segurança adequadas. Os operadores de
              pagamento, as transportadoras, a Google (no caso do inquérito), a Klarna e as autoridades públicas podem ser
              responsáveis independentes; nesse caso, tratam os dados de acordo com as suas próprias regras. Não vendemos dados pessoais.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Transferências para fora do EEE", title: "Transferências", accent: "para fora do EEE",
      body: (
        <>
          <P>
            Alguns destinatários (entre os quais a OpenRouter, a Anthropic, os fornecedores de modelos de IA, a Google, a
            Microsoft e as empresas norte-americanas do grupo Stripe) podem tratar dados fora do Espaço Económico Europeu (EEE),
            em especial nos EUA. Nesses casos:
          </P>
          <UL>
            <li>a transferência baseia-se numa decisão de adequação da Comissão Europeia (para as entidades certificadas no âmbito do EU-US Data Privacy Framework) ou em cláusulas contratuais-tipo aprovadas pela Comissão Europeia,</li>
            <li>quando uma encomenda é enviada para um país fora do EEE, transmitimos os dados do destinatário à transportadora e às autoridades aduaneiras desse país por ser necessário para a execução do contrato (artigo 49.º, n.º 1, alínea b), do RGPD).</li>
          </UL>
          <Gap>
            <P>Pode obter uma cópia das garantias aplicadas escrevendo para <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Direitos dos utilizadores", title: "Direitos", accent: "dos utilizadores",
      body: (
        <>
          <P>Nos termos do RGPD, tem os seguintes direitos:</P>

          <SubH>8.1. Acesso aos dados — artigo 15.º do RGPD</SubH>
          <P>
            Tem o direito de obter a confirmação de que os seus dados pessoais são ou não objeto de tratamento e, se for o caso,
            de aceder a esses dados e de obter uma cópia dos mesmos.
          </P>

          <SubH>8.2. Retificação — artigo 16.º do RGPD</SubH>
          <P>Tem o direito de solicitar a retificação, sem demora injustificada, dos dados inexatos ou que os dados incompletos sejam completados.</P>

          <SubH>8.3. Apagamento («direito a ser esquecido») — artigo 17.º do RGPD</SubH>
          <P>
            Em determinados casos, tem o direito de solicitar o apagamento dos seus dados pessoais. Pode eliminar a sua conta por
            si próprio no painel de cliente: nesse caso, apagamos a conta, as notas, os testes, as conversas do AI Chat, o
            histórico de exercícios e as fotografias da calculadora, bem como os consentimentos; as encomendas são conservadas na
            medida exigida por lei.
          </P>

          <SubH>8.4. Limitação do tratamento — artigo 18.º do RGPD</SubH>
          <P>Em determinadas situações, pode solicitar a limitação do tratamento dos seus dados.</P>

          <SubH>8.5. Portabilidade dos dados — artigo 20.º do RGPD</SubH>
          <P>
            Tem o direito de receber os seus dados num formato estruturado, de uso corrente e de leitura automática, e de os
            transmitir a outro responsável pelo tratamento.
          </P>

          <SubH>8.6. Oposição — artigo 21.º do RGPD</SubH>
          <P>
            Tem o direito de se opor ao tratamento para fins de marketing ou com base no interesse legítimo (p. ex., estatísticas
            de visitas, determinação da origem da encomenda, lembretes de pagamento, pedidos de avaliação, mensagens de serviço
            automáticas). Pode cancelar a receção dos lembretes de pagamento e dos pedidos de avaliação através da ligação
            incluída na mensagem.
          </P>

          <SubH>8.7. Retirada do consentimento — artigo 7.º, n.º 3, do RGPD</SubH>
          <P>
            Se o tratamento se basear no consentimento, pode retirá-lo a qualquer momento (newsletter: ligação «cancelar
            subscrição» ou painel de cliente; cookies analíticos: secção 9; publicação de uma opinião: por e-mail). A retirada não
            compromete a licitude do tratamento efetuado antes dela.
          </P>

          <SubH>8.8. Reclamação junto da autoridade de controlo — artigo 77.º do RGPD</SubH>
          <P>
            Tem o direito de apresentar reclamação ao Presidente do Serviço de Proteção de Dados Pessoais (PUODO) na Polónia ou à
            autoridade de controlo do seu país de residência se considerar que o tratamento dos seus dados viola o RGPD.
          </P>
          <InfoBox title="PUODO · contacto">
            ul. Stawki 2, 00-193 Warszawa, Polónia<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Para exercer os direitos acima referidos, contacte-nos por e-mail ou através do formulário de contacto.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. O que são cookies e o armazenamento do navegador</SubH>
          <P>
            Os cookies são pequenos ficheiros de texto guardados no dispositivo do utilizador durante a visita a um sítio web. O
            armazenamento do navegador (localStorage, sessionStorage) funciona de forma semelhante; abaixo descrevemos ambos em conjunto.
          </P>

          <SubH>9.2. Categorias e consentimento</SubH>
          <ULWide>
            <li><B>Necessários</B> — indispensáveis para as funcionalidades que solicita (início de sessão, carrinho, formulário de encomenda, pagamento, chat, memorização da sua escolha no banner). Não requerem consentimento.</li>
            <li><B>Analíticos</B> — Microsoft Clarity (mapas de calor, gravações de sessões), memorização da origem do tráfego e percurso da visita associado a uma conversa do chat. Utilizamo-los <B>apenas depois de clicar em «Aceitar todos»</B> no banner de consentimento.</li>
          </ULWide>
          <P>
            Não utilizamos cookies publicitários nem píxeis de redes de publicidade. As estatísticas de visitas (ponto 3.2) e a
            análise anónima de compras (ponto 3.3) funcionam sem cookies e sem guardar nada no seu dispositivo.
          </P>

          <SubH>9.3. Lista de cookies e chaves do armazenamento do navegador</SubH>
          <DataTable
            head={["Nome", "Tipo", "Finalidade", "Duração", "Categoria"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "a sua escolha no banner de consentimento (versão, escolha, data)", "até ser alterada", "necessário"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "sessão do utilizador com sessão iniciada", "30 dias", "necessário"],
              ["next-auth.csrf-token, next-auth.callback-url (também com o prefixo __Host- / __Secure-)", "cookie", "proteção CSRF do início de sessão, regresso após o início de sessão", "sessão do navegador", "necessário"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "proteção do início de sessão com o Google", "até 15 min", "necessário"],
              ["km_post_auth_redirect", "localStorage", "regresso à página certa após o registo ou a confirmação do e-mail", "24 h", "necessário"],
              ["km_cart", "localStorage", "conteúdo do carrinho", "até o carrinho ser esvaziado", "necessário"],
              ["km_checkout_ctx", "sessionStorage", "país e e-mail do formulário durante o redirecionamento para o pagamento", "até ao fecho do separador", "necessário"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "prevenção de fraude nos pagamentos com cartão — definidos pela Stripe após abrir o formulário de encomenda (ou após o consentimento analítico, quando é apresentada a mensagem de pagamento Klarna)", "1 ano / 30 min", "necessário"],
              ["km_ref", "localStorage", "código de parceiro proveniente de uma ligação de recomendação para que o desconto seja aplicado na encomenda", "30 dias", "necessário (a seu pedido: visita através de uma ligação com código)"],
              ["kalkmate-panel-lang", "localStorage", "língua do painel de cliente", "até ser alterada", "necessário"],
              ["km-support-chat", "localStorage", "identificador da sua conversa no chat (continuação após recarregar)", "até clicar em «Terminar»", "necessário"],
              ["km-support-journey", "sessionStorage", "percurso da visita associado à conversa do chat (ponto 3.6)", "até ao fecho do separador", "analítico (consentimento)"],
              ["km-attr", "localStorage", "primeira e última origem do tráfego, enviadas com a encomenda (ponto 3.4)", "90 dias", "analítico (consentimento)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "reconhecimento de utilizadores que regressam, gravações de sessões, mapas de calor", "da sessão a 1 ano (segundo a Microsoft)", "analítico (consentimento)"],
            ]}
          />
          <P>
            A janela «Avaliações de Clientes do Google» após uma compra (ponto 3.5) carrega um script do Google, que pode definir
            os seus próprios cookies do Google de acordo com a política do Google. O painel de administração (apenas para o
            pessoal) utiliza um cookie de sessão separado.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            O Microsoft Clarity é carregado apenas após o consentimento para cookies analíticos no banner de consentimento
            («Aceitar todos»). Não gravamos o painel de cliente, as páginas de início de sessão e de registo, a associação da
            calculadora nem o formulário de opinião, e a gravação é interrompida quando o endereço da página contém tokens ou
            dados de pagamento. Os dados são tratados pela Microsoft Corporation em conformidade com a{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">política de privacidade do Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Alteração da sua decisão e gestão de cookies</SubH>
          <P>
            Pode alterar ou retirar o consentimento a qualquer momento através da ligação «Definições de cookies» no rodapé de
            cada página: o banner de consentimento volta a aparecer; após escolher «Só essenciais», apagamos os cookies
            analíticos e os dados guardados no seu navegador, e as ferramentas de análise deixam de funcionar. Pode também
            bloquear os cookies nas definições do navegador; contudo, a desativação dos cookies necessários pode impedir o início
            de sessão, a utilização do carrinho ou a realização de uma encomenda.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Segurança dos dados", title: "Segurança", accent: "",
      body: (
        <>
          <P>Aplicamos medidas técnicas e organizativas adequadas para proteger os dados pessoais contra:</P>
          <UL>
            <li>o acesso não autorizado,</li>
            <li>a perda,</li>
            <li>a destruição,</li>
            <li>a alteração não autorizada,</li>
            <li>a divulgação não autorizada.</li>
          </UL>
          <Gap size={5}>
            <P>Em especial, utilizamos:</P>
          </Gap>
          <UL>
            <li>cifragem SSL/TLS (HTTPS), também entre a calculadora e o servidor,</li>
            <li>ligação Bluetooth cifrada com a aplicação móvel, disponível apenas para telemóveis emparelhados com o código apresentado no ecrã da calculadora; os exercícios enviados através do telemóvel são cifrados em todo o percurso entre a calculadora e o servidor (ponto 3.19),</li>
            <li>armazenamento seguro das palavras-passe (bcrypt com salt),</li>
            <li>proteção das sessões dos utilizadores (cookies HttpOnly e Secure),</li>
            <li>pseudonimização dos endereços IP nas estatísticas (hash com chave secreta),</li>
            <li>acesso aos dados restrito às pessoas autorizadas, com autenticação de dois fatores no painel de administração,</li>
            <li>limites de pedidos e proteção contra bots,</li>
            <li>atualizações regulares do software e do sistema,</li>
            <li>monitorização da segurança da infraestrutura,</li>
            <li>cópias de segurança diárias da base de dados, com acesso restrito ao Responsável pelo tratamento.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatização e definição de perfis", title: "Automatização", accent: "",
      body: (
        <>
          <P>
            O Serviço não utiliza decisões automatizadas, incluindo a definição de perfis, que produzam efeitos jurídicos para os
            Utilizadores ou que os afetem significativamente de forma similar.
          </P>
          <Gap>
            <P>
              O AI Chat no painel, a resolução de exercícios a partir da calculadora e o assistente do chat do sítio web são
              ferramentas de apoio que respondem às questões dos utilizadores, mas não tomam decisões automatizadas com efeitos
              jurídicos. O percurso da visita associado a uma conversa (apenas mediante consentimento) serve exclusivamente para
              adequar a resposta e melhorar o sítio web. A origem da encomenda e as estatísticas de visitas são utilizadas apenas
              para avaliar os canais de venda: não criamos com elas perfis de clientes nem direcionamos anúncios. Informamos na
              janela do chat de que está a conversar com uma IA.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Dados de menores", title: "Dados", accent: "de menores",
      body: (
        <>
          <P>
            O Serviço KalkMate.pl pode ser utilizado por menores (alunos do ensino secundário). Se o utilizador tiver menos de
            18 anos, a compra da calculadora e a utilização do AI Chat requerem o consentimento dos pais ou do representante legal.
          </P>
          <Gap>
            <P>
              Não recolhemos conscientemente dados pessoais de crianças com menos de 13 anos sem o consentimento dos
              pais/representantes legais. Uma pessoa com menos de 16 anos só pode consentir na newsletter, na publicação de uma
              opinião ou nos cookies analíticos com o consentimento dos pais ou do representante legal.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Alterações da política", title: "Alterações", accent: "da política",
      body: (
        <>
          <P>
            A Política de privacidade pode ser alterada em virtude da evolução tecnológica, de alterações legislativas ou de
            alterações na atividade do Serviço.
          </P>
          <Gap>
            <P>Informaremos os Utilizadores de quaisquer alterações significativas através de:</P>
          </Gap>
          <UL>
            <li>um aviso na página inicial do Serviço,</li>
            <li>uma mensagem de e-mail (para utilizadores registados).</li>
          </UL>
          <Gap>
            <P>
              A versão atual da Política de privacidade está sempre disponível em:{" "}
              <A href="/pt/polityka-prywatnosci">kalkmate.pl/pt/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Histórico de alterações</SubH>
          <UL>
            <li><B>2026-12-22</B> — notificações push no Android através do Firebase Cloud Messaging da Google (ponto 3.19, secção 6); limitação da mudança de conta da calculadora: identificador da última conta e data da mudança (ponto 3.7, secções 4 e 5).</li>
            <li><B>2026-12-21</B> — aplicação móvel KalkMate: Bluetooth, «Internet através do telemóvel», atualizações através do telemóvel, permissões, conta KalkMate na aplicação iOS com «Iniciar sessão com a Apple» e eliminação da conta (ponto 3.19, secções 4, 5 e 10).</li>
            <li><B>2026-12-19</B> — mensagens automáticas (de serviço e de marketing) e registo de envios (ponto 3.15), lembrete de pagamento não concluído com código de 5% para quem deu consentimento (ponto 3.10), formulário de subscrição da newsletter e material «30 problemas da matura» (ponto 3.9), aviso de disponibilidade (ponto 3.16), cartões-oferta (ponto 3.17), programa «Recomende a um amigo» (ponto 3.18); novos prazos de conservação (secção 5).</li>
            <li><B>2026-12-14</B> — estatísticas de visitas sem cookies, análise anónima de compras, origem da encomenda, newsletter e consentimento de marketing, lembretes de pagamento, pedidos de avaliação, Avaliações de Clientes do Google, Anthropic (Claude), transportadoras e alfândega, ajuda remota, lista de cookies e do armazenamento do navegador; correção dos dados dos fornecedores (e-mail, base de dados).</li>
            <li><B>2026-12-02</B> — fotografias de exercícios da calculadora.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Contacto", title: "Contacto", accent: "",
      body: (
        <>
          <P>Quaisquer questões relativas ao tratamento de dados pessoais e ao exercício dos seus direitos devem ser dirigidas para:</P>
          <UL>
            <li>E-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefone: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/pt/pomoc#kontakt">Formulário de contacto</A>{" "}disponível no sítio web.</li>
          </UL>
          <Gap size={5}>
            <P>Respondemos sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do pedido (artigo 12.º, n.º 3, do RGPD).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Obrigado pela sua confiança e por utilizar o KalkMate.pl. Atribuímos especial importância à proteção da sua privacidade
      e à segurança dos seus dados pessoais.
    </>
  ),
  footerNote: "Última atualização · 2026-12-22 (notificações push no Android)",
  otherDocLabel: "→ Termos e condições",
  homeLabel: "← Página inicial",
};

export default doc;
