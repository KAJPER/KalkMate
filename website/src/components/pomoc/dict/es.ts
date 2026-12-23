// Słownik strony /pomoc — hiszpański.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const es: Dict = {
  metaTitle: "Ayuda y manual de usuario — KalkMate",
  metaDesc:
    "Manual de usuario de la calculadora KalkMate: primera puesta en marcha, configuración WiFi, modo IA, solución de problemas e historial de firmware.",
  navHome: "← Inicio",
  navPanel: "Panel",
  heroEyebrow: "[ ayuda ] · v3.0",
  heroTitleLine1: "Ayuda &",
  heroTitleAccent: "documentación",
  heroDesc: (v) =>
    `Todo lo que necesitas para empezar: manual, vídeos, preguntas frecuentes y contacto. Contenido actualizado para el firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Primera puesta en marcha" },
    { id: "klawiatura", label: "02 · Navegación con el teclado" },
    { id: "ai", label: "03 · Modo IA" },
    { id: "notatki", label: "04 · Notas y exámenes" },
    { id: "bateria", label: "05 · Batería y carga" },
    { id: "ota", label: "06 · Actualizaciones (OTA)" },
    { id: "problemy", label: "07 · Solución de problemas" },
    { id: "faq", label: "08 · Preguntas frecuentes" },
    { id: "changelog", label: "09 · Changelog del firmware" },
    { id: "kontakt", label: "10 · Contacto" },
  ],
  s1: {
    eyebrow: "01 · Inicio", title: "Primera puesta en marcha.", accent: "puesta en marcha",
    videoLabel: "Vídeo: primera puesta en marcha",
    steps: [
      { title: "Cárgala", body: "El puerto USB-C está bajo la tapa trasera: quita los 2 tornillos de la parte superior trasera y levanta la tapa desde arriba. Conecta el cable incluido a un cargador de ≥5V/1A. Mientras carga se enciende un LED rojo en la placa; la carga completa tarda ~2 h. Dentro, toca solo el puerto." },
      { title: "Enciéndela", body: "Desliza a la derecha el interruptor «F 5/4 CUT», encima de la tecla MC. Tras ~2 s verás la pantalla de bienvenida de KalkMate y después la **pantalla de calculadora** (display digital)." },
      { title: "Abre el menú de IA", body: "En el teclado de la calculadora escribe el **código de desbloqueo** (por defecto `1111`) — solo dígitos, sin operadores entre ellos. La pantalla mostrará brevemente „AI\" y abrirá el menú principal. Solo entonces están disponibles Ajustes y las demás funciones." },
      { title: "Configura el WiFi", body: "Ajustes → WiFi y cuenta → Red WiFi → elige una red de la lista → introduce la contraseña (teclado en pantalla). Necesario para la IA, la sincronización de notas y las actualizaciones OTA." },
      { title: "Vincula tu cuenta", body: "Crea una cuenta en kalkmate.pl (confirma tu email). En la calculadora: Ajustes → WiFi y cuenta → ID equipo + QR — se registrará en el servidor y mostrará un código QR para escanear. Confirma la vinculación en el panel de kalkmate.pl. Sin esto, la calculadora funciona en modo offline." },
    ],
  },
  s2: {
    eyebrow: "02 · Teclado", title: "Navegación con las teclas.", accent: "teclas",
    intro: "El teclado tiene 27 teclas en una disposición de 5×6. En los menús y ajustes te mueves con el **teclado numérico**:",
    note: "En **modo calculadora** las teclas de dígitos y operadores funcionan con normalidad (5 = cinco, 4 = cuatro, etc.). El teclado numérico solo sirve de navegación en menús y ajustes.",
    videoLabel: "Navegación por el teclado en pantalla de la IA",
    legend: { nav: "NAVEGACIÓN", panic: "PANIC", standard: "ESTÁNDAR" },
    keyRows: [
      { key: "8", desc: "Arriba" },
      { key: "2", desc: "Abajo" },
      { key: "4", desc: "Izquierda" },
      { key: "6", desc: "Derecha" },
      { key: "5", desc: "OK / Confirmar", accent: true },
      { key: "C/CE", desc: "Atrás / Cancelar" },
      { key: "MU", desc: "PANIC — vuelve al instante al modo calculadora", accent: true },
      { key: "▶", desc: "En modo calculadora: borrar (backspace)" },
    ],
  },
  s3: {
    eyebrow: "03 · Modo IA", title: "Resolver ejercicios.", accent: "ejercicios",
    intro: "KalkMate envía tu ejercicio a la IA (modelo Gemini a través de nuestro servidor) y devuelve la solución paso a paso. Funciona para **matemáticas, física, química y biología**.",
    steps: [
      { title: "Introduce el código de IA", body: "En modo calculadora escribe los 4 dígitos (por defecto `1111`) sin ninguna operación entre ellos. Se abrirá el menú de IA." },
      { title: "Elige un modo", body: "**[1] Foto camara** — apunta la cámara al ejercicio. Vista previa en directo en la pantalla (indicador de enfoque a la derecha), pulsa `5 (OK)` para hacer la foto y enviarla a la IA.\n\n**[2] Escribir texto** — teclado QWERTY en pantalla: 8/4/6/2 = navegar, 5 = elegir carácter, confirma con el botón OK (máx. 2000 caracteres).\n\n**[3] Historial** — consulta soluciones anteriores (offline). El botón → (derecha) abre la pregunta para editarla y reenviarla a la IA." },
      { title: "Nivel de detalle", body: "En Ajustes → Resolver → Modo solucion elige:", list: ["**Detallado** — paso a paso con explicaciones", "**Solo calc.** — solo fórmulas + pasos", "**Resultado** — solo la respuesta final"] },
      { title: "Leer la respuesta", body: "Con 8 / 2 (arriba/abajo) te desplazas por las respuestas largas. C/CE vuelve al menú. Cada respuesta se guarda automáticamente en el historial." },
    ],
  },
  s4: {
    eyebrow: "04 · Memoria", title: "Notas y exámenes.", accent: "exámenes",
    intro: "KalkMate guarda hasta **50 notas (60 KB)** y **50 exámenes (160 KB)** offline — puedes leerlos incluso sin WiFi. Se editan en kalkmate.pl/panel.",
    steps: [
      { title: "Añádelos en la web", body: "Entra en kalkmate.pl/panel → pestaña Notas / Exámenes → añade el contenido (hasta 4000 caracteres por nota, 30 000 por examen). Admite LaTeX y markdown." },
      { title: "Sincroniza con la calculadora", body: "En la calculadora: Notas → pulsa la flecha abajo (v = sync). Requiere WiFi. Descarga todo lo de tu cuenta." },
      { title: "Lee sin conexión", body: "Tras sincronizar, quedan en la memoria flash de la calculadora — léelos donde quieras. El LaTeX se convierte automáticamente a ASCII en la pantalla OLED (∞ como bitmap, fracciones como `(a)/(b)`, etc.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Batería", title: "Carga y batería.", accent: "Carga",
    note: "La autonomía depende del uso (lo que más consume es el **WiFi y la cámara**); el nivel de batería en % aparece en Ajustes → Bateria. Un reposo automático de la pantalla más corto (p. ej. 1–2 minutos) también ahorra batería — Ajustes → Pantalla → Reposo auto.",
    body: "**Carga**: el puerto USB-C está bajo la tapa trasera. Quita los 2 tornillos de la parte superior trasera y levanta la tapa desde arriba. Sirve cualquier cargador de ≥5V/1A (no requiere PD). El LED rojo de la placa se enciende durante la carga y se apaga al 100 %. La batería está protegida contra sobrecarga (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Capacidad (LiPo)" },
      { val: "~2", unit: "h", label: "Carga completa" },
      { val: "3.7", unit: "V", label: "Tensión nominal" },
      { val: "USB-C", label: "Conector de carga" },
    ],
  },
  s6: {
    eyebrow: "06 · Actualizaciones", title: "OTA — actualizaciones de firmware.", accent: "actualizaciones",
    step1Title: "Comprueba si hay novedades",
    step1: (v) => `Ajustes → Sistema → Actualizacion → OK. La calculadora pregunta al servidor si hay una versión más reciente que la tuya (mostrada como \`v${v}\`, etc.).`,
    step2Title: "Instala",
    step2: "Si hay una nueva, muestra la lista de cambios + el botón `OK = instalar`. Descarga (~1 MB), graba la partición OTA y se reinicia. ~1 minuto. No desconectes la alimentación durante la actualización.",
    note: "Las actualizaciones son **gratuitas** y opcionales. El firmware antiguo seguirá funcionando, pero las nuevas funciones (p. ej. mejor LaTeX) requieren actualizar.",
    versionLabel: "/ VERSIÓN ACTUAL DEL SERVIDOR:",
    versionHint: "Consulta tu versión en Ajustes → Sistema → Actualizacion (o Ajustes → Informacion → Info equipo).",
  },
  s7: {
    eyebrow: "07 · Problemas", title: "Solución de problemas habituales.", accent: "problemas",
    problems: [
      { issue: "La pantalla no se enciende / sigue en negro", fix: "1) Revisa el interruptor «F 5/4 CUT», encima de la tecla MC (debe estar deslizado a la derecha). 2) Carga 30+ minutos — la batería puede estar totalmente descargada. 3) Si el LED de carga no se enciende al conectar el USB-C — el cable o el puerto están dañados." },
      { issue: "El WiFi no encuentra redes / lista vacía", fix: "Ajustes → WiFi y cuenta → Red WiFi → OK Buscar. Si sigue vacía — la calculadora reinicia la radio automáticamente antes de buscar. Vuelve a intentarlo tras 5 segundos. Las redes de 5 GHz no son compatibles (ESP32 = solo 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' o tiempo de espera agotado", fix: "1) Revisa el WiFi (Ajustes → WiFi y cuenta → Estado de cuenta — debe mostrar 'Estado: VINCULADO'). 2) La cuenta necesita tokens de IA — consulta y recarga el saldo en el panel, en la pestaña AI. 3) Prueba con un ejercicio más corto — el límite es de ~2000 caracteres." },
      { issue: "Algunas teclas no responden", fix: "Ajustes → Diagnostico → Prueba teclado. Si la tecla se ilumina al pulsarla — funciona (el problema está en otro sitio). Si no — es un fallo físico (soldadura fría, cable FFC). Escríbenos mediante el formulario." },
      { issue: "Las notas/exámenes no se sincronizan", fix: "1) El WiFi debe funcionar. 2) La cuenta debe estar vinculada (Ajustes → WiFi y cuenta → Estado de cuenta = 'Estado: VINCULADO'). 3) Comprueba en kalkmate.pl/panel que estén en tu cuenta. 4) Si hay demasiados datos (>50 exámenes o >160 KB en total) — la calculadora no descargará todo." },
      { issue: "El convertidor MT3608 zumba / la pantalla tiene franjas", fix: "Es un problema de hardware con los condensadores cerámicos (piezoeléctricos). Contáctanos mediante el formulario — cambiaremos la placa en garantía." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Preguntas frecuentes.", accent: "frecuentes",
    faqs: POMOC_FAQS.es,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Historial del firmware.", accent: "firmware",
    intro: "Todas las versiones publicadas. Actualiza en Ajustes → Sistema → Actualizacion.",
  },
  s10: {
    eyebrow: "10 · Contacto", title: "Escríbenos.", accent: "Escríbenos",
    intro: "Respondo en menos de 24 h (normalmente antes). También puedes escribir directamente a kontakt@kalkmate.pl — en inglés si lo prefieres.",
    sentTitle: "/ ENVIADO",
    sentBody: "Gracias por tu mensaje. Te responderé lo antes posible al email indicado.",
    sentAgain: "Enviar otro →",
    labelName: "Nombre", labelEmail: "Email", labelSubject: "Asunto", labelSubjectOptional: "opcional", labelMessage: "Mensaje",
    placeholderName: "Lucía García", placeholderEmail: "tu@email.es", placeholderSubject: "p. ej. Problema con el WiFi", placeholderMessage: "Describe el problema o haz tu pregunta...",
    errorLabel: "/ ERROR", sending: "Enviando...", send: "Enviar mensaje",
    errSend: "No se ha podido enviar el mensaje", errNetwork: "Error de red",
  },
  footerTagline: "Calculadora con IA",
  footerTerms: "Condiciones generales",
  footerPrivacy: "Política de privacidad",
  footerCe: "Declaración UE de conformidad (CE)",
};
