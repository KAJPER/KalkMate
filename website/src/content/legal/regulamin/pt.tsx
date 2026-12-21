import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie portugalskie (pt_PT) pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Termos e condições: encomendas, devoluções e garantia | KalkMate",
  metaDescription:
    "Termos e condições da loja KalkMate: encomendas, pagamentos (Przelewy24, cartão), envio (InPost grátis na Polónia), direito de livre resolução e a exceção para o dispositivo personalizado, 24 meses de garantia e chat com assistente de IA.",
  badge: "Em conformidade com a Lei polaca dos direitos do consumidor",
  dateLabel: "Em vigor desde · 2026-12-21",
  eyebrow: "[ termos ] · 15 secções",
  h1: "Termos e condições",
  h1Accent: "da loja",
  intro: "Regras relativas a encomendas, pagamentos, entregas, devoluções e reclamações na loja online kalkmate.pl.",
  bindingNote: (
    <>
      A presente tradução é disponibilizada apenas para sua conveniência. A versão juridicamente vinculativa
      é a polaca: em caso de divergência, prevalece a <A href="/regulamin">versão polaca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposições gerais", title: "Disposições", accent: "gerais",
      body: (
        <>
          <P>
            Os presentes termos e condições estabelecem as regras de venda de produtos na loja online
            disponível em kalkmate.pl, gerida por <B>Kacper Popko</B>,{" "}
            que exerce atividade empresarial sob a firma <B>KAJPA Kacper Popko</B>,
            doravante designado «Vendedor».
          </P>
          <CompanyBox
            rows={[
              { label: "NIF polaco (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Sede", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Encomendas", title: "Encomendas", accent: "",
      body: (
        <OL>
          <li>As encomendas são aceites através do sítio web kalkmate.pl 24 horas por dia, 7 dias por semana.</li>
          <li>A realização de uma encomenda implica a aceitação dos presentes termos e condições.</li>
          <li>Após a realização da encomenda, o Comprador recebe uma confirmação no endereço de e-mail indicado.</li>
          <li>O Vendedor reserva-se o direito de recusar a execução de uma encomenda em casos justificados.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Preços e pagamentos", title: "Preços", accent: "e pagamentos",
      body: (
        <OL>
          <li>Todos os preços indicados no sítio web são preços brutos (com IVA incluído).</li>
          <li>Os pagamentos são processados através do serviço Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Métodos de pagamento disponíveis: cartão de pagamento, BLIK, transferência bancária e outros métodos disponíveis no serviço Przelewy24.</li>
          <li>
            Os pagamentos de encomendas internacionais (em EUR) e de pacotes de tokens de IA podem ser processados através da
            Stripe (Stripe Payments Europe Ltd., Irlanda), com cartão de pagamento ou outro método indicado no formulário de
            pagamento (p. ex., Klarna). No caso do pagamento diferido Klarna, aplicam-se também as condições da Klarna.
          </li>
          <li>
            A encomenda com pagamento por BLIK ou transferência que não seja paga no prazo de 30 dias a contar da sua
            realização é cancelada automaticamente. Antes disso, o Vendedor pode enviar um único lembrete de pagamento (ver §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Execução e entrega", title: "Execução", accent: "e entrega",
      body: (
        <OL>
          <li>O produto KalkMate é fabricado por encomenda, como produção própria do Vendedor.</li>
          <li>O prazo de execução é de até 4 semanas a contar do registo do pagamento. O prazo de execução habitual é de 1–2 semanas.</li>
          <li>A entrega na Polónia é efetuada através da InPost (cacifo automático Paczkomat). Custo de envio na Polónia: 0 PLN.</li>
          <li>Envio para o estrangeiro (países da UE): 20 EUR. Envio para fora da UE: 35 EUR. As remessas internacionais são entregues no endereço indicado por uma transportadora escolhida pelo Vendedor (p. ex., DPD, UPS, GLS).</li>
          <li>
            As remessas para países fora da União Europeia estão sujeitas a desalfandegamento no país do destinatário. O
            Vendedor fornece à transportadora e às autoridades aduaneiras os dados e documentos necessários ao desalfandegamento.
            O preço do produto e os custos de envio não incluem os encargos de importação do país do destinatário. Os direitos
            aduaneiros, os impostos de importação (p. ex., o IVA na importação) e as taxas da transportadora ou de
            desalfandegamento ficam a cargo do Comprador; o seu montante e os limiares de isenção dependem da legislação do país
            do destinatário e são cobrados pela transportadora ou pela alfândega no momento da entrega. Antes da compra, o
            Comprador pode pedir ao Vendedor uma estimativa dos encargos para o seu país.
          </li>
          <li>O Comprador recebe o número de seguimento da remessa após a sua expedição.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Direito de livre resolução", title: "Direito", accent: "de livre resolução",
      body: (
        <>
          <P>
            O Consumidor tem o direito de resolver o contrato celebrado à distância no prazo de 14 dias
            de calendário, sem necessidade de indicar o motivo, sem prejuízo da exceção descrita abaixo.
          </P>
          <Callout title="Exceção — dispositivo personalizado por encomenda">
            <CalloutP>
              Cada unidade do dispositivo KalkMate é personalizada individualmente a pedido do
              Consumidor antes do envio: (a) é carregado o código de desbloqueio das funções de IA
              escolhido pelo Consumidor no formulário de encomenda e (b) é impresso na etiqueta da respetiva
              unidade o nome/alcunha indicado pelo Consumidor. Nos termos do{" "}
              <B>artigo 38.º, ponto 3, da Lei polaca dos direitos do consumidor, de 30 de maio de 2014</B>,
              o direito de livre resolução não se aplica a bens produzidos segundo as especificações do
              consumidor ou destinados a satisfazer as suas necessidades individualizadas. Esta informação,
              bem como o requisito de prestar um consentimento separado, são apresentados ao Consumidor
              antes da celebração do contrato, no formulário de encomenda.
            </CalloutP>
            <CalloutP className="mt-3">
              Esta exceção <B>não se aplica</B> à compra de pacotes
              (carregamentos) de tokens de IA, relativamente aos quais o direito de livre resolução se rege pelas regras gerais.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Os números seguintes referem-se aos casos em que existe direito de livre resolução
              (ou seja, compras que não sejam o dispositivo KalkMate personalizado):
            </P>
          </div>
          <OL>
            <li>O prazo de livre resolução expira 14 dias após o dia em que o Consumidor adquiriu a posse do bem.</li>
            <li>Para exercer o direito de livre resolução, o Consumidor deve informar o Vendedor da sua decisão por e-mail para o endereço: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              A devolução da mercadoria deve ser efetuada para o endereço: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              O reembolso do pagamento é efetuado no prazo de até 14 dias a contar da data de receção da mercadoria devolvida.
              Se o Consumidor tiver solicitado expressamente o início da prestação do serviço (p. ex., soluções de IA)
              antes do termo do prazo de livre resolução, o Vendedor tem o direito de deduzir do montante a reembolsar
              a remuneração pelos serviços efetivamente prestados até ao momento da resolução (artigo 35.º da Lei polaca
              dos direitos do consumidor) e, no caso de um bem devolvido que apresente sinais de utilização que excedam
              o necessário para verificar a natureza e o funcionamento do bem, também o montante correspondente
              à diminuição do seu valor (artigo 34.º, n.º 4, da Lei polaca dos direitos do consumidor).
            </li>
            <li>O direito de reclamação ao abrigo da garantia legal (rękojmia) e da garantia comercial (§6) existe independentemente das disposições anteriores e não é por elas limitado.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reclamações e garantia", title: "Reclamações", accent: "e garantia",
      body: (
        <OL>
          <li>Os produtos estão abrangidos por uma garantia do Vendedor pelo período de 24 meses a contar da data de compra.</li>
          <li>As reclamações devem ser apresentadas por e-mail para o endereço: <B>kontakt@kalkmate.pl</B>, indicando o número da encomenda e a descrição da avaria.</li>
          <li>O Vendedor analisa as reclamações no prazo de até 14 dias de calendário.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Proteção de dados pessoais", title: "Proteção", accent: "de dados",
      body: (
        <OL>
          <li>O responsável pelo tratamento dos dados pessoais é o Vendedor.</li>
          <li>
            Os dados pessoais são tratados para executar as encomendas e prestar os serviços (conta, chat, funções de IA,
            programa de parceiros) e, na medida descrita na Política de privacidade, também para fins estatísticos e
            contabilísticos e, mediante consentimento, para fins de marketing. Entre os destinatários contam-se os operadores
            de pagamento, as empresas de transporte, os fornecedores de alojamento e de e-mail e os fornecedores de modelos de
            IA; a lista completa consta da <A href="/pt/polityka-prywatnosci#sek-3">Política de privacidade</A>.
          </li>
          <li>O Comprador tem direito de acesso aos seus dados, de retificação ou apagamento, de limitação do tratamento, de portabilidade dos dados, de oposição e de retirar o consentimento, bem como de apresentar reclamação ao Presidente do Serviço polaco de Proteção de Dados Pessoais (UODO).</li>
          <li>
            O sítio web utiliza cookies e o armazenamento do navegador. A ferramenta de análise Microsoft Clarity (mapas de
            calor, gravações de sessões) e o registo da origem do tráfego são carregados apenas após a prestação de
            consentimento no banner de cookies. As estatísticas de visitas e a análise anónima de compras funcionam sem
            cookies. Os detalhes encontram-se na{" "}
            <A href="/pt/polityka-prywatnosci#sek-9">Política de privacidade</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat com o assistente de IA", title: "Chat", accent: "com o assistente de IA",
      body: (
        <OL>
          <li>
            No sítio web kalkmate.pl, o Vendedor disponibiliza um serviço gratuito prestado por via eletrónica:
            um chat com um assistente cujas respostas são geradas por <B>inteligência artificial (IA)</B>.
            O assistente não é uma pessoa. Responde a perguntas sobre os produtos, as encomendas e o funcionamento da calculadora.
          </li>
          <li>
            Para iniciar uma conversa são necessários: um navegador de internet com JavaScript ativado, a indicação de um
            endereço de e-mail, a confirmação de que o utilizador não é um programa automático (verificação efetuada no
            navegador) e a aceitação da presente cláusula. O contrato de prestação do serviço é celebrado no momento do
            início da conversa e cessa no momento do seu termo (botão «Terminar» ou fecho da página). O utilizador pode
            deixar de utilizar o chat a qualquer momento.
          </li>
          <li>
            As respostas do assistente têm caráter meramente informativo, podem conter erros e não constituem uma proposta
            contratual na aceção do Código Civil polaco nem uma declaração de vontade do Vendedor. Em caso de divergência,
            são vinculativos os presentes termos e condições, a descrição do produto no sítio web e as informações
            transmitidas na confirmação da encomenda. O assistente não tem acesso às encomendas nem às contas: as questões
            relativas a encomendas concretas, devoluções e reclamações devem ser dirigidas para kontakt@kalkmate.pl.
          </li>
          <li>
            O Vendedor pode responder a uma pergunta colocada no chat através de uma mensagem de e-mail para o endereço
            indicado, em especial quando o assistente não souber a resposta.
          </li>
          <li>
            É proibido enviar no chat conteúdos ilícitos, ofensivos ou que violem direitos de terceiros, bem como dados
            especialmente protegidos, palavras-passe, dados de cartões de pagamento e o código de IA da calculadora.
            O Vendedor pode bloquear uma conversa que viole estas regras e aplicar limites ao número de mensagens.
          </li>
          <li>
            O assistente pode, por iniciativa própria, oferecer ajuda apresentando uma breve mensagem junto ao botão do chat
            (p. ex., após algum tempo no sítio web ou junto à tabela de preços). Essa mensagem aparece no máximo duas vezes
            durante uma visita e não volta a aparecer depois de fechada.
          </li>
          <li>
            O conteúdo das conversas, o endereço de e-mail e as informações técnicas (a página a partir da qual a mensagem
            foi enviada, o navegador) são registados e ficam acessíveis ao Vendedor e às pessoas por ele autorizadas, para
            efeitos de resposta às perguntas e de melhoria do apoio ao cliente. Se o utilizador tiver dado consentimento aos
            cookies analíticos, são também associados à conversa o percurso da visita ao sítio web (subpáginas visitadas e
            secções vistas) e o identificador da gravação da sessão no Microsoft Clarity. Os detalhes, os fundamentos
            jurídicos e o prazo de conservação (12 meses a contar da última mensagem) são descritos na{" "}
            <A href="/pt/polityka-prywatnosci#sek-3">Política de privacidade</A>.
          </li>
          <li>
            As pessoas com menos de 16 anos podem utilizar o chat com o consentimento dos pais ou do representante legal.
          </li>
          <li>
            As reclamações relativas ao funcionamento do chat podem ser apresentadas através de kontakt@kalkmate.pl.
            O Vendedor analisa-as no prazo de 14 dias.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Programa de parceiros", title: "Programa", accent: "de parceiros",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Pode participar no programa de parceiros (doravante «Parceiro») qualquer utilizador registado do sítio web
            kalkmate.pl com endereço de e-mail confirmado. O Parceiro cria no painel de cliente um único código de parceiro
            próprio (de 4 a 16 caracteres: letras A–Z e algarismos).
          </li>
          <li>
            O Comprador que indicar um código de parceiro na encomenda obtém <B>7% de desconto</B>{" "}
            sobre o preço dos produtos. O código de parceiro não é cumulável com outros cupões de desconto (o formulário
            de encomenda aceita um único código). O Parceiro não pode utilizar o seu próprio código.
          </li>
          <li>
            Por cada encomenda paga com o código, o Parceiro recebe uma comissão calculada sobre o valor dos produtos após
            o desconto, excluindo os portes de envio. O montante da comissão depende do nível do Parceiro, determinado com
            base no número de unidades vendidas com o seu código antes da encomenda em causa:
            <TierTable
              head={["Nível", "Unidades vendidas", "Comissão"]}
              rows={[
                ["Início", "0–2", "5%"],
                ["Bronze", "3–9", "7%"],
                ["Prata", "10–24", "9%"],
                ["Ouro", "25–49", "11%"],
                ["Diamante", "a partir de 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              As comissões são liquidadas em zlótis polacos (PLN); o valor das encomendas em EUR é convertido à taxa fixa de 4,25 PLN por 1 EUR.
            </span>
          </li>
          <li>
            A comissão fica disponível 30 dias após o pagamento da encomenda. A comissão é anulada em caso de cancelamento
            da encomenda, reembolso do pagamento ou litígio relativo ao pagamento, mesmo que já tenha sido trocada ou paga;
            nesse caso, o saldo do Parceiro pode tornar-se negativo, sendo compensado com as comissões seguintes.
          </li>
          <li>
            O Parceiro pode: (a) trocar os fundos disponíveis por tokens de IA, a partir de 10 PLN, à taxa de 1 PLN = 65 000 tokens,
            de imediato; (b) levantá-los por transferência para uma conta bancária, a partir de 100 PLN, apenas se o Parceiro
            for maior de idade. O pagamento é normalmente efetuado no prazo de 7 dias úteis. Antes do pagamento, o Vendedor
            pode solicitar os dados necessários para efeitos fiscais.
          </li>
          <li>
            É proibido: enviar spam, fazer-se passar pela KalkMate ou pelo Vendedor, publicar anúncios em motores de pesquisa
            com palavras-chave que contenham a marca KalkMate, recomendar-se a si próprio e efetuar encomendas fictícias. Em caso
            de infração, o Vendedor pode desativar o código de parceiro e anular as comissões indevidas.
          </li>
          <li>
            O Vendedor pode alterar as condições do programa de parceiros com uma antecedência de 14 dias, informando desse facto no sítio web.
            As alterações não se aplicam às comissões apuradas antes da sua entrada em vigor.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-mails e newsletter", title: "Mensagens", accent: "de e-mail",
      body: (
        <OL>
          <li>
            Em relação com uma encomenda, uma conta ou o programa de parceiros, o Vendedor envia mensagens transacionais e de
            serviço, em especial: confirmações da encomenda e do pagamento, informações sobre o envio e a entrega, faturas,
            mensagens relativas à conta e informações importantes sobre um produto que o Comprador possui. Estas mensagens
            fazem parte do serviço e não contêm publicidade.
          </li>
          <li>
            Se uma encomenda com pagamento por BLIK ou transferência continuar por pagar, o Vendedor pode enviar um único
            lembrete com uma ligação para concluir o pagamento. Se um pagamento com cartão (Stripe) for iniciado e não for
            concluído, o Vendedor pode enviar um único lembrete (no máximo uma vez a cada 7 dias para o mesmo endereço). As
            pessoas que não consentiram em receber informações comerciais (ponto 6) recebem o lembrete sem descontos nem
            publicidade. As pessoas que deram esse consentimento podem receber um lembrete com um código de desconto pessoal
            nos termos do §13, n.º 2, e, se o código não for utilizado, uma mensagem adicional pouco antes de expirar. Pode
            cancelar a receção destes lembretes através da ligação incluída na mensagem.
          </li>
          <li>
            Após a entrega de uma encomenda, o Vendedor pode enviar um único pedido de avaliação (§11). Pode cancelar a receção
            dos pedidos de avaliação através da ligação incluída na mensagem.
          </li>
          <li>
            O Vendedor envia ainda mensagens de serviço automáticas relacionadas com uma encomenda, uma conta ou um serviço, sem
            publicidade, em especial: aviso de que a encomenda está a ser preparada (embalada) e de que foi expedida, sugestões
            para configurar e utilizar o dispositivo após a entrega, aviso de saldo baixo de tokens de IA na conta, mensagens
            relativas a um cartão-oferta (§13, n.º 4) e à recompensa do programa «Recomende a um amigo», bem como mensagens para
            os participantes do programa de parceiros (§9, p. ex., resumos de vendas e lembretes sobre o saldo disponível para
            levantamento; os parceiros podem desativar os resumos no painel).
          </li>
          <li>
            A pessoa que se inscrever através do formulário «Avise-me quando estiver disponível» receberá uma única mensagem
            quando o produto voltar a estar disponível. O endereço de e-mail indicado nesse formulário é utilizado apenas para
            este fim e é apagado após o envio do aviso e, o mais tardar, 180 dias após a inscrição. A inscrição não constitui
            consentimento para a newsletter.
          </li>
          <li>
            A newsletter (novidades, promoções e cupões da KalkMate) é um serviço eletrónico gratuito enviado apenas às pessoas
            que deram um consentimento separado e voluntário: no registo, no formulário de encomenda, no painel de cliente ou
            num formulário de subscrição no sítio web (confirmado através da ligação enviada para o endereço indicado). A falta
            de consentimento não afeta a possibilidade de efetuar uma encomenda. No âmbito da newsletter, o Vendedor pode também
            enviar mensagens comerciais automáticas, em especial uma série de boas-vindas (até três mensagens no prazo de cerca
            de 7 dias após a subscrição), campanhas sazonais (p. ex., antes da matura ou do início do ano letivo), um convite
            para o programa «Recomende a um amigo» (§13, n.º 3) e mensagens com códigos de desconto pessoais (§13, n.º 2).
          </li>
          <li>
            A pessoa que subscreve a newsletter através de um formulário que oferece o material «30 problemas da matura» (PDF)
            obtém acesso ao mesmo após confirmar a subscrição. O material é gratuito e o consentimento para a newsletter é
            voluntário: pode descarregá-lo e cancelar a subscrição a qualquer momento sem perder o acesso ao ficheiro
            descarregado. O material está protegido por direitos de autor e destina-se exclusivamente ao estudo pessoal.
          </li>
          <li>
            O consentimento para a newsletter pode ser retirado a qualquer momento, sem indicação do motivo e gratuitamente:
            através da ligação «cancelar subscrição» incluída em cada mensagem, no painel de cliente ou escrevendo para
            kontakt@kalkmate.pl. O contrato de prestação do serviço de newsletter cessa com a retirada do consentimento.
          </li>
          <li>
            Para receber as mensagens é necessário um endereço de e-mail ativo e um cliente de e-mail ou um navegador. As
            reclamações relativas à newsletter podem ser enviadas para kontakt@kalkmate.pl; o Vendedor analisa-as no prazo de
            14 dias. O tratamento dos dados é descrito na{" "}
            <A href="/pt/polityka-prywatnosci#sek-3">Política de privacidade</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Opiniões de clientes", title: "Opiniões", accent: "de clientes",
      body: (
        <OL>
          <li>
            O sítio web apresenta opiniões provenientes de duas fontes: (a) opiniões recolhidas na loja kalkmate.pl: o
            formulário de opinião só está disponível através de uma ligação pessoal enviada por e-mail ao Comprador após a
            entrega de uma encomenda paga (ligação válida durante 60 dias, uma opinião por encomenda), o que permite ao Vendedor
            verificar que o autor comprou e recebeu o produto; (b) opiniões anteriores de clientes recolhidas pelo Vendedor
            antes do lançamento da loja (formulário de opiniões e plataforma Allegro), publicadas apenas com o consentimento dos
            respetivos autores.
          </li>
          <li>
            O selo «compra verificada» é atribuído apenas às opiniões da fonte (a) e às opiniões da fonte (b) relativamente às
            quais o Vendedor confirmou a compra. As opiniões sem selo não foram verificadas como compras. Nas versões do sítio
            web noutras línguas que não o polaco, o texto da opinião pode ser uma tradução automática; nesse caso, isso é
            assinalado e o original está disponível.
          </li>
          <li>
            Uma opinião da fonte (a) contém uma classificação de 1 a 5 estrelas, um texto opcional (até 1000 caracteres) e uma
            assinatura (até 40 caracteres, p. ex., o nome próprio e a inicial do apelido). É publicada apenas com o
            consentimento do autor prestado no formulário, juntamente com a assinatura, a classificação e a data.
          </li>
          <li>
            O Vendedor não altera o conteúdo das opiniões e não concede descontos, tokens nem outras vantagens pela sua
            publicação. O Vendedor pode recusar a publicação ou remover uma opinião que: não diga respeito ao produto ou à
            compra, contenha conteúdos ilícitos, ofensivos ou vulgares, dados pessoais de outras pessoas, publicidade ou
            ligações, ou viole direitos de terceiros.
          </li>
          <li>
            A classificação global do produto (média e número de opiniões) é calculada com base nas opiniões da fonte (a)
            quando existirem pelo menos cinco; até lá, com base nas opiniões da fonte (b).
          </li>
          <li>O autor pode pedir a remoção da sua opinião a qualquer momento escrevendo para kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Conteúdos informativos e regras de utilização", title: "Conteúdos", accent: "informativos",
      body: (
        <OL>
          <li>
            Os conteúdos publicados no sítio web, em especial os artigos do blogue (kalkmate.pl/blog), a página de ajuda e as
            perguntas frequentes, têm caráter exclusivamente informativo e educativo. O Vendedor procura mantê-los atuais e
            corretos, mas não garante que sejam completos nem adequados a um fim específico; em matéria de exames prevalecem os
            comunicados da Comissão Central de Exames da Polónia (CKE) e das autoridades examinadoras competentes.
          </li>
          <li>
            As soluções geradas pelas funções de IA (calculadora, Chat IA, chat do sítio web) são elaboradas automaticamente por
            modelos de inteligência artificial e podem conter erros. Servem de apoio à aprendizagem e o utilizador deve
            verificá-las. O Vendedor não garante resultados concretos na aprendizagem, em testes ou em exames, incluindo a matura.
          </li>
          <li>
            <B>O KalkMate não é admitido para utilização na matura, em exames, testes ou provas.</B> Levar e utilizar
            dispositivos eletrónicos (incluindo calculadoras com ligação sem fios e câmara) durante um exame é proibido pelas
            regras e comunicados da CKE (e pelas regras de outras autoridades examinadoras) e pode levar à anulação do exame. O
            dispositivo destina-se ao estudo em casa. O utilizador é responsável pela utilização do dispositivo em violação
            das regras dos exames ou do regulamento escolar.
          </li>
          <li>
            Os conteúdos do sítio web (textos, fotografias, gráficos, artigos do blogue) estão protegidos por direitos de autor.
            Podem ser utilizados dentro dos limites da utilização livre permitida, incluindo a citação de excertos com indicação
            da fonte; qualquer outra utilização requer o consentimento do Vendedor.
          </li>
          <li>
            <B>A aplicação móvel KalkMate</B> (iOS e Android) é um complemento gratuito da calculadora. Liga-se à
            calculadora através de Bluetooth após o emparelhamento com o código apresentado no ecrã da calculadora e
            permite: enviar exercícios através da ligação à internet do telemóvel quando a calculadora não tem Wi-Fi
            («Internet através do telemóvel»), alterar as definições da calculadora, consultar o histórico, as notas e
            os testes, editar notas e atualizar o software da calculadora. Para a utilizar é necessário um telemóvel
            com Bluetooth Low Energy, a aplicação descarregada da App Store ou do Google Play (aplicam-se também as
            condições dessas lojas) e uma calculadora com software compatível com Bluetooth. A calculadora funciona
            plenamente sem a aplicação (por Wi-Fi); o Vendedor pode desenvolver e alterar as funções da aplicação.
          </li>
          <li>
            Com «Internet através do telemóvel», a aplicação apenas reencaminha dados cifrados entre a calculadora e o
            servidor KalkMate, sem acesso ao seu conteúdo (tratamento de dados: Política de privacidade, ponto 3.19).
            As funções de IA funcionam nas mesmas condições que por Wi-Fi (incluindo o débito de tokens de IA na
            conta). Os dados são transmitidos através da ligação à internet do telemóvel; eventuais encargos do
            operador pela transmissão de dados são suportados pelo utilizador de acordo com o seu tarifário (um
            exercício com fotografia ocupa normalmente algumas centenas de KB e uma atualização de software alguns
            MB).
          </li>
          <li>
            A atualização de software através do telemóvel tem sempre de ser confirmada na calculadora; a calculadora
            instala apenas software assinado pelo Vendedor e verifica o nível da bateria antes da instalação. Se o
            utilizador escolher o canal de atualizações «beta» nas definições da calculadora, recebe versões de teste
            que podem conter erros; pode voltar ao canal estável a qualquer momento.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Códigos de desconto, recomendações e cartões-oferta", title: "Códigos de desconto", accent: "e cartões-oferta",
      body: (
        <OL>
          <li>
            <B>Códigos de desconto: regras gerais.</B> O código de desconto é introduzido no formulário de encomenda antes do
            pagamento. Numa encomenda pode ser utilizado um único código (código de desconto, código de parceiro, código de
            recomendação ou cartão-oferta). O desconto aplica-se ao preço dos produtos e não aos custos de envio. Os códigos não
            podem ser trocados por dinheiro nem por outras vantagens; as condições de cada código (desconto, validade, número de
            utilizações, eventual associação a um endereço de e-mail) são indicadas na mensagem ou no aviso em que o código foi
            disponibilizado. O desconto é aplicado se o código for válido no momento em que o pagamento é iniciado.
          </li>
          <li>
            <B>Códigos pessoais em mensagens.</B> Os códigos de desconto pessoais (p. ex., no lembrete de um pagamento não
            concluído, §10, n.º 2, ou na série de boas-vindas da newsletter, §10, n.º 6) são enviados apenas às pessoas que
            consentiram em receber informações comerciais por via eletrónica. O código do lembrete de um pagamento não concluído
            reduz o preço em 5%, é válido durante 4 dias a contar do envio (a data e a hora exatas de expiração são indicadas na
            mensagem), pode ser utilizado uma única vez e está{" "}
            <B>associado ao endereço de e-mail</B> para o qual foi enviado: só funciona numa encomenda efetuada com esse
            endereço. O Vendedor não envia mais do que um código deste tipo para o mesmo endereço de e-mail no prazo de 30 dias.
            A receção de um código não é garantida e não existe direito a exigir a sua emissão.
          </li>
          <li>
            <B>Programa «Recomende a um amigo».</B> O cliente que tenha uma conta e uma encomenda paga recebe um código de
            recomendação pessoal (visível no painel de cliente; o convite por e-mail só é enviado com consentimento para
            receber informações comerciais). A pessoa recomendada que introduzir o código ou utilizar a ligação de recomendação
            obtém 5% de desconto na sua primeira compra na loja. Quem recomenda recebe uma recompensa de 500 000 tokens de IA
            creditados no saldo da sua conta quando a encomenda da pessoa recomendada tiver sido paga, tiverem decorrido 14 dias
            desde o pagamento e a encomenda não tiver sido cancelada nem devolvida nesse prazo (incluindo por livre resolução do
            contrato ou reclamação). Não há recompensa por se recomendar a si próprio (encomenda a partir da conta ou do endereço
            de e-mail de quem recomenda) nem se a pessoa recomendada já tiver comprado anteriormente. Os tokens não podem ser
            trocados por dinheiro. O programa «Recomende a um amigo» é distinto do programa de parceiros do §9.
          </li>
          <li>
            <B>Cartões-oferta.</B> O cartão-oferta pode ser adquirido em kalkmate.pl/karta-podarunkowa pelo montante escolhido
            (de 50 PLN a 2000 PLN), pago em zlótis polacos. O comprador indica o nome e o endereço de e-mail do destinatário,
            uma dedicatória opcional e a data de envio (no máximo 365 dias após a compra). Após o registo do pagamento, o
            comprador recebe uma confirmação com o código do cartão e o destinatário recebe uma mensagem com o código no dia
            escolhido (por volta das 9h00, hora da Polónia). O cartão é válido durante 12 meses a contar do dia do envio ao
            destinatário (a data é indicada na mensagem), é de utilização única e serve para pagar uma encomenda na loja
            kalkmate.pl paga em PLN. Se o valor do cartão exceder o preço da encomenda, o excedente perde-se (fica por pagar o
            montante mínimo simbólico do operador de pagamento, 2 PLN). O cartão não pode ser trocado por dinheiro e o valor
            não utilizado não é reembolsado após o termo da validade. O comprador que seja consumidor pode resolver o contrato
            de compra do cartão no prazo de 14 dias a contar da compra, se o cartão não tiver sido utilizado; nesse caso, o
            Vendedor reembolsa o montante pago e anula o cartão. O comprador é responsável pela exatidão do endereço de e-mail
            do destinatário.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Disposições finais", title: "Disposições", accent: "finais",
      body: (
        <OL>
          <li>Em tudo o que não estiver regulado nos presentes termos e condições aplicam-se as disposições do Código Civil polaco, da Lei polaca dos direitos do consumidor e da Lei polaca relativa à prestação de serviços por via eletrónica.</li>
          <li>
            O Vendedor pode alterar os presentes termos e condições por motivos importantes (p. ex., alterações legislativas,
            alterações dos métodos de pagamento ou de entrega, novos serviços). As alterações entram em vigor na data da sua
            publicação no sítio web; os utilizadores com conta ou que utilizem serviços de execução continuada (p. ex., a
            newsletter) são informados por e-mail. Aos contratos celebrados antes da entrada em vigor de uma alteração
            aplicam-se os termos e condições na versão em vigor à data da sua celebração.
          </li>
          <li>
            Os litígios com profissionais são dirimidos pelo tribunal competente da área da sede do Vendedor. Os litígios com
            consumidores são dirimidos pelo tribunal competente nos termos gerais; tal não priva o consumidor da proteção que
            lhe conferem as disposições imperativas da lei do país da sua residência habitual. O consumidor pode também recorrer
            a meios extrajudiciais de reclamação e de resolução de litígios, p. ex., aos provedores municipais ou distritais do
            consumidor ou às organizações de consumidores.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Histórico de alterações", title: "Histórico", accent: "de alterações",
      body: (
        <>
          <P>Versão dos termos e condições de 21 de dezembro de 2026. Alterações anteriores:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 aplicação móvel KalkMate (Bluetooth, «Internet através do telemóvel», atualizações através do telemóvel, canal beta).</li>
            <li><B>2026-12-19</B> — §10 mensagens automáticas (de serviço e de marketing), lembrete de pagamento não concluído com código de desconto para quem deu consentimento, «Avise-me quando estiver disponível», material «30 problemas da matura»; novo §13 (códigos de desconto, programa «Recomende a um amigo», cartões-oferta); os anteriores §13–14 passam a §14–15.</li>
            <li><B>2026-12-14</B> — §3 pagamentos Stripe/Klarna e cancelamento de encomendas não pagas; §4 envios internacionais e alfândega; §7 atualização das regras de proteção de dados; novos §10 (e-mails e newsletter), §11 (opiniões de clientes) e §12 (conteúdos informativos, blogue, proibição de utilização em exames); §13 regras de alteração e tribunal competente para consumidores.</li>
            <li><B>2026-10-28</B> — §9 programa de parceiros.</li>
            <li><B>2026-01-01</B> — primeira versão dos termos e condições.</li>
          </OL>
          <P>As versões anteriores podem ser solicitadas ao Vendedor (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Obrigado pela sua confiança e pela compra do KalkMate. Em caso de dúvidas sobre uma encomenda,
      devolução ou reclamação, estamos ao seu dispor através de kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Em vigor desde · 2026-12-21 · versão 2026-12-21 (§12 aplicação móvel KalkMate; histórico de alterações no §15)",
  otherDocLabel: "→ Política de privacidade",
  homeLabel: "← Página inicial",
};

export default doc;
