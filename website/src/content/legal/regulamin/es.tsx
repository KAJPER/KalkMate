import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie hiszpanskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Términos y condiciones: pedidos, devoluciones y garantía | KalkMate",
  metaDescription:
    "Términos y condiciones de la tienda KalkMate: pedidos, pagos (Przelewy24, tarjeta), envío (InPost gratis en Polonia), derecho de desistimiento y la excepción para el dispositivo personalizado, 24 meses de garantía y chat con asistente de IA.",
  badge: "Conforme a la Ley polaca de derechos del consumidor",
  dateLabel: "En vigor desde · 2026-12-21",
  eyebrow: "[ condiciones ] · 15 secciones",
  h1: "Términos y condiciones",
  h1Accent: "de la tienda",
  intro: "Normas para la realización de pedidos, pagos, entregas, devoluciones y reclamaciones en la tienda online kalkmate.pl.",
  bindingNote: (
    <>
      Esta traducción se facilita únicamente para su comodidad. La versión jurídicamente vinculante es
      la polaca: en caso de discrepancia, prevalece la <A href="/regulamin">versión polaca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposiciones generales", title: "Disposiciones", accent: "generales",
      body: (
        <>
          <P>
            Los presentes términos y condiciones establecen las normas de venta de productos en la tienda
            online disponible en kalkmate.pl, gestionada por <B>Kacper Popko</B>,{" "}
            que ejerce su actividad económica bajo el nombre comercial <B>KAJPA Kacper Popko</B>,
            en adelante, «el Vendedor».
          </P>
          <CompanyBox
            rows={[
              { label: "NIF polaco (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Domicilio social", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Pedidos", title: "Pedidos", accent: "",
      body: (
        <OL>
          <li>Los pedidos se aceptan a través del sitio web kalkmate.pl las 24 horas del día, los 7 días de la semana.</li>
          <li>La realización de un pedido implica la aceptación de los presentes términos y condiciones.</li>
          <li>Tras realizar el pedido, el Comprador recibe una confirmación en la dirección de correo electrónico indicada.</li>
          <li>El Vendedor se reserva el derecho a rechazar la ejecución de un pedido en casos justificados.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Precios y pagos", title: "Precios", accent: "y pagos",
      body: (
        <OL>
          <li>Todos los precios indicados en el sitio web son precios brutos (IVA incluido).</li>
          <li>Los pagos se gestionan a través del servicio Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Métodos de pago disponibles: tarjeta de pago, BLIK, transferencia bancaria y otros métodos disponibles en el servicio Przelewy24.</li>
          <li>
            Los pagos de pedidos internacionales (en EUR) y de paquetes de tokens de IA pueden gestionarse a través de Stripe
            (Stripe Payments Europe Ltd., Irlanda), con tarjeta de pago u otro método indicado en el formulario de pago (p. ej.,
            Klarna). En el caso del pago aplazado con Klarna, se aplican además las condiciones de Klarna.
          </li>
          <li>
            El pedido con pago mediante BLIK o transferencia que no se abone en un plazo de 30 días desde su realización se
            cancela automáticamente. Antes de ello, el Vendedor puede enviar un único recordatorio de pago (véase el §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Ejecución y entrega", title: "Ejecución", accent: "y entrega",
      body: (
        <OL>
          <li>El producto KalkMate se fabrica por encargo, como producción propia del Vendedor.</li>
          <li>El plazo de ejecución es de hasta 4 semanas desde la contabilización del pago. El plazo de ejecución habitual es de 1–2 semanas.</li>
          <li>Las entregas en Polonia se realizan a través de InPost (taquilla automática Paczkomat). Gastos de envío en Polonia: 0 PLN.</li>
          <li>Envío al extranjero (países de la UE): 20 EUR. Envío fuera de la UE: 35 EUR. Los envíos internacionales se entregan en la dirección indicada a través de un transportista elegido por el Vendedor (p. ej., DPD, UPS, GLS).</li>
          <li>
            Los envíos a países no pertenecientes a la Unión Europea están sujetos a despacho de aduanas en el país del
            destinatario. El Vendedor facilita al transportista y a las autoridades aduaneras los datos y documentos necesarios
            para el despacho. El precio del producto y los gastos de envío no incluyen los gravámenes a la importación del país
            del destinatario. Los derechos de aduana, los impuestos a la importación (p. ej., el IVA a la importación) y las
            tasas del transportista o de despacho aduanero corren a cargo del Comprador; su importe y los umbrales de exención
            dependen de la legislación del país del destinatario y los cobra el transportista o la aduana en el momento de la
            entrega. Antes de la compra, el Comprador puede solicitar al Vendedor una estimación de los gravámenes para su país.
          </li>
          <li>El Comprador recibe el número de seguimiento del envío una vez que este ha sido expedido.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Derecho de desistimiento", title: "Derecho", accent: "de desistimiento",
      body: (
        <>
          <P>
            El Consumidor tiene derecho a desistir del contrato celebrado a distancia en un plazo de 14 días
            naturales sin necesidad de indicar el motivo, sin perjuicio de la excepción descrita a continuación.
          </P>
          <Callout title="Excepción — dispositivo personalizado por encargo">
            <CalloutP>
              Cada unidad del dispositivo KalkMate se personaliza individualmente a petición del
              Consumidor antes del envío: (a) se carga en ella el código de desbloqueo de las funciones de IA
              elegido por el Consumidor en el formulario de pedido y (b) en la etiqueta de dicha unidad se
              imprime el nombre/apodo indicado por el Consumidor. De conformidad con el{" "}
              <B>art. 38, punto 3, de la Ley polaca de derechos del consumidor de 30 de mayo de 2014</B>,
              el derecho de desistimiento no se aplica a los bienes confeccionados conforme a las
              especificaciones del consumidor o destinados a satisfacer sus necesidades individualizadas.
              Esta información, así como el requisito de otorgar un consentimiento por separado, se
              presentan al Consumidor antes de la celebración del contrato, en el formulario de pedido.
            </CalloutP>
            <CalloutP className="mt-3">
              Esta excepción <B>no se aplica</B> a la compra de paquetes
              (recargas) de tokens de IA, respecto de los cuales el derecho de desistimiento rige conforme a las normas generales.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Los apartados siguientes se refieren a los casos en que sí existe el derecho de desistimiento
              (es decir, compras distintas del dispositivo KalkMate personalizado):
            </P>
          </div>
          <OL>
            <li>El plazo de desistimiento expira transcurridos 14 días desde el día en que el Consumidor entró en posesión del bien.</li>
            <li>Para ejercer el derecho de desistimiento, el Consumidor debe informar al Vendedor de su decisión por correo electrónico a la dirección: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              La mercancía debe devolverse a la dirección: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              El reembolso del pago se efectúa en un plazo de hasta 14 días desde la recepción de la mercancía devuelta.
              Si el Consumidor solicitó expresamente que la prestación del servicio (p. ej., las soluciones de IA)
              comenzara antes de que expirase el plazo de desistimiento, el Vendedor tiene derecho a deducir del importe
              que deba reembolsarse la remuneración por los servicios efectivamente prestados hasta el momento del
              desistimiento (art. 35 de la Ley polaca de derechos del consumidor) y, en el caso de un bien devuelto que
              presente signos de uso que excedan de lo necesario para establecer la naturaleza y el funcionamiento de la
              mercancía, también un importe equivalente a la disminución de su valor (art. 34, apdo. 4, de la Ley polaca de derechos del consumidor).
            </li>
            <li>El derecho a presentar reclamaciones en virtud de la garantía legal (rękojmia) y de la garantía comercial (§6) existe con independencia de las disposiciones anteriores y no queda limitado por ellas.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reclamaciones y garantía", title: "Reclamaciones", accent: "y garantía",
      body: (
        <OL>
          <li>Los productos están cubiertos por una garantía del Vendedor durante un periodo de 24 meses a partir de la fecha de compra.</li>
          <li>Las reclamaciones deben presentarse por correo electrónico a la dirección: <B>kontakt@kalkmate.pl</B>, indicando el número de pedido y una descripción del defecto.</li>
          <li>El Vendedor tramita las reclamaciones en un plazo de hasta 14 días naturales.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Protección de datos personales", title: "Protección", accent: "de datos",
      body: (
        <OL>
          <li>El responsable del tratamiento de los datos personales es el Vendedor.</li>
          <li>
            Los datos personales se tratan para ejecutar los pedidos y prestar los servicios (cuenta, chat, funciones de IA,
            programa de socios) y, en la medida descrita en la Política de privacidad, también con fines estadísticos y
            contables y, con consentimiento, con fines de marketing. Entre los destinatarios se encuentran los operadores de
            pago, las empresas de mensajería, los proveedores de alojamiento y de correo electrónico y los proveedores de
            modelos de IA; la lista completa figura en la <A href="/es/polityka-prywatnosci#sek-3">Política de privacidad</A>.
          </li>
          <li>El Comprador tiene derecho de acceso a sus datos, de rectificación o supresión, de limitación del tratamiento, a la portabilidad de los datos, de oposición y a retirar el consentimiento, así como a presentar una reclamación ante el Presidente de la Oficina polaca de Protección de Datos Personales (UODO).</li>
          <li>
            El sitio web utiliza cookies y el almacenamiento del navegador. La herramienta analítica Microsoft Clarity (mapas
            de calor, grabaciones de sesiones) y el registro de la fuente de tráfico se cargan únicamente tras otorgar el
            consentimiento en el banner de cookies. Las estadísticas de visitas y la analítica anónima de compras funcionan
            sin cookies. Encontrará más información en la{" "}
            <A href="/es/polityka-prywatnosci#sek-9">Política de privacidad</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat con el asistente de IA", title: "Chat", accent: "con el asistente de IA",
      body: (
        <OL>
          <li>
            En el sitio web kalkmate.pl, el Vendedor ofrece un servicio gratuito prestado por vía electrónica:
            un chat con un asistente cuyas respuestas son generadas por <B>inteligencia artificial (IA)</B>.
            El asistente no es una persona. Responde a preguntas sobre los productos, los pedidos y el funcionamiento de la calculadora.
          </li>
          <li>
            Para iniciar una conversación se requiere: un navegador web con JavaScript activado, indicar una dirección
            de correo electrónico, confirmar que el usuario no es un programa automatizado (verificación realizada en el
            navegador) y aceptar la presente cláusula. El contrato de prestación del servicio se celebra en el momento de
            iniciar la conversación y se extingue en el momento de su finalización (botón «Terminar» o cierre de la página).
            El usuario puede dejar de utilizar el chat en cualquier momento.
          </li>
          <li>
            Las respuestas del asistente tienen carácter meramente informativo, pueden contener errores y no constituyen
            una oferta en el sentido del Código Civil polaco ni una declaración de voluntad del Vendedor. En caso de
            discrepancia, son vinculantes los presentes términos y condiciones, la descripción del producto en el sitio web
            y la información facilitada en la confirmación del pedido. El asistente no tiene acceso a los pedidos ni a las
            cuentas: las cuestiones relativas a pedidos concretos, devoluciones y reclamaciones deben dirigirse
            a kontakt@kalkmate.pl.
          </li>
          <li>
            El Vendedor puede responder a una pregunta formulada en el chat mediante un mensaje de correo electrónico a la
            dirección indicada, en particular cuando el asistente no conozca la respuesta.
          </li>
          <li>
            Está prohibido enviar a través del chat contenidos ilícitos, ofensivos o que vulneren derechos de terceros,
            así como datos especialmente protegidos, contraseñas, datos de tarjetas de pago y el código de IA de la
            calculadora. El Vendedor puede bloquear una conversación que infrinja estas normas y aplicar límites al número de mensajes.
          </li>
          <li>
            El asistente puede ofrecer ayuda por iniciativa propia mostrando un breve mensaje junto al botón del chat
            (p. ej., tras cierto tiempo en el sitio web o en la sección de precios). Dicho mensaje aparece como máximo dos
            veces durante una visita y no vuelve a aparecer una vez cerrado.
          </li>
          <li>
            El contenido de las conversaciones, la dirección de correo electrónico y la información técnica (la página
            desde la que se envió el mensaje, el navegador) se registran y están disponibles para el Vendedor y las
            personas autorizadas por él, con el fin de atender las preguntas y mejorar la atención al cliente. Si el
            usuario ha dado su consentimiento a las cookies analíticas, también se asocian a la conversación el recorrido
            de la visita al sitio web (subpáginas visitadas y secciones vistas) y el identificador de la grabación de la
            sesión en Microsoft Clarity. Los detalles, las bases jurídicas y el plazo de conservación
            (12 meses desde el último mensaje) se describen en la{" "}
            <A href="/es/polityka-prywatnosci#sek-3">Política de privacidad</A>.
          </li>
          <li>
            Las personas menores de 16 años pueden utilizar el chat con el consentimiento de su padre, madre o tutor legal.
          </li>
          <li>
            Las reclamaciones relativas al funcionamiento del chat pueden presentarse en kontakt@kalkmate.pl. El Vendedor
            las tramita en un plazo de 14 días.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Programa de socios", title: "Programa", accent: "de socios",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Puede participar en el programa de socios (en adelante, «el Socio») cualquier usuario registrado del sitio
            web kalkmate.pl con una dirección de correo electrónico confirmada. El Socio crea en el panel de cliente un único
            código de socio propio (de 4 a 16 caracteres: letras A–Z y cifras).
          </li>
          <li>
            El Comprador que introduzca un código de socio al realizar el pedido obtiene un <B>7% de descuento</B>{" "}
            sobre el precio de los productos. El código de socio no es acumulable con otros cupones de descuento (el formulario
            de pedido admite un único código). El Socio no puede utilizar su propio código.
          </li>
          <li>
            Por cada pedido pagado con su código, el Socio recibe una comisión calculada sobre el valor de los productos tras
            el descuento, sin incluir los gastos de envío. El importe de la comisión depende del nivel del Socio, que se
            determina en función del número de unidades vendidas con su código antes del pedido de que se trate:
            <TierTable
              head={["Nivel", "Unidades vendidas", "Comisión"]}
              rows={[
                ["Inicio", "0–2", "5%"],
                ["Bronce", "3–9", "7%"],
                ["Plata", "10–24", "9%"],
                ["Oro", "25–49", "11%"],
                ["Diamante", "desde 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Las comisiones se liquidan en zlotys polacos (PLN); el valor de los pedidos en EUR se convierte al tipo fijo de 4,25 PLN por 1 EUR.
            </span>
          </li>
          <li>
            La comisión pasa a estar disponible 30 días después del pago del pedido. La comisión se anula en caso de
            cancelación del pedido, reembolso del pago o disputa relativa al pago, también cuando ya haya sido
            canjeada o pagada; en tal caso, el saldo del Socio puede pasar a ser negativo y se compensa con las comisiones siguientes.
          </li>
          <li>
            El Socio puede: (a) canjear los fondos disponibles por tokens de IA, a partir de 10 PLN, al tipo de 1 PLN = 65 000 tokens,
            de forma inmediata; (b) retirarlos mediante transferencia a una cuenta bancaria, a partir de 100 PLN, únicamente si el
            Socio es mayor de edad. El pago se realiza normalmente en un plazo de 7 días hábiles. Antes del pago, el Vendedor puede
            solicitar los datos necesarios a efectos fiscales.
          </li>
          <li>
            Queda prohibido: enviar spam, hacerse pasar por KalkMate o por el Vendedor, publicar anuncios en buscadores
            con palabras clave que contengan la marca KalkMate, recomendarse a uno mismo y realizar pedidos ficticios. En caso
            de infracción, el Vendedor puede desactivar el código de socio y anular las comisiones indebidas.
          </li>
          <li>
            El Vendedor puede modificar las condiciones del programa de socios con una antelación de 14 días, informando de ello en el sitio web.
            Las modificaciones no afectan a las comisiones devengadas antes de su entrada en vigor.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "Correos electrónicos y boletín", title: "Mensajes de", accent: "correo electrónico",
      body: (
        <OL>
          <li>
            En relación con un pedido, una cuenta o el programa de socios, el Vendedor envía mensajes transaccionales y de
            servicio, en particular: confirmaciones del pedido y del pago, información sobre el envío y la entrega, facturas,
            mensajes relativos a la cuenta e información importante sobre un producto que el Comprador posee. Estos mensajes
            forman parte del servicio y no contienen publicidad.
          </li>
          <li>
            Si un pedido con pago mediante BLIK o transferencia sigue sin pagarse, el Vendedor puede enviar un único
            recordatorio con un enlace para completar el pago. Si se inicia un pago con tarjeta (Stripe) y no se completa, el
            Vendedor puede enviar un único recordatorio (no más de una vez cada 7 días a la misma dirección). Las personas que
            no han consentido recibir información comercial (punto 6) reciben el recordatorio sin descuentos ni publicidad.
            Las personas que han otorgado dicho consentimiento pueden recibir un recordatorio con un código de descuento
            personal conforme al §13, apdo. 2, y, si el código no se utiliza, un mensaje adicional poco antes de que caduque.
            Puede darse de baja de estos recordatorios mediante el enlace incluido en el mensaje.
          </li>
          <li>
            Tras la entrega de un pedido, el Vendedor puede enviar una única solicitud de valoración (§11). Puede darse de baja
            de las solicitudes de valoración mediante el enlace incluido en el mensaje.
          </li>
          <li>
            El Vendedor envía además mensajes de servicio automáticos relacionados con un pedido, una cuenta o un servicio, sin
            publicidad, en particular: aviso de que el paquete se está preparando (embalando) y de que ha sido enviado, consejos
            para configurar y utilizar el dispositivo tras la entrega, aviso de saldo bajo de tokens de IA en la cuenta,
            mensajes relativos a una tarjeta regalo (§13, apdo. 4) y a la recompensa del programa «Recomienda a un amigo», así
            como mensajes para los participantes del programa de socios (§9, p. ej., resúmenes de ventas y recordatorios sobre
            el saldo disponible para retirar; los socios pueden desactivar los resúmenes en el panel).
          </li>
          <li>
            La persona que se inscriba mediante el formulario «Avísame cuando esté disponible» recibirá un único mensaje cuando
            el producto vuelva a estar disponible. La dirección de correo electrónico indicada en dicho formulario se utiliza
            únicamente con este fin y se suprime tras el envío del aviso y, a más tardar, 180 días después de la inscripción.
            La inscripción no constituye consentimiento para el boletín.
          </li>
          <li>
            El boletín (novedades, promociones y cupones de KalkMate) es un servicio electrónico gratuito que se envía
            únicamente a las personas que han otorgado un consentimiento separado y voluntario: al registrarse, en el formulario
            de pedido, en el panel de cliente o en un formulario de suscripción del sitio web (confirmado mediante el enlace
            enviado a la dirección indicada). No otorgar el consentimiento no afecta a la posibilidad de realizar un pedido. En
            el marco del boletín, el Vendedor también puede enviar mensajes comerciales automáticos, en particular una serie de
            bienvenida (hasta tres mensajes en aproximadamente 7 días desde la suscripción), campañas de temporada (p. ej., antes
            de la matura o del inicio del curso escolar), una invitación al programa «Recomienda a un amigo» (§13, apdo. 3) y
            mensajes con códigos de descuento personales (§13, apdo. 2).
          </li>
          <li>
            La persona que se suscribe al boletín mediante un formulario que ofrece el material «30 problemas de la matura»
            (PDF) obtiene acceso a él tras confirmar la suscripción. El material es gratuito y el consentimiento para el boletín
            es voluntario: puede descargarlo y darse de baja en cualquier momento sin perder el acceso al archivo descargado. El
            material está protegido por derechos de autor y destinado exclusivamente al estudio personal.
          </li>
          <li>
            El consentimiento para el boletín puede retirarse en cualquier momento, sin indicar el motivo y de forma gratuita:
            mediante el enlace «darse de baja» incluido en cada mensaje, en el panel de cliente o escribiendo a
            kontakt@kalkmate.pl. El contrato de prestación del servicio de boletín se extingue con la retirada del consentimiento.
          </li>
          <li>
            Para recibir los mensajes se necesita una dirección de correo electrónico activa y un cliente de correo o un
            navegador. Las reclamaciones relativas al boletín pueden enviarse a kontakt@kalkmate.pl; el Vendedor las tramita
            en un plazo de 14 días. El tratamiento de los datos se describe en la{" "}
            <A href="/es/polityka-prywatnosci#sek-3">Política de privacidad</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Opiniones de clientes", title: "Opiniones", accent: "de clientes",
      body: (
        <OL>
          <li>
            El sitio web muestra opiniones procedentes de dos fuentes: (a) opiniones recogidas en la tienda kalkmate.pl: el
            formulario de opinión solo está disponible mediante un enlace personal enviado por correo electrónico al Comprador
            tras la entrega de un pedido pagado (enlace válido durante 60 días, una opinión por pedido), lo que permite al
            Vendedor verificar que el autor compró y recibió el producto; (b) opiniones anteriores de clientes recogidas por el
            Vendedor antes del lanzamiento de la tienda (formulario de opiniones y plataforma Allegro), publicadas únicamente
            con el consentimiento de sus autores.
          </li>
          <li>
            La etiqueta «compra verificada» se otorga únicamente a las opiniones de la fuente (a) y a aquellas opiniones de la
            fuente (b) para las que el Vendedor ha confirmado la compra. Las opiniones sin etiqueta no han sido verificadas como
            compras. En las versiones del sitio web en idiomas distintos del polaco, el texto de la opinión puede ser una
            traducción automática; en ese caso se indica y el original está disponible.
          </li>
          <li>
            Una opinión de la fuente (a) contiene una valoración de 1 a 5 estrellas, un texto opcional (hasta 1000 caracteres)
            y una firma (hasta 40 caracteres, p. ej., el nombre y la inicial del apellido). Se publica únicamente con el
            consentimiento del autor otorgado en el formulario, junto con la firma, la valoración y la fecha.
          </li>
          <li>
            El Vendedor no modifica el contenido de las opiniones y no concede descuentos, tokens ni otras ventajas por
            publicarlas. El Vendedor puede negarse a publicar o eliminar una opinión que: no se refiera al producto o a la
            compra, contenga contenidos ilícitos, ofensivos o vulgares, datos personales de otras personas, publicidad o
            enlaces, o vulnere derechos de terceros.
          </li>
          <li>
            La valoración global del producto (media y número de opiniones) se calcula a partir de las opiniones de la fuente
            (a) cuando haya al menos cinco; hasta entonces, a partir de las opiniones de la fuente (b).
          </li>
          <li>El autor puede solicitar en cualquier momento la eliminación de su opinión escribiendo a kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Contenidos informativos y normas de uso", title: "Contenidos", accent: "informativos",
      body: (
        <OL>
          <li>
            Los contenidos publicados en el sitio web, en particular los artículos del blog (kalkmate.pl/blog), la página de
            ayuda y las preguntas frecuentes, tienen carácter exclusivamente informativo y educativo. El Vendedor procura que
            sean actuales y correctos, pero no garantiza que sean completos ni adecuados para un fin concreto; en materia de
            exámenes prevalecen los comunicados de la Comisión Central de Exámenes de Polonia (CKE) y de las autoridades
            examinadoras competentes.
          </li>
          <li>
            Las soluciones generadas por las funciones de IA (calculadora, Chat IA, chat del sitio web) se elaboran
            automáticamente mediante modelos de inteligencia artificial y pueden contener errores. Sirven de apoyo al
            aprendizaje y el usuario debe verificarlas. El Vendedor no garantiza resultados concretos en el aprendizaje, en
            pruebas ni en exámenes, incluida la matura.
          </li>
          <li>
            <B>KalkMate no está autorizado para su uso en la matura, en exámenes, pruebas ni controles.</B> Llevar y utilizar
            dispositivos electrónicos (incluidas calculadoras con conexión inalámbrica y cámara) durante un examen está
            prohibido por las normas y los comunicados de la CKE (y por las normas de otras autoridades examinadoras) y puede
            dar lugar a la anulación del examen. El dispositivo está destinado al estudio en casa. El usuario es responsable
            del uso del dispositivo en contra de las normas de los exámenes o del reglamento escolar.
          </li>
          <li>
            Los contenidos del sitio web (textos, fotografías, gráficos, artículos del blog) están protegidos por derechos de
            autor. Pueden utilizarse dentro de los límites del uso permitido, incluida la cita de fragmentos con indicación de
            la fuente; cualquier otro uso requiere el consentimiento del Vendedor.
          </li>
          <li>
            <B>La aplicación móvil KalkMate</B> (iOS y Android) es un complemento gratuito de la calculadora. Se
            conecta a la calculadora mediante Bluetooth tras el emparejamiento con el código mostrado en la pantalla
            de la calculadora y permite: enviar ejercicios a través de la conexión a internet del teléfono cuando la
            calculadora no tiene Wi-Fi («Internet a través del teléfono»), cambiar los ajustes de la calculadora,
            consultar el historial, las notas y las pruebas, editar notas y actualizar el software de la calculadora.
            Para utilizarla se necesita un teléfono con Bluetooth Low Energy, la aplicación descargada de App Store o
            Google Play (se aplican también las condiciones de dichas tiendas) y una calculadora con software
            compatible con Bluetooth. La calculadora funciona plenamente sin la aplicación (por Wi-Fi); el Vendedor
            puede desarrollar y modificar las funciones de la aplicación.
          </li>
          <li>
            Con «Internet a través del teléfono», la aplicación solo reenvía datos cifrados entre la calculadora y el
            servidor de KalkMate, sin acceso a su contenido (tratamiento de datos: Política de privacidad, punto
            3.19). Las funciones de IA funcionan con las mismas reglas que por Wi-Fi (incluido el cargo de tokens de
            IA en la cuenta). Los datos se transmiten a través de la conexión a internet del teléfono; los posibles
            cargos del operador por la transmisión de datos corren a cargo del usuario según su tarifa (un ejercicio
            con foto suele ocupar unos cientos de KB, y una actualización de software, unos pocos MB).
          </li>
          <li>
            La actualización de software a través del teléfono debe confirmarse siempre en la calculadora; la
            calculadora solo instala software firmado por el Vendedor y comprueba el nivel de batería antes de la
            instalación. Si el usuario elige el canal de actualizaciones «beta» en los ajustes de la calculadora,
            recibe versiones de prueba que pueden contener errores; puede volver al canal estable en cualquier
            momento.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Códigos de descuento, recomendaciones y tarjetas regalo", title: "Códigos de descuento", accent: "y tarjetas regalo",
      body: (
        <OL>
          <li>
            <B>Códigos de descuento: normas generales.</B> El código de descuento se introduce en el formulario de pedido antes
            del pago. En un pedido puede utilizarse un único código (código de descuento, código de socio, código de
            recomendación o tarjeta regalo). El descuento se aplica al precio de los productos, no a los gastos de envío. Los
            códigos no pueden canjearse por dinero ni por otras ventajas; las condiciones de cada código (descuento, validez,
            número de usos, posible vinculación a una dirección de correo electrónico) se indican en el mensaje o aviso en el
            que se facilitó el código. El descuento se aplica si el código es válido en el momento de iniciar el pago.
          </li>
          <li>
            <B>Códigos personales en mensajes.</B> Los códigos de descuento personales (p. ej., en el recordatorio de un pago no
            completado, §10, apdo. 2, o en la serie de bienvenida del boletín, §10, apdo. 6) se envían únicamente a las personas
            que han consentido recibir información comercial por vía electrónica. El código del recordatorio de un pago no
            completado reduce el precio en un 5%, es válido durante 4 días desde su envío (la fecha y la hora exactas de
            caducidad se indican en el mensaje), puede utilizarse una sola vez y está{" "}
            <B>vinculado a la dirección de correo electrónico</B> a la que se envió: solo funciona en un pedido realizado con
            esa dirección. El Vendedor no envía más de un código de este tipo a la misma dirección de correo electrónico en un
            plazo de 30 días. La recepción de un código no está garantizada y no existe derecho a exigir su emisión.
          </li>
          <li>
            <B>Programa «Recomienda a un amigo».</B> El cliente que tenga una cuenta y un pedido pagado recibe un código de
            recomendación personal (visible en el panel de cliente; la invitación por correo electrónico solo se envía con
            consentimiento para recibir información comercial). La persona recomendada que introduzca el código o utilice el
            enlace de recomendación obtiene un 5% de descuento en su primera compra en la tienda. La persona que recomienda
            recibe una recompensa de 500 000 tokens de IA abonados en el saldo de su cuenta cuando el pedido de la persona
            recomendada haya sido pagado, hayan transcurrido 14 días desde el pago y el pedido no haya sido cancelado ni
            devuelto en ese plazo (incluido el desistimiento del contrato o una reclamación). No hay recompensa por
            recomendarse a uno mismo (pedido desde la cuenta o la dirección de correo electrónico de quien recomienda) ni si la
            persona recomendada ya había comprado anteriormente. Los tokens no pueden canjearse por dinero. El programa
            «Recomienda a un amigo» es independiente del programa de socios del §9.
          </li>
          <li>
            <B>Tarjetas regalo.</B> La tarjeta regalo puede adquirirse en kalkmate.pl/karta-podarunkowa por el importe elegido
            (de 50 PLN a 2000 PLN), pagadero en zlotys polacos. El comprador indica el nombre y la dirección de correo
            electrónico del destinatario, una dedicatoria opcional y la fecha de envío (como máximo 365 días después de la
            compra). Una vez contabilizado el pago, el comprador recibe una confirmación con el código de la tarjeta y el
            destinatario recibe un mensaje con el código el día elegido (hacia las 9:00, hora de Polonia). La tarjeta es válida
            durante 12 meses desde el día de su envío al destinatario (la fecha se indica en el mensaje), es de un solo uso y
            sirve para pagar un pedido en la tienda kalkmate.pl abonado en PLN. Si el valor de la tarjeta supera el precio del
            pedido, el excedente se pierde (queda por pagar el importe mínimo simbólico del operador de pago, 2 PLN). La
            tarjeta no puede canjearse por dinero y el valor no utilizado no se reembolsa una vez expirada. El comprador que
            sea consumidor puede desistir del contrato de compra de la tarjeta en un plazo de 14 días desde la compra si la
            tarjeta no se ha utilizado; en tal caso, el Vendedor reembolsa el importe pagado y anula la tarjeta. El comprador
            es responsable de la exactitud de la dirección de correo electrónico del destinatario.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Disposiciones finales", title: "Disposiciones", accent: "finales",
      body: (
        <OL>
          <li>En lo no previsto en los presentes términos y condiciones serán de aplicación las disposiciones del Código Civil polaco, de la Ley polaca de derechos del consumidor y de la Ley polaca de prestación de servicios por vía electrónica.</li>
          <li>
            El Vendedor puede modificar los presentes términos y condiciones por motivos importantes (p. ej., cambios
            legislativos, cambios en los métodos de pago o de entrega, nuevos servicios). Las modificaciones entran en vigor el
            día de su publicación en el sitio web; los usuarios con cuenta o que utilicen servicios continuados (p. ej., el
            boletín) son informados por correo electrónico. A los contratos celebrados antes de la entrada en vigor de una
            modificación se les aplican los términos y condiciones en la versión vigente en la fecha de su celebración.
          </li>
          <li>
            Los litigios con empresarios serán resueltos por el tribunal competente según el domicilio social del Vendedor. Los
            litigios con consumidores serán resueltos por el tribunal competente conforme a las normas generales; ello no priva
            al consumidor de la protección que le otorgan las disposiciones imperativas de la legislación del país de su
            residencia habitual. El consumidor también puede recurrir a vías extrajudiciales de reclamación y recurso, p. ej.,
            a los defensores municipales o comarcales del consumidor o a las organizaciones de consumidores.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Historial de cambios", title: "Historial", accent: "de cambios",
      body: (
        <>
          <P>Versión de los términos y condiciones de 21 de diciembre de 2026. Modificaciones anteriores:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 aplicación móvil KalkMate (Bluetooth, «Internet a través del teléfono», actualizaciones a través del teléfono, canal beta).</li>
            <li><B>2026-12-19</B> — §10 mensajes automáticos (de servicio y de marketing), recordatorio de un pago no completado con código de descuento para quienes han dado su consentimiento, «Avísame cuando esté disponible», material «30 problemas de la matura»; nuevo §13 (códigos de descuento, programa «Recomienda a un amigo», tarjetas regalo); los anteriores §13–14 pasan a ser §14–15.</li>
            <li><B>2026-12-14</B> — §3 pagos con Stripe/Klarna y cancelación de pedidos impagados; §4 envíos internacionales y aduanas; §7 actualización de las normas de protección de datos; nuevos §10 (correos electrónicos y boletín), §11 (opiniones de clientes) y §12 (contenidos informativos, blog, prohibición de uso en exámenes); §13 normas de modificación y tribunal competente para consumidores.</li>
            <li><B>2026-10-28</B> — §9 programa de socios.</li>
            <li><B>2026-01-01</B> — primera versión de los términos y condiciones.</li>
          </OL>
          <P>Las versiones anteriores pueden solicitarse al Vendedor (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Gracias por su confianza y por comprar KalkMate. Si tiene alguna pregunta sobre un pedido,
      una devolución o una reclamación, estamos a su disposición en kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "En vigor desde · 2026-12-21 · versión 2026-12-21 (§12 aplicación móvil KalkMate; historial de cambios en el §15)",
  otherDocLabel: "→ Política de privacidad",
  homeLabel: "← Página principal",
};

export default doc;
