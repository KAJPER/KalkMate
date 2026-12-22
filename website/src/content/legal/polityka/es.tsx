import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie hiszpanskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Política de privacidad: RGPD y cookies | KalkMate",
  metaDescription:
    "Cómo protege KalkMate sus datos: qué recopilamos y para qué, cuánto tiempo los conservamos, estadísticas sin cookies, Microsoft Clarity, el boletín, el chat con IA y sus derechos en virtud del RGPD.",
  badge: "RGPD · conforme al Reglamento (UE) 2016/679",
  dateLabel: "Actualización · 2026-12-22",
  eyebrow: "[ privacidad ] · 14 secciones",
  h1: "Política",
  h1Accent: "de privacidad",
  intro: "Qué datos recopilamos, por qué los tratamos, quién tiene acceso a ellos y cómo puede ejercer sus derechos. De conformidad con el RGPD.",
  bindingNote: (
    <>
      Esta traducción se facilita únicamente para su comodidad. La versión jurídicamente vinculante es
      la polaca: en caso de discrepancia, prevalece la <A href="/polityka-prywatnosci">versión polaca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposiciones generales", title: "Disposiciones", accent: "generales",
      body: (
        <>
          <P>
            La presente Política de privacidad establece las normas de tratamiento y protección de los datos personales
            de los Usuarios del sitio web KalkMate.pl (en adelante, «el Sitio»), incluidos la tienda online, el panel de
            cliente, el asistente del chat, el blog y los servicios disponibles desde la calculadora KalkMate
            (en conjunto, «los Servicios»).
          </P>
          <Gap>
            <P>
              El Responsable concede especial importancia al respeto de la privacidad de los Usuarios
              y a la seguridad de sus datos personales. Los datos personales se tratan de conformidad con el
              Reglamento (UE) 2016/679 del Parlamento Europeo y del Consejo, de 27 de abril de 2016
              (RGPD), y con la legislación polaca, incluida la Ley polaca de comunicaciones electrónicas de 12 de julio de 2024
              (en lo relativo a las cookies y al marketing electrónico).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Responsable del tratamiento", title: "Responsable", accent: "del tratamiento",
      body: (
        <>
          <P>
            El responsable del tratamiento de los datos personales recopilados a través del Sitio es <B>Kacper Popko</B>,
            que ejerce su actividad económica bajo el nombre comercial <B>KAJPA Kacper Popko</B> (en adelante, «el Responsable»):
          </P>
          <CompanyBox
            rows={[
              { label: "NIF polaco (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Domicilio social", value: "ul. Zastawie I 37, 16-070 Choroszcz, Polonia" },
              { label: "Nombre abreviado", value: "KAJPA", mono: true },
              { label: "Correo electrónico", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Teléfono", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              El Responsable no ha designado un delegado de protección de datos. Puede ponerse en contacto con el
              Responsable en materia de tratamiento de datos personales a través de:
            </P>
          </Gap>
          <UL>
            <li>correo electrónico: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>teléfono: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>el formulario de contacto disponible en el sitio web.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Datos recopilados", title: "Datos", accent: "recopilados",
      body: (
        <>
          <P>
            Tratamos las categorías de datos que se describen a continuación. Las finalidades, las bases jurídicas y los
            plazos de conservación se resumen en las secciones 4 y 5, y los destinatarios, en la sección 6.
          </P>

          <SubH>3.1. Datos facilitados por usted (pedido, cuenta, contacto)</SubH>
          <UL>
            <li>nombre y apellidos, dirección de correo electrónico, número de teléfono,</li>
            <li>la dirección del punto de recogida InPost (taquilla automática Paczkomat) o, en caso de envío al extranjero, la dirección de entrega (calle, código postal, localidad, país),</li>
            <li>la personalización de su unidad: el código de desbloqueo de IA que elija y el nombre o apodo impreso en la etiqueta del dispositivo,</li>
            <li>el código de descuento o de socio utilizado en el pedido,</li>
            <li>
              al crear una cuenta: dirección de correo electrónico, contraseña (solo conservamos su hash bcrypt) y,
              opcionalmente, su nombre; al iniciar sesión con Google, la dirección de correo electrónico, el nombre y la foto
              de perfil facilitados por Google,
            </li>
            <li>los contenidos guardados en su cuenta: notas y pruebas sincronizadas con la calculadora, conversaciones de AI Chat en el panel (incluidas las imágenes adjuntas), el modelo de IA y el idioma elegidos,</li>
            <li>el contenido de su correspondencia con nosotros (correo electrónico, formulario de contacto, reclamación).</li>
          </UL>

          <SubH>3.2. Estadísticas de visitas (sin cookies)</SubH>
          <P>Cuando se muestra una página, su navegador envía un breve mensaje a nuestro servidor. Registramos:</P>
          <UL>
            <li>un hash de su dirección IP: 16 caracteres de un hash SHA-256 con una clave secreta; la dirección IP en sí no se conserva,</li>
            <li>información sobre el navegador (user agent), la dirección de la página visitada (sin parámetros que contengan tokens o datos de pago) y el dominio,</li>
            <li>
              en la primera página de una visita: la página de procedencia (referrer), los parámetros de campaña de la dirección
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) y si la dirección contenía un
              identificador de clic en un anuncio (p. ej., <Mono>gclid</Mono>, <Mono>fbclid</Mono>; el valor en sí no se
              conserva); a partir de ello determinamos la fuente del tráfico (buscador, anuncio, redes sociales, correo
              electrónico, chat de IA, enlace de recomendación, visita directa).
            </li>
          </UL>
          <P>
            Este mecanismo no guarda ni lee nada en su dispositivo. Si su navegador envía la señal «Do Not Track», las visitas
            no se registran. El hash de la IP es un dato seudonimizado: lo tratamos como dato personal. Conservamos estos datos
            durante 180 días.
          </P>

          <SubH>3.3. Analítica anónima de compras</SubH>
          <P>
            Para entender en qué paso los clientes abandonan la compra, contabilizamos eventos anónimos: visualización de la
            página de destino, visualización de la sección de compra, profundidad de desplazamiento (25/50/75/100%), secciones
            vistas, clics en botones marcados, preguntas frecuentes abiertas, apertura y envío del formulario de pedido, cambio
            de cantidad o de país, resultado de la comprobación de un código de descuento (sin el código en sí), tipo de error
            del formulario, cierre de la ventana de pedido, inicio de un pago y resultado del regreso desde la pasarela de pago (pagado / pendiente / error). Con cada evento conservamos únicamente: el idioma
            de la página, el tipo de dispositivo (teléfono/ordenador), el país de entrega seleccionado en el formulario, el
            proveedor de pago, el tiempo aproximado transcurrido desde la carga de la página, el canal de tráfico, el nombre de
            la campaña y su medio (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            No conservamos direcciones IP, user agents, ningún identificador de una persona, dispositivo o sesión, datos de
            formularios ni cookies: los eventos de una misma persona no pueden vincularse entre sí. Estos datos no permiten
            identificarle, por lo que se recopilan con independencia de su elección en el banner de cookies. Se eliminan
            automáticamente transcurridos 395 días (13 meses).
          </P>

          <SubH>3.4. Origen del pedido</SubH>
          <P>
            Cuando realiza un pedido, registramos cómo nos encontró: la primera y la última visita (canal, fuente, medio,
            campaña, primera página visitada, fecha). Si ha dado su consentimiento a las cookies analíticas, su navegador
            recuerda esta información (clave <Mono>km-attr</Mono>, hasta 90 días) y la envía con el pedido. Sin dicho
            consentimiento no se guarda nada en su dispositivo y determinamos la fuente comparando el hash de la IP del pedido
            con las estadísticas de visitas de los últimos 30 días (punto 3.2). Conservamos el origen junto con los datos del
            pedido y lo utilizamos únicamente para evaluar los canales de venta y liquidar el programa de socios, no con fines
            publicitarios ni de elaboración de perfiles.
          </P>

          <SubH>3.5. Datos de transacciones</SubH>
          <UL>
            <li>historial de pedidos, estado de ejecución, números de envío y estado del seguimiento,</li>
            <li>
              datos de pago, tratados por Przelewy24 (BLIK, transferencia, tarjeta) y Stripe (tarjetas y otros métodos
              indicados en el formulario de pago, p. ej., Klarna, para pedidos internacionales y paquetes de tokens de IA);
              nunca recibimos ni conservamos los números completos de las tarjetas de pago,
            </li>
            <li>facturas y tiques fiscales,</li>
            <li>información sobre el saldo, las compras y las activaciones de tokens de IA (incluidos los códigos de licencia de la caja que se hayan activado).</li>
          </UL>
          <P>
            Tras una compra realizada con éxito, puede aparecer la ventana «Reseñas de Clientes de Google» preguntándole si
            desea recibir de Google una encuesta sobre su compra. Para mostrarla, transmitimos al script de Google su dirección
            de correo electrónico, el número de pedido, el país de entrega y la fecha estimada de entrega. Google envía la
            encuesta solo si usted lo acepta en dicha ventana; a partir de ese momento, Google trata los datos como responsable
            independiente conforme a la{" "}
            <A href="https://policies.google.com/privacy">Política de privacidad de Google</A>.
          </P>

          <SubH>3.6. Chat con el asistente de IA en el sitio web</SubH>
          <P>Cuando inicia una conversación en la ventana de chat del sitio web (Términos y condiciones, §8), tratamos:</P>
          <UL>
            <li>la dirección de correo electrónico indicada al iniciar la conversación,</li>
            <li>el contenido de sus mensajes y de las respuestas del asistente, con fecha y hora,</li>
            <li>la dirección de la página desde la que se envió el mensaje, el idioma de la página y la información sobre el navegador (user agent),</li>
            <li>
              <B>solo si ha aceptado las cookies analíticas</B>: el recorrido de su visita al sitio web (páginas visitadas y
              secciones vistas, con la hora) y un identificador de la conversación que se añade a la grabación de la sesión en
              Microsoft Clarity; gracias a ello podemos ver lo que buscaba y responderle mejor. Sin este consentimiento no se
              recopila el recorrido de la visita.
            </li>
          </UL>
          <P>
            La comprobación «No soy un robot» realiza un cálculo en su navegador: no utiliza servicios de terceros ni guarda
            cookies. La conversación (sin su dirección de correo electrónico) se transmite al proveedor del modelo de IA
            —Anthropic (Claude), con OpenRouter como alternativa (véase la sección 6)— únicamente para generar la respuesta.
          </P>

          <SubH>3.7. Fotos de ejercicios y soluciones de la calculadora KalkMate</SubH>
          <P>
            Cuando resuelve un ejercicio con una calculadora KalkMate vinculada a su cuenta, la calculadora envía a nuestro
            servidor una foto del ejercicio tomada con la cámara integrada (archivo JPEG) o el texto del ejercicio introducido
            con el teclado. Tratamos:
          </P>
          <UL>
            <li>la foto del ejercicio o el texto introducido y la solución generada, con fecha y hora,</li>
            <li>los ajustes de la calculadora utilizados (idioma de la respuesta, nivel de detalle),</li>
            <li>la vinculación con su cuenta: la foto y la solución se asignan a la cuenta a la que estaba vinculada la calculadora en el momento de enviar el ejercicio,</li>
            <li>el identificador de la calculadora (Device ID), la versión de su firmware, la última dirección IP desde la que se conectó al servidor y un registro técnico de eventos del dispositivo (p. ej., reinicios, errores de Wi-Fi; solo se conservan las entradas más recientes).</li>
          </UL>
          <P>
            La foto sirve para resolver el ejercicio, pero puede contener de forma accidental datos personales, p. ej., su
            letra, un nombre en una hoja de ejercicios o datos de otras personas. <B>Le rogamos que fotografíe únicamente el
            enunciado del ejercicio</B>, sin nombres, firmas, documentos ni otros datos personales.
          </P>
          <P>
            Transmitimos la foto (o el texto del ejercicio) a través de OpenRouter, Inc. (EE. UU.) al proveedor del modelo de
            IA —por defecto, Google (Gemini) o, si en el panel de cliente se ha elegido otro modelo, el proveedor de dicho
            modelo (véanse las secciones 6 y 7)— únicamente para generar la solución. No adjuntamos a la consulta su dirección de
            correo electrónico, su nombre ni el identificador de la calculadora. Esto forma parte del servicio que usted solicita
            (art. 6, apdo. 1, letra b), del RGPD). No utilizamos las fotos de ejercicios ni las soluciones para entrenar modelos de IA.
          </P>
          <P>
            Las fotos se conservan en nuestro servidor. Puede consultarlas junto con el historial de ejercicios en el panel de
            cliente, y las personas autorizadas por el Responsable pueden consultarlas en el panel de administración,
            únicamente para diagnosticar errores, atender sus solicitudes y prevenir abusos (interés legítimo, art. 6, apdo. 1,
            letra f), del RGPD). Las fotos se eliminan automáticamente 180 días después de haberse tomado o antes, al eliminarse
            la cuenta. El historial de ejercicios y soluciones se conserva mientras exista la cuenta y se elimina junto con ella.
            Puede solicitar una eliminación anticipada escribiendo a{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Una calculadora puede pasar a otra cuenta como máximo una vez cada 30 días. Para hacer cumplir esta regla y evitar que se eludan los límites, guardamos junto a la calculadora el identificador de la última cuenta a la que estuvo vinculada y la fecha del último cambio de cuenta, también después de desvincularla (interés legítimo, art. 6, apdo. 1, letra f), del RGPD). El identificador se elimina automáticamente 30 días después de la desvinculación y la fecha, 30 días después del cambio de cuenta. Si elimina su cuenta, el identificador desaparece de inmediato y solo queda la fecha hasta el final de ese plazo. Puede oponerse a este tratamiento escribiendo a{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Ayuda remota en la calculadora</SubH>
          <P>
            Si activa usted mismo la «Ayuda remota» en la calculadora (Ajustes → WiFi y cuenta), durante la sesión enviamos al
            panel de administración una vista en directo de la pantalla de la calculadora y una persona del servicio de
            asistencia puede pulsar teclas a distancia. Durante toda la sesión se muestra un indicador en la esquina de la
            pantalla; la sesión caduca automáticamente. La vista de la pantalla no se archiva: cada nueva imagen sustituye a la anterior.
          </P>

          <SubH>3.9. Boletín y consentimiento de marketing</SubH>
          <P>
            Enviamos el boletín (novedades, promociones y cupones) únicamente a las personas que marcaron el consentimiento
            voluntario: al registrarse, en el formulario de pedido o en el panel de cliente. Como prueba del consentimiento
            conservamos: la dirección de correo electrónico, la fecha, el lugar en que se otorgó, el texto del consentimiento y
            la dirección IP (sin dirección IP en los pedidos sin cuenta). Para el envío utilizamos también su nombre y su idioma,
            y los enlaces del boletín llevan una etiqueta de campaña (<Mono>utm_source=newsletter</Mono>) para que podamos ver el
            número total de visitas procedentes de cada edición. No rastreamos la apertura de los correos.
          </P>
          <P>
            También puede suscribirse al boletín mediante un formulario del sitio web (p. ej., el que ofrece el PDF gratuito
            «30 problemas de la matura»). Esta suscripción se confirma mediante un enlace enviado a la dirección indicada (hasta
            la confirmación conservamos la dirección, el idioma, el origen de la suscripción y la dirección IP; sin confirmación,
            unos 7 días); el consentimiento se registra solo tras la confirmación. Recibe el material tras confirmar, y darse de
            baja no le priva del archivo descargado.
          </P>
          <P>
            En el marco del consentimiento de marketing enviamos también mensajes automáticos: una serie de bienvenida (hasta tres
            mensajes en aproximadamente 7 días desde la suscripción), campañas de temporada (p. ej., antes de la matura o del
            inicio del curso escolar), una invitación al programa «Recomienda a un amigo» y mensajes con códigos de descuento
            personales. El código personal se conserva en nuestra base de datos junto con la dirección de correo electrónico a la
            que está vinculado (el código solo funciona en un pedido realizado con esa dirección), su fecha de caducidad y el
            mensaje del que procede. Los enlaces de estos mensajes llevan una etiqueta del tipo de mensaje
            (<Mono>utm_source=email&amp;utm_medium=flow</Mono>) para que podamos ver el número total de visitas y pedidos procedentes de cada mensaje.
          </P>
          <P>
            Puede retirar el consentimiento en cualquier momento, mediante el enlace «darse de baja» incluido en cada mensaje o
            en el panel de cliente. Sin consentimiento solo enviamos mensajes de servicio (punto 3.15), sin contenido publicitario.
          </P>

          <SubH>3.10. Recordatorios de pago</SubH>
          <UL>
            <li>
              <B>Pedidos con pago mediante BLIK o transferencia (Przelewy24)</B> que siguen sin pagarse: reciben un único
              recordatorio por correo electrónico con un enlace para completar el pago (unas horas después del pedido). Los
              pedidos impagados se cancelan automáticamente transcurridos 30 días.
            </li>
            <li>
              <B>Pagos con tarjeta (Stripe)</B>: si inicia un pago y no lo completa, registramos su dirección de correo
              electrónico, nombre, idioma, país, importe y resumen de la cesta, y enviamos <B>un único</B> recordatorio (entre 2
              y 48 horas después, como máximo uno cada 7 días). Si no tiene un consentimiento de marketing activo (punto 3.9), el
              recordatorio no contiene descuentos ni publicidad (base: interés legítimo). Si lo tiene, el recordatorio puede
              contener un código personal del 5% —válido durante 4 días, de un solo uso, vinculado a su dirección de correo
              electrónico (como máximo un código de este tipo cada 30 días)— y, si el código no se utiliza, un mensaje poco antes
              de que caduque (base: consentimiento). El mensaje contiene un enlace «darse de baja»; recordamos la baja (solo la
              dirección de correo electrónico) para no volver a enviarle recordatorios. Los registros de pagos abandonados se
              eliminan transcurridos 30 días.
            </li>
          </UL>

          <SubH>3.11. Solicitudes de valoración y publicación de opiniones</SubH>
          <P>
            Entre 5 y 14 días después de la entrega de un pedido pagado podemos enviar una única solicitud de valoración (no más
            de una vez cada 60 días por dirección; no escribimos a las direcciones dadas de baja del boletín). Si deja una opinión,
            conservamos la valoración, el texto, la firma (p. ej., «Juan S.»), el idioma y la fecha. Publicamos la opinión en el
            sitio web (con firma, valoración y fecha) solo con el consentimiento que marque en el formulario de opinión y tras
            comprobar que es conforme con los Términos y condiciones. A través del formulario de la tienda solo pueden dejar una
            opinión las personas que han comprado y recibido el producto (enlace del pedido). También publicamos opiniones
            anteriores de clientes recogidas antes del lanzamiento de la tienda (formulario de opiniones, Allegro), con el
            nombre y la inicial del apellido, la localidad, la valoración y la fecha, solo con el consentimiento de sus autores
            (Términos y condiciones, §11).
          </P>

          <SubH>3.12. Programa de socios</SubH>
          <P>
            Si participa en el programa de socios (Términos y condiciones, §9), tratamos su código de socio, los pedidos
            realizados con su código (sin datos de los compradores: usted solo ve el número y el valor), las comisiones y, para
            los pagos, el nombre del titular de la cuenta, el número de cuenta bancaria (IBAN) y los datos necesarios a efectos
            fiscales. El código de socio procedente de un enlace de recomendación (<Mono>?ref=</Mono>) lo recuerda su navegador
            durante un máximo de 30 días para que el descuento se aplique al realizar el pedido (sección 9).
          </P>

          <SubH>3.13. Correspondencia y atención al cliente</SubH>
          <P>
            Los mensajes enviados a <Mono>kontakt@kalkmate.pl</Mono> o a través del formulario de contacto se conservan en
            nuestro buzón. Para responder más rápido, podemos preparar un <B>borrador</B> de respuesta con un modelo de IA
            (Anthropic — Claude, con OpenRouter como alternativa), al que transmitimos el mensaje y los datos de sus pedidos
            necesarios para responder. Una persona siempre lee, corrige y envía el borrador: la IA nunca envía mensajes por sí
            sola ni toma decisiones sobre su caso.
          </P>

          <SubH>3.14. Envíos internacionales y aduanas</SubH>
          <P>
            En los envíos al extranjero transmitimos al transportista el nombre del destinatario, la dirección de entrega, el
            teléfono y el correo electrónico (véase la sección 6). En los envíos fuera de la Unión Europea, el transportista y
            las autoridades aduaneras del país de destino reciben también los documentos aduaneros (descripción y valor de la
            mercancía, datos del destinatario); esto es necesario para la ejecución del contrato.
          </P>

          <SubH>3.15. Mensajes automáticos y registro de envíos</SubH>
          <P>
            Algunos mensajes se envían automáticamente cuando se produce un evento determinado. <B>Mensajes de servicio</B> (sin
            publicidad, para la ejecución del contrato o sobre la base de nuestro interés legítimo en la atención al cliente):
            aviso de que el paquete se está preparando (embalando) y de que ha sido enviado, consejos para configurar y utilizar
            la calculadora tras la entrega, aviso de saldo bajo de tokens de IA en su cuenta (como máximo una vez cada 30 días),
            mensajes relativos a una tarjeta regalo y a la recompensa del programa «Recomienda a un amigo», y mensajes para los
            socios del programa de socios (resúmenes de ventas, recordatorios sobre el saldo disponible para retirar; los
            resúmenes pueden desactivarse en el panel). <B>Mensajes de marketing</B> (serie de bienvenida, campañas de temporada,
            invitación a «Recomienda a un amigo», códigos de descuento personales): se envían únicamente con un consentimiento
            activo (punto 3.9).
          </P>
          <P>
            Cada envío se anota en un registro: dirección de correo electrónico, tipo de mensaje, identificador del evento (p.
            ej., número de pedido), idioma, estado y fecha. El registro garantiza que el mismo mensaje no se envíe dos veces, nos
            permite demostrar que un mensaje de marketing se envió con un consentimiento válido y sirve para contabilizar los
            envíos. No rastreamos la apertura de los correos (sin píxeles de seguimiento).
          </P>

          <SubH>3.16. Aviso de disponibilidad</SubH>
          <P>
            Si se inscribe mediante el formulario «Avísame cuando esté disponible», conservamos su dirección de correo
            electrónico, el producto, el idioma y la fecha de inscripción únicamente para enviarle un mensaje cuando el producto
            vuelva a estar a la venta (base: art. 6, apdo. 1, letra b), del RGPD — servicio prestado a petición suya). La
            inscripción no constituye consentimiento para el boletín. Eliminamos la dirección tras el envío del aviso y, a más
            tardar, 180 días después de la inscripción; antes, a petición suya.
          </P>

          <SubH>3.17. Tarjetas regalo</SubH>
          <P>
            Al comprar una tarjeta regalo tratamos el nombre y la dirección de correo electrónico del comprador, el nombre y la
            dirección de correo electrónico del destinatario, la dedicatoria, el valor de la tarjeta, la fecha de envío elegida,
            los datos de pago y el código de la tarjeta. La dirección del destinatario se utiliza únicamente para enviarle la
            tarjeta el día elegido (y los posibles mensajes de servicio relativos a dicha tarjeta); no se añade al boletín. Al
            facilitar los datos del destinatario, el comprador debe informarle de ello; el destinatario puede ejercer sus
            derechos en cualquier momento (sección 8).
          </P>

          <SubH>3.18. Programa «Recomienda a un amigo»</SubH>
          <P>
            El cliente que tenga una cuenta y un pedido pagado recibe un código de recomendación personal. Cuando alguien realiza
            un pedido con ese código, registramos la vinculación: código, número de pedido, cuenta o dirección de correo
            electrónico de la persona recomendada, número de tokens y estado de la recompensa (pendiente / concedida / anulada).
            Comprobamos si la persona recomendada compra por primera vez y que no se trata de una autorrecomendación. En el panel,
            la persona que recomienda solo ve el número de recomendaciones y de recompensas, sin los datos de las personas
            recomendadas. Base: art. 6, apdo. 1, letra b), del RGPD (condiciones del programa, Términos y condiciones, §13).
          </P>
          <P>
            El alquiler de la calculadora y la verificación de identidad para el alquiler sin fianza se ofrecen únicamente en
            Polonia y se describen en la <A href="/polityka-prywatnosci#sek-3">versión polaca</A> de esta política.
          </P>
          <SubH>3.19. Aplicación móvil KalkMate (Bluetooth)</SubH>
          <P>
            La aplicación móvil KalkMate (iOS y Android) se conecta a su calculadora mediante Bluetooth Low Energy.
            Permite que la calculadora envíe ejercicios a través de la conexión a internet del teléfono cuando no
            tiene Wi-Fi («Internet a través del teléfono»), así como cambiar los ajustes de la calculadora, consultar
            el historial, las notas y las pruebas guardados en ella, editar notas y actualizar el software de la
            calculadora. Las funciones Bluetooth funcionan sin cuenta ni inicio de sesión; iniciar sesión en su cuenta
            KalkMate en la aplicación es opcional (véase más abajo).
          </P>
          <UL>
            <li>
              <B>Emparejamiento.</B> El teléfono solo se conecta a la calculadora con la que se ha emparejado mediante
              el código mostrado en la pantalla de la calculadora (el modo de emparejamiento se activa en el menú de
              la calculadora). La conexión Bluetooth está cifrada. La calculadora recuerda como máximo 3 teléfonos
              emparejados; puede eliminarlos en la calculadora, y el restablecimiento de fábrica los elimina todos.
            </li>
            <li>
              <B>Internet a través del teléfono, sin acceso al contenido.</B> La calculadora cifra su conexión con
              nuestro servidor (TLS) en todo el trayecto, desde la calculadora hasta el servidor. La aplicación solo
              reenvía datos cifrados y únicamente a los servidores de KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>):
              ni la aplicación ni el teléfono tienen acceso al contenido del ejercicio, a la foto, a la solución ni a
              las credenciales de la calculadora, y no los almacenan. El ejercicio se trata exactamente igual que por
              Wi-Fi (punto 3.7).
            </li>
            <li>
              <B>Qué registramos en el servidor.</B> Para un ejercicio enviado a través del teléfono registramos
              además que llegó a través de la aplicación, así como la plataforma y la versión de la aplicación (p.
              ej., <Mono>ios/1.0.0</Mono>), junto con el identificador de la calculadora. La última dirección IP de la
              calculadora es entonces la dirección de la red que utiliza el teléfono. Esto sirve para estadísticas,
              diagnóstico de errores y prevención de abusos (límites de solicitudes). Para una actualización de
              software, la aplicación descarga el archivo directamente de nuestro servidor con un tique válido durante
              24 horas emitido para su calculadora; el servidor ve entonces la dirección IP del teléfono y el
              identificador de la calculadora que figura en el tique.
            </li>
            <li>
              <B>Qué se queda en el teléfono.</B> Solo los datos necesarios para volver a conectarse: las claves de
              emparejamiento Bluetooth (gestionadas por el sistema del teléfono), el identificador y el nombre de la
              calculadora y, si así lo elige, el código de IA en el almacenamiento protegido del sistema (Llavero de
              iOS / Android Keystore), desbloqueado con biometría o con el código del teléfono y excluido de las
              copias de seguridad. La aplicación solo muestra el historial, las notas y las pruebas leyéndolos de la
              calculadora y no los guarda en el teléfono. El archivo de actualización se conserva temporalmente y se
              elimina tras la instalación, a más tardar a los 7 días. La aplicación no contiene anuncios ni
              herramientas de analítica.
            </li>
            <li>
              <B>Cuenta KalkMate en la aplicación (iOS, opcional).</B> Puede iniciar sesión en la aplicación en la
              misma cuenta que utiliza en kalkmate.pl (con su correo electrónico y contraseña o con «Iniciar sesión
              con Apple»), así como crear una cuenta, restablecer la contraseña (le enviamos el enlace por correo
              electrónico) y <B>eliminar la cuenta directamente en la aplicación</B> (con el mismo alcance que en el
              panel, sección 8). Una vez iniciada la sesión, la aplicación descarga de nuestro servidor y muestra los
              datos de su cuenta: perfil, pedidos y estado del envío, calculadoras vinculadas, saldo e historial de
              tokens de IA, historial de soluciones, notas y pruebas, su código «Recomienda a un amigo», datos del
              programa de socios y ajustes de las notificaciones por correo electrónico, igual que el panel web, sin
              guardarlos de forma permanente en el teléfono. Con «Iniciar sesión con Apple» recibimos de Apple el
              identificador de su cuenta de Apple (vinculado a su cuenta KalkMate), su dirección de correo electrónico
              y, solo en el primer inicio de sesión y si decide compartirlo, su nombre; si elige «Ocultar mi correo
              electrónico», solo recibimos la dirección de reenvío de Apple (<Mono>…@privaterelay.appleid.com</Mono>),
              a la que enviamos los mensajes relativos a la cuenta. Vinculamos Apple a una cuenta existente solo
              cuando Apple confirma la dirección de correo electrónico. Tras iniciar sesión, la aplicación guarda un
              token de sesión (aleatorio, válido hasta 60 días, renovable) en el Llavero de iOS, solo en este
              dispositivo y sin copia en iCloud; en el servidor guardamos únicamente su hash, el nombre del
              dispositivo y la hora del último uso. Cerrar la sesión, cambiar o restablecer la contraseña o eliminar
              la cuenta invalida la sesión. Al eliminar la cuenta también revocamos el acceso de «Iniciar sesión con
              Apple». La aplicación no vende tokens de IA ni ningún otro contenido: solo muestra el saldo.
            </li>
            <li>
              <B>Notificaciones push (iOS y Android, opcionales).</B> Si tras iniciar sesión permites las
              notificaciones, guardamos en nuestro servidor el token de notificaciones de este teléfono —de Apple
              (APNs) en el iPhone, de Google (Firebase Cloud Messaging) en Android—, vinculado a tu cuenta y a la
              sesión de la aplicación, junto con el idioma de la aplicación y las categorías elegidas (pedidos y
              envíos, tokens de IA, actualizaciones de la calculadora). Las notificaciones se envían a través de
              Apple Push Notification service (iOS) o de Firebase Cloud Messaging de Google (Android) y contienen,
              por ejemplo, el número de pedido, el estado del envío, el saldo de tokens o la versión del software,
              nunca el contenido de tus ejercicios ni de las soluciones. Eliminamos el token al cerrar sesión, al
              eliminar la cuenta o cuando Apple o Google indican que ya no es válido. Puedes desactivar categorías
              en la aplicación (Cuenta → Notificaciones push) y todas las notificaciones en los Ajustes de iOS o
              Android. Base jurídica: art. 6.1.b) RGPD.
            </li>
            <li>
              <B>Permisos.</B> Bluetooth (en Android: «Dispositivos cercanos»; en Android 11 y versiones anteriores el
              sistema exige también el permiso de ubicación para buscar dispositivos Bluetooth, aunque la aplicación
              no lee su ubicación), acceso a internet, notificaciones (opcional; p. ej., que la calculadora está
              enviando un ejercicio a través del teléfono) y ejecución en segundo plano (para que la calculadora pueda
              enviar un ejercicio aunque la aplicación no esté abierta; en Android se muestra entonces una
              notificación permanente). Puede revocar estos permisos en cualquier momento en los ajustes del teléfono;
              la calculadora sigue funcionando por Wi-Fi.
            </li>
          </UL>
          <P>
            La aplicación se descarga de App Store (Apple) o Google Play (Google); los operadores de las tiendas
            tratan los datos relacionados con la descarga y la actualización de la aplicación como responsables
            independientes, conforme a sus propias normas. Base jurídica: art. 6, apdo. 1, letra b), del RGPD
            (servicio que usted solicita) y, en cuanto a las estadísticas y la prevención de abusos, art. 6, apdo. 1,
            letra f), del RGPD (interés legítimo).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Finalidad y base jurídica", title: "Finalidad", accent: "del tratamiento",
      body: (
        <>
          <P>Resumen de las finalidades del tratamiento y de las bases jurídicas correspondientes según el RGPD.</P>
          <BasisTable
            head={["Finalidad del tratamiento", "Base jurídica (RGPD)"]}
            rows={[
              ["Ejecución del contrato de compraventa, incluida la personalización de la unidad (código de IA, nombre en la etiqueta)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Gestión de pagos (Przelewy24, Stripe)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Gestión de la cuenta, inicio de sesión (incluido con Google), notas y pruebas", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Prestación del servicio AI Chat en el panel", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Resolución de ejercicios con la calculadora KalkMate (envío de la foto o del texto del ejercicio al modelo de IA, historial de ejercicios y fotos en el panel de cliente)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Aplicación móvil KalkMate: reenvío de ejercicios cifrados a través del teléfono, ajustes, notas y actualizaciones de la calculadora", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Forma de envío del ejercicio (Wi-Fi / teléfono, versión de la aplicación): estadísticas, diagnóstico, límites de solicitudes", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Conservación y consulta de las fotos de ejercicios para diagnosticar errores, atender solicitudes y prevenir abusos", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Limitación del cambio de cuenta de la calculadora (identificador de la última cuenta, fecha del cambio) para evitar que se eludan los límites", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Ayuda remota en la calculadora (a petición suya)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Chat con el asistente de IA en el sitio web (conversación, correo electrónico, respuesta por correo)", "Art. 6, apdo. 1, letra b), del RGPD (servicio prestado a petición suya)"],
              ["Revisión de las conversaciones del chat para mejorar la atención y el asistente", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Asociación del recorrido de la visita y de la grabación de Clarity a la conversación", "Art. 6, apdo. 1, letra a), del RGPD (consentimiento a las cookies analíticas)"],
              ["Envío de productos, incluidos los envíos internacionales y el despacho de aduanas", "Art. 6, apdo. 1, letras b) y c), del RGPD"],
              ["Determinación, ejercicio y defensa de reclamaciones", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Tramitación de reclamaciones y correspondencia, incluidos los borradores de respuesta preparados con IA", "Art. 6, apdo. 1, letras b), c) y f), del RGPD"],
              ["Emisión de facturas y tiques, llevanza de la contabilidad", "Art. 6, apdo. 1, letra c), del RGPD (obligación legal)"],
              ["Programa de socios (código, comisiones, pagos)", "Art. 6, apdo. 1, letras b) y c), del RGPD"],
              ["Boletín e información comercial por correo electrónico", "Art. 6, apdo. 1, letra a), del RGPD (consentimiento) en relación con el art. 398 de la Ley polaca de comunicaciones electrónicas"],
              ["Conservación de las pruebas del consentimiento de marketing y de la lista de direcciones dadas de baja", "Art. 6, apdo. 1, letras c) y f), del RGPD (responsabilidad proactiva)"],
              ["Recordatorio de un pedido impagado (Przelewy24)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Un único recordatorio de un pago con tarjeta no completado (Stripe) sin descuento", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo; posibilidad de darse de baja)"],
              ["Recordatorio de un pago no completado con código de descuento personal, serie de bienvenida, campañas de temporada, invitación a «Recomienda a un amigo»", "Art. 6, apdo. 1, letra a), del RGPD (consentimiento) en relación con el art. 398 de la Ley polaca de comunicaciones electrónicas"],
              ["Código de descuento personal vinculado a una dirección de correo electrónico (comprobación al pagar)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Mensajes de servicio automáticos (envío, consejos tras la compra, saldo bajo de tokens, mensajes para socios)", "Art. 6, apdo. 1, letras b) y f), del RGPD"],
              ["Registro de mensajes automáticos (protección frente a duplicados, responsabilidad proactiva respecto de los consentimientos)", "Art. 6, apdo. 1, letras c) y f), del RGPD"],
              ["Aviso de disponibilidad", "Art. 6, apdo. 1, letra b), del RGPD (servicio prestado a petición suya)"],
              ["Tarjeta regalo (comprador y destinatario)", "Art. 6, apdo. 1, letra b), del RGPD; datos del destinatario: art. 6, apdo. 1, letra f), del RGPD (entrega de la tarjeta)"],
              ["Programa «Recomienda a un amigo» (código, descuento, recompensa en tokens)", "Art. 6, apdo. 1, letra b), del RGPD"],
              ["Solicitud de valoración tras la entrega", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Publicación de una opinión con firma", "Art. 6, apdo. 1, letra a), del RGPD (consentimiento)"],
              ["Estadísticas de visitas sin cookies (hash de la IP, página, fuente del tráfico)", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Determinación del origen del pedido a partir de las estadísticas de visitas", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
              ["Registro de la fuente de tráfico en el navegador (km-attr) y Microsoft Clarity", "Art. 6, apdo. 1, letra a), del RGPD (consentimiento a las cookies analíticas)"],
              ["Analítica anónima de compras (embudo)", "Datos anónimos: el RGPD no es aplicable"],
              ["Copias de seguridad, seguridad, limitación de solicitudes, prevención de abusos", "Art. 6, apdo. 1, letra f), del RGPD (interés legítimo)"],
            ]}
          />
          <Gap>
            <P>
              La facilitación de los datos es voluntaria, pero necesaria para celebrar y ejecutar el contrato (p. ej., no
              podemos enviar un pedido sin una dirección de entrega). La facilitación de datos para el boletín y las opiniones
              es totalmente voluntaria.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Plazo de conservación", title: "Plazo", accent: "de conservación",
      body: (
        <>
          <P>
            Conservamos los datos personales durante los plazos exigidos por la ley o durante el tiempo necesario para cumplir
            las finalidades del tratamiento:
          </P>
          <ULWide>
            <li><B>Datos de transacciones, facturas y tiques:</B> 5 años desde el final del año natural en que nació la obligación tributaria.</li>
            <li><B>Datos relativos al contrato:</B> durante la vigencia del contrato y durante el tiempo exigido por la ley (p. ej., 6 años en relación con la prescripción de las acciones).</li>
            <li><B>Origen del pedido:</B> junto con los datos del pedido.</li>
            <li><B>Cuenta, notas, pruebas:</B> hasta la eliminación de la cuenta (puede hacerlo usted mismo en el panel). Los pedidos se conservan entonces sin vinculación con la cuenta, en la medida exigida por la ley.</li>
            <li><B>Datos relacionados con los tokens de IA</B> (saldo, compras de paquetes, códigos activados)<B>:</B> mientras exista la cuenta y durante 3 años tras su eliminación.</li>
            <li><B>Historial de AI Chat:</B> hasta que el usuario elimine la conversación o la cuenta.</li>
            <li><B>Fotos de ejercicios de la calculadora:</B> 180 días desde que se tomó la foto; después se eliminan automáticamente; antes, al eliminarse la cuenta o a petición suya.</li>
            <li><B>Forma de envío del ejercicio</B> (Wi-Fi / teléfono, versión de la aplicación)<B>:</B> junto con el historial de ejercicios; la última forma de conexión de la calculadora, junto con los datos de la calculadora.</li>
            <li><B>Historial de ejercicios y soluciones de la calculadora</B> (texto introducido del ejercicio, solución, fecha)<B>:</B> mientras exista la cuenta; se elimina junto con la cuenta o antes, a petición suya.</li>
            <li><B>Vinculación de la calculadora a una cuenta:</B> identificador de la última cuenta: 30 días después de desvincular la calculadora (si se elimina la cuenta, se borra de inmediato); fecha del último cambio de cuenta: 30 días desde el cambio.</li>
            <li><B>Estadísticas de visitas</B> (hash de la IP, navegador, páginas, fuente del tráfico)<B>:</B> 180 días; después se eliminan automáticamente.</li>
            <li><B>Analítica anónima de compras:</B> 395 días (13 meses); después se elimina automáticamente.</li>
            <li><B>Microsoft Clarity</B> (solo con consentimiento)<B>:</B> conforme a las normas de Microsoft: grabaciones de sesiones, por lo general, hasta 30 días; datos agregados, hasta 13 meses.</li>
            <li><B>Boletín:</B> hasta la retirada del consentimiento. Las pruebas del consentimiento y de su retirada se conservan durante el plazo de prescripción de las acciones (hasta 6 años) o hasta la eliminación de la cuenta; la dirección dada de baja del boletín o de los recordatorios permanece en la lista de bajas para que no volvamos a escribirle.</li>
            <li><B>Pagos con tarjeta no completados:</B> 30 días.</li>
            <li><B>Registro de mensajes automáticos:</B> 24 meses desde el envío; después se elimina automáticamente.</li>
            <li><B>Códigos de descuento personales vinculados a una dirección de correo electrónico:</B> la dirección se desvincula automáticamente del código 24 meses después de su caducidad; un código utilizado en un pedido permanece en los datos del pedido.</li>
            <li><B>Inscripciones en «Avísame cuando esté disponible»:</B> hasta el envío del aviso, como máximo 180 días.</li>
            <li><B>Suscripciones al boletín no confirmadas:</B> hasta la caducidad del enlace de confirmación (7 días); después se eliminan automáticamente (a más tardar, al día siguiente).</li>
            <li><B>Tarjetas regalo:</B> como los datos de transacciones: 5 años desde el final del año natural en que se pagó la tarjeta.</li>
            <li><B>Programa «Recomienda a un amigo»:</B> mientras exista la cuenta de la persona que recomienda; los datos de la recompensa (tokens), como los datos relacionados con los tokens de IA.</li>
            <li><B>Opiniones:</B> la opinión publicada, hasta su eliminación a petición suya (o por nuestra parte); los demás datos de la solicitud de valoración, junto con los datos del pedido.</li>
            <li><B>Conversaciones del chat del sitio web</B> (correo electrónico, contenido, recorrido de la visita)<B>:</B> 12 meses desde el último mensaje de la conversación; después se eliminan automáticamente; antes, a petición suya.</li>
            <li><B>Correspondencia por correo electrónico:</B> durante el tiempo necesario para tramitar el asunto y, después, hasta que prescriban las posibles acciones.</li>
            <li><B>Programa de socios:</B> mientras dure la participación; los datos de los pagos, 5 años desde el final del ejercicio fiscal.</li>
            <li><B>Copias de seguridad de la base de datos:</B> copias en el servidor, 30 días (siempre, como mínimo, las 7 más recientes); copias fuera del servidor (en un servidor privado propio del Responsable en Polonia), 90 días. Los datos eliminados de la base de datos desaparecen de las copias a medida que estas rotan.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Comunicación de datos", title: "Destinatarios", accent: "",
      body: (
        <>
          <P>Los datos personales pueden comunicarse a las siguientes categorías de destinatarios:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań, Polonia – operador de pagos BLIK, transferencias y tarjetas.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irlanda) – operador de pagos con tarjeta y otros métodos en los pedidos internacionales y los paquetes de tokens de IA. Si elige el pago aplazado <B>Klarna</B>, Klarna trata sus datos como responsable independiente (también para evaluar la solvencia).</li>
            <li><B>InPost</B> – entrega en taquillas automáticas Paczkomat; el mapa de selección de taquillas (InPost Geowidget) se carga desde los servidores de InPost solo cuando lo abre en el formulario de pedido.</li>
            <li><B>Intermediarios de envío y transportistas</B> – Base Courier (antes BLPaczka) y Furgonetka (reserva de envíos) y los transportistas que entregan el paquete (InPost, DPD, UPS, GLS y otros indicados en el aviso de envío); en los envíos fuera de la UE, también los agentes y las autoridades aduaneras del país de destino.</li>
            <li><B>Proveedor de alojamiento de correo electrónico</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Polonia (KRS 0000939910, NIP 9721323212) (envío de correos transaccionales y del boletín, buzón kontakt@kalkmate.pl).</li>
            <li><B>Proveedor del servidor (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Polonia (KRS 0000220286, NIP 8992520556), centro de datos en Milán (Italia, UE) (almacenamiento de la base de datos, de las fotos de ejercicios y de los archivos del Sitio).</li>
            <li><B>OpenRouter, Inc.</B> (EE. UU.) – intermediario en el acceso a modelos de IA; recibe los mensajes de AI Chat del panel y las fotos y los textos de ejercicios enviados desde la calculadora KalkMate (punto 3.7) y, como alternativa, los mensajes del chat del sitio web. No le transmitimos su dirección de correo electrónico.</li>
            <li><B>Proveedores de modelos de IA</B> (a través de OpenRouter) – por defecto, Google (Gemini); si en el panel de cliente se ha elegido otro modelo, su proveedor (actualmente pueden elegirse, entre otros, modelos de Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI y Perplexity) o la entidad que pone dicho modelo a disposición por encargo de OpenRouter. Reciben el contenido de la consulta, incluida la foto o el texto del ejercicio de la calculadora, únicamente para generar la respuesta; hemos desactivado en la configuración de OpenRouter el uso de las consultas para entrenar modelos, y los modelos DeepSeek y Qwen los sirven proveedores elegidos por OpenRouter, no sus desarrolladores chinos.</li>
            <li><B>Anthropic, PBC</B> (EE. UU.) – modelo de IA Claude: respuestas en el chat del sitio web (punto 3.6), borradores de respuesta a la correspondencia (punto 3.13) y traducción de los contenidos del boletín.</li>
            <li><B>Google</B> – inicio de sesión con una cuenta de Google (si lo elige), la ventana «Reseñas de Clientes de Google» tras una compra (punto 3.5) y la entrega de notificaciones push en Android: Firebase Cloud Messaging (si las activa, punto 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – herramienta analítica (mapas de calor, grabaciones de sesiones) utilizada únicamente tras el consentimiento a las cookies analíticas; véase la sección 9.</li>
            <li><B>Proveedor del software de contabilidad</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varsovia, Polonia (KRS 0000424600, NIP 5222885734) — sistema de contabilidad en línea (contabilidad, datos de facturas).</li>
            <li><B>Entidades autorizadas por ley</B> – autoridades públicas, incluidas las autoridades tributarias y aduaneras, y tribunales (cuando así lo exija la legislación).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Las entidades que tratan datos por nuestro encargo lo hacen sobre la base de contratos de encargo del tratamiento
              y están obligadas a mantener la confidencialidad de los datos y a aplicar medidas de seguridad adecuadas. Los
              operadores de pago, los transportistas, Google (en el caso de la encuesta), Klarna y las autoridades públicas
              pueden ser responsables independientes; en tal caso, tratan los datos conforme a sus propias normas. No vendemos
              datos personales.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Transferencias fuera del EEE", title: "Transferencias", accent: "fuera del EEE",
      body: (
        <>
          <P>
            Algunos destinatarios (entre ellos, OpenRouter, Anthropic, los proveedores de modelos de IA, Google, Microsoft y las
            empresas estadounidenses del grupo Stripe) pueden tratar datos fuera del Espacio Económico Europeo (EEE), en
            particular en los EE. UU. En tales casos:
          </P>
          <UL>
            <li>la transferencia se basa en una decisión de adecuación de la Comisión Europea (para las entidades certificadas en el marco del EU-US Data Privacy Framework) o en cláusulas contractuales tipo aprobadas por la Comisión Europea,</li>
            <li>cuando un pedido se envía a un país fuera del EEE, transmitimos los datos del destinatario al transportista y a las autoridades aduaneras de dicho país porque es necesario para la ejecución del contrato (art. 49, apdo. 1, letra b), del RGPD).</li>
          </UL>
          <Gap>
            <P>Puede obtener una copia de las garantías aplicadas escribiendo a <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Derechos de los usuarios", title: "Derechos", accent: "de los usuarios",
      body: (
        <>
          <P>De conformidad con el RGPD, usted tiene los siguientes derechos:</P>

          <SubH>8.1. Acceso a los datos — art. 15 del RGPD</SubH>
          <P>
            Tiene derecho a obtener confirmación de si estamos tratando sus datos personales y, en tal caso, a acceder a ellos
            y a obtener una copia.
          </P>

          <SubH>8.2. Rectificación — art. 16 del RGPD</SubH>
          <P>Tiene derecho a solicitar la rectificación sin demora de los datos inexactos o que se completen los datos incompletos.</P>

          <SubH>8.3. Supresión («derecho al olvido») — art. 17 del RGPD</SubH>
          <P>
            En determinados casos, tiene derecho a solicitar la supresión de sus datos personales. Puede eliminar su cuenta usted
            mismo en el panel de cliente: en tal caso eliminamos la cuenta, las notas, las pruebas, las conversaciones de AI Chat,
            el historial de ejercicios y las fotos de la calculadora, así como los consentimientos; los pedidos se conservan en
            la medida exigida por la ley.
          </P>

          <SubH>8.4. Limitación del tratamiento — art. 18 del RGPD</SubH>
          <P>En determinadas situaciones, puede solicitar la limitación del tratamiento de sus datos.</P>

          <SubH>8.5. Portabilidad de los datos — art. 20 del RGPD</SubH>
          <P>
            Tiene derecho a recibir sus datos en un formato estructurado, de uso común y de lectura mecánica, y a transmitirlos
            a otro responsable del tratamiento.
          </P>

          <SubH>8.6. Oposición — art. 21 del RGPD</SubH>
          <P>
            Tiene derecho a oponerse al tratamiento con fines de marketing o sobre la base de un interés legítimo (p. ej.,
            estadísticas de visitas, determinación del origen del pedido, recordatorios de pago, solicitudes de valoración,
            mensajes de servicio automáticos). Puede darse de baja de los recordatorios de pago y de las solicitudes de
            valoración mediante el enlace incluido en el mensaje.
          </P>

          <SubH>8.7. Retirada del consentimiento — art. 7, apdo. 3, del RGPD</SubH>
          <P>
            Si el tratamiento se basa en el consentimiento, puede retirarlo en cualquier momento (boletín: enlace «darse de baja»
            o panel de cliente; cookies analíticas: sección 9; publicación de una opinión: por correo electrónico). La retirada
            no afecta a la licitud del tratamiento anterior a ella.
          </P>

          <SubH>8.8. Reclamación ante la autoridad de control — art. 77 del RGPD</SubH>
          <P>
            Tiene derecho a presentar una reclamación ante el Presidente de la Oficina de Protección de Datos Personales (PUODO)
            en Polonia o ante la autoridad de control de su país de residencia si considera que el tratamiento de sus datos
            infringe el RGPD.
          </P>
          <InfoBox title="PUODO · contacto">
            ul. Stawki 2, 00-193 Warszawa, Polonia<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Para ejercer los derechos mencionados, póngase en contacto con nosotros por correo electrónico o a través del formulario de contacto.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Qué son las cookies y el almacenamiento del navegador</SubH>
          <P>
            Las cookies son pequeños archivos de texto que se guardan en el dispositivo del usuario al visitar un sitio web. El
            almacenamiento del navegador (localStorage, sessionStorage) funciona de forma similar; a continuación describimos
            ambos conjuntamente.
          </P>

          <SubH>9.2. Categorías y consentimiento</SubH>
          <ULWide>
            <li><B>Necesarias</B> — imprescindibles para las funciones que usted solicita (inicio de sesión, carrito, formulario de pedido, pago, chat, recordar su elección en el banner). No requieren consentimiento.</li>
            <li><B>Analíticas</B> — Microsoft Clarity (mapas de calor, grabaciones de sesiones), registro de la fuente de tráfico y recorrido de la visita asociado a una conversación del chat. Las utilizamos <B>solo después de que haga clic en «Aceptar todas»</B> en el banner de consentimiento.</li>
          </ULWide>
          <P>
            No utilizamos cookies publicitarias ni píxeles de redes publicitarias. Las estadísticas de visitas (punto 3.2) y la
            analítica anónima de compras (punto 3.3) funcionan sin cookies y sin guardar nada en su dispositivo.
          </P>

          <SubH>9.3. Lista de cookies y claves del almacenamiento del navegador</SubH>
          <DataTable
            head={["Nombre", "Tipo", "Finalidad", "Duración", "Categoría"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "su elección en el banner de consentimiento (versión, elección, fecha)", "hasta que se modifique", "necesaria"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "sesión del usuario con sesión iniciada", "30 días", "necesaria"],
              ["next-auth.csrf-token, next-auth.callback-url (también con el prefijo __Host- / __Secure-)", "cookie", "protección CSRF del inicio de sesión, regreso tras iniciar sesión", "sesión del navegador", "necesaria"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "protección del inicio de sesión con Google", "hasta 15 min", "necesaria"],
              ["km_post_auth_redirect", "localStorage", "regreso a la página correcta tras el registro o la confirmación del correo electrónico", "24 h", "necesaria"],
              ["km_cart", "localStorage", "contenido del carrito", "hasta que se vacíe el carrito", "necesaria"],
              ["km_checkout_ctx", "sessionStorage", "país y correo electrónico del formulario durante la redirección al pago", "hasta que se cierre la pestaña", "necesaria"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "prevención del fraude en los pagos con tarjeta: las establece Stripe tras abrir el formulario de pedido (o tras el consentimiento analítico, cuando se muestra el mensaje de pago de Klarna)", "1 año / 30 min", "necesaria"],
              ["km_ref", "localStorage", "código de socio procedente de un enlace de recomendación para que el descuento se aplique al realizar el pedido", "30 días", "necesaria (a petición suya: visita mediante un enlace con código)"],
              ["kalkmate-panel-lang", "localStorage", "idioma del panel de cliente", "hasta que se modifique", "necesaria"],
              ["km-support-chat", "localStorage", "identificador de su conversación en el chat (continuación tras recargar)", "hasta que haga clic en «Terminar»", "necesaria"],
              ["km-support-journey", "sessionStorage", "recorrido de la visita asociado a la conversación del chat (punto 3.6)", "hasta que se cierre la pestaña", "analítica (consentimiento)"],
              ["km-attr", "localStorage", "primera y última fuente de tráfico, enviadas con el pedido (punto 3.4)", "90 días", "analítica (consentimiento)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "reconocimiento de usuarios que regresan, grabaciones de sesiones, mapas de calor", "de la sesión a 1 año (según Microsoft)", "analítica (consentimiento)"],
            ]}
          />
          <P>
            La ventana «Reseñas de Clientes de Google» tras una compra (punto 3.5) carga un script de Google, que puede
            establecer sus propias cookies de Google conforme a la política de Google. El panel de administración (solo para el
            personal) utiliza una cookie de sesión independiente.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity se carga únicamente tras el consentimiento a las cookies analíticas en el banner de consentimiento
            («Aceptar todas»). No grabamos el panel de cliente, las páginas de inicio de sesión y de registro, la vinculación de
            la calculadora ni el formulario de opinión, y la grabación se detiene cuando la dirección de la página contiene
            tokens o datos de pago. Los datos son tratados por Microsoft Corporation de conformidad con la{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">política de privacidad de Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Modificación de su decisión y gestión de las cookies</SubH>
          <P>
            Puede modificar o retirar su consentimiento en cualquier momento mediante el enlace «Configuración de cookies» del
            pie de cada página: el banner de consentimiento volverá a aparecer; tras elegir «Solo esenciales», eliminamos las
            cookies analíticas y los datos guardados en su navegador, y las herramientas analíticas dejan de funcionar. También
            puede bloquear las cookies en la configuración de su navegador; no obstante, desactivar las cookies necesarias puede
            impedir el inicio de sesión, el uso del carrito o la realización de un pedido.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Seguridad de los datos", title: "Seguridad", accent: "",
      body: (
        <>
          <P>Aplicamos medidas técnicas y organizativas adecuadas para proteger los datos personales frente a:</P>
          <UL>
            <li>el acceso no autorizado,</li>
            <li>la pérdida,</li>
            <li>la destrucción,</li>
            <li>la modificación no autorizada,</li>
            <li>la difusión no autorizada.</li>
          </UL>
          <Gap size={5}>
            <P>En particular, aplicamos:</P>
          </Gap>
          <UL>
            <li>cifrado SSL/TLS (HTTPS), también entre la calculadora y el servidor,</li>
            <li>conexión Bluetooth cifrada con la aplicación móvil, disponible solo para teléfonos emparejados con el código mostrado en la pantalla de la calculadora; los ejercicios enviados a través del teléfono están cifrados en todo el trayecto entre la calculadora y el servidor (punto 3.19),</li>
            <li>almacenamiento seguro de las contraseñas (bcrypt con sal),</li>
            <li>protección de las sesiones de usuario (cookies HttpOnly y Secure),</li>
            <li>seudonimización de las direcciones IP en las estadísticas (hash con clave secreta),</li>
            <li>acceso a los datos restringido a las personas autorizadas, con inicio de sesión en dos pasos en el panel de administración,</li>
            <li>límites de solicitudes y protección frente a bots,</li>
            <li>actualizaciones periódicas del software y del sistema,</li>
            <li>supervisión de la seguridad de la infraestructura,</li>
            <li>copias de seguridad diarias de la base de datos, con acceso restringido al Responsable.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatización y elaboración de perfiles", title: "Automatización", accent: "",
      body: (
        <>
          <P>
            En el Sitio no aplicamos decisiones automatizadas, incluida la elaboración de perfiles, que produzcan efectos
            jurídicos en los Usuarios o les afecten significativamente de modo similar.
          </P>
          <Gap>
            <P>
              AI Chat en el panel, la resolución de ejercicios desde la calculadora y el asistente del chat del sitio web son
              herramientas de apoyo que responden a las consultas de los usuarios, pero no toman decisiones automatizadas con
              efectos jurídicos. El recorrido de la visita asociado a una conversación (solo con consentimiento) sirve
              exclusivamente para adaptar la respuesta y mejorar el sitio web. El origen del pedido y las estadísticas de visitas
              se utilizan únicamente para evaluar los canales de venta: no elaboramos con ellos perfiles de clientes ni
              orientamos anuncios. En la ventana del chat le informamos de que está hablando con una IA.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Datos de menores", title: "Datos", accent: "de menores",
      body: (
        <>
          <P>
            El Sitio KalkMate.pl puede ser utilizado por menores de edad (alumnos de educación secundaria). Si el usuario es
            menor de 18 años, la compra de la calculadora y el uso de AI Chat requieren el consentimiento de su padre, madre o
            tutor legal.
          </P>
          <Gap>
            <P>
              No recopilamos conscientemente datos personales de niños menores de 13 años sin el consentimiento de sus
              padres/tutores. Una persona menor de 16 años solo puede consentir el boletín, la publicación de una opinión o las
              cookies analíticas con el consentimiento de su padre, madre o tutor legal.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Cambios en la política", title: "Cambios", accent: "en la política",
      body: (
        <>
          <P>
            La Política de privacidad puede modificarse como consecuencia de la evolución tecnológica, de cambios legislativos
            o de cambios en la actividad del Sitio.
          </P>
          <Gap>
            <P>Informaremos a los Usuarios de cualquier cambio significativo mediante:</P>
          </Gap>
          <UL>
            <li>un aviso en la página principal del Sitio,</li>
            <li>un mensaje de correo electrónico (para los usuarios registrados).</li>
          </UL>
          <Gap>
            <P>
              La versión vigente de la Política de privacidad está siempre disponible en:{" "}
              <A href="/es/polityka-prywatnosci">kalkmate.pl/es/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Historial de cambios</SubH>
          <UL>
            <li><B>2026-12-22</B> — notificaciones push en Android a través de Firebase Cloud Messaging de Google (punto 3.19, sección 6); limitación del cambio de cuenta de la calculadora: identificador de la última cuenta y fecha del cambio (punto 3.7, secciones 4 y 5).</li>
            <li><B>2026-12-21</B> — aplicación móvil KalkMate: Bluetooth, «Internet a través del teléfono», actualizaciones a través del teléfono, permisos, cuenta KalkMate en la aplicación para iOS con «Iniciar sesión con Apple» y eliminación de la cuenta (punto 3.19, secciones 4, 5 y 10).</li>
            <li><B>2026-12-19</B> — mensajes automáticos (de servicio y de marketing) y registro de envíos (punto 3.15), recordatorio de un pago no completado con código del 5% para quienes han dado su consentimiento (punto 3.10), formulario de suscripción al boletín y material «30 problemas de la matura» (punto 3.9), aviso de disponibilidad (punto 3.16), tarjetas regalo (punto 3.17), programa «Recomienda a un amigo» (punto 3.18); nuevos plazos de conservación (sección 5).</li>
            <li><B>2026-12-14</B> — estadísticas de visitas sin cookies, analítica anónima de compras, origen del pedido, boletín y consentimiento de marketing, recordatorios de pago, solicitudes de valoración, Reseñas de Clientes de Google, Anthropic (Claude), transportistas y aduanas, ayuda remota, lista de cookies y del almacenamiento del navegador; corrección de los datos de los proveedores (correo electrónico, base de datos).</li>
            <li><B>2026-12-02</B> — fotos de ejercicios de la calculadora.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Contacto", title: "Contacto", accent: "",
      body: (
        <>
          <P>Puede dirigir cualquier pregunta relativa al tratamiento de datos personales y al ejercicio de sus derechos a:</P>
          <UL>
            <li>Correo electrónico: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Teléfono: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>el <A href="/es/pomoc#kontakt">formulario de contacto</A>{" "}disponible en el sitio web.</li>
          </UL>
          <Gap size={5}>
            <P>Respondemos sin dilación indebida y, en cualquier caso, en el plazo de un mes desde la recepción de la solicitud (art. 12, apdo. 3, del RGPD).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Gracias por su confianza y por utilizar KalkMate.pl. Concedemos especial importancia a la protección de su privacidad
      y a la seguridad de sus datos personales.
    </>
  ),
  footerNote: "Última actualización · 2026-12-22 (notificaciones push en Android)",
  otherDocLabel: "→ Términos y condiciones",
  homeLabel: "← Página principal",
};

export default doc;
