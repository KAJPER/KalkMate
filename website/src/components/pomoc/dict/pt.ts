// Słownik strony /pomoc — portugalski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const pt: Dict = {
  metaTitle: "Ajuda e manual de utilização — KalkMate",
  metaDesc:
    "Manual de utilização da calculadora KalkMate: primeira configuração, WiFi, modo IA, resolução de problemas e histórico de firmware.",
  navHome: "← Início",
  navPanel: "Painel",
  heroEyebrow: "[ ajuda ] · v3.0",
  heroTitleLine1: "Ajuda &",
  heroTitleAccent: "documentação",
  heroDesc: (v) =>
    `Tudo o que precisa para começar: manual, vídeos, perguntas frequentes e contacto. Conteúdo atualizado para o firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Primeira configuração" },
    { id: "klawiatura", label: "02 · Navegação pelo teclado" },
    { id: "ai", label: "03 · Modo IA" },
    { id: "notatki", label: "04 · Notas e testes" },
    { id: "bateria", label: "05 · Bateria e carregamento" },
    { id: "ota", label: "06 · Atualizações (OTA)" },
    { id: "problemy", label: "07 · Resolução de problemas" },
    { id: "faq", label: "08 · Perguntas frequentes" },
    { id: "changelog", label: "09 · Changelog do firmware" },
    { id: "kontakt", label: "10 · Contacto" },
  ],
  s1: {
    eyebrow: "01 · Início", title: "Primeira configuração.", accent: "configuração",
    videoLabel: "Vídeo: primeira configuração",
    steps: [
      { title: "Carregue", body: "A porta USB-C está por baixo da tampa traseira: retire os 2 parafusos no topo da parte de trás e levante a tampa por cima. Ligue o cabo incluído a um carregador de ≥5V/1A. Durante o carregamento acende-se um LED vermelho na placa; o carregamento completo demora ~2 h. Lá dentro, toque apenas na porta." },
      { title: "Ligue", body: "Deslize para a direita o interruptor «F 5/4 CUT», por cima da tecla MC. Após ~2 s verá o ecrã de boas-vindas KalkMate e depois o **ecrã da calculadora** (visor digital)." },
      { title: "Abra o menu de IA", body: "No teclado da calculadora, escreva o **código de desbloqueio** (predefinido `1111`) — apenas dígitos, sem operadores entre eles. O ecrã mostra brevemente „AI\" e abre o menu principal. Só então ficam disponíveis Definicoes e as restantes funções." },
      { title: "Configure o WiFi", body: "Definicoes → WiFi e conta → Rede WiFi → escolha uma rede da lista → introduza a palavra-passe (teclado no ecrã). Necessário para a IA, a sincronização de notas e as atualizações OTA." },
      { title: "Associe a sua conta", body: "Crie uma conta em kalkmate.pl (confirme o email). Na calculadora: Definicoes → WiFi e conta → ID aparelho + QR — regista-se no servidor e mostra um código QR para digitalizar. Confirme a associação no painel kalkmate.pl. Sem isto, a calculadora funciona em modo offline." },
    ],
  },
  s2: {
    eyebrow: "02 · Teclado", title: "Navegação com as teclas.", accent: "teclas",
    intro: "O teclado tem 27 teclas numa disposição 5×6. Nos menus e definições navega com o **teclado numérico**:",
    note: "No **modo calculadora** as teclas de dígitos e operadores funcionam normalmente (5 = cinco, 4 = quatro, etc.). O teclado numérico só funciona como navegação nos menus e definições.",
    videoLabel: "Navegação no teclado de ecrã da IA",
    legend: { nav: "NAVEGAÇÃO", panic: "PANIC", standard: "PADRÃO" },
    keyRows: [
      { key: "8", desc: "Cima" },
      { key: "2", desc: "Baixo" },
      { key: "4", desc: "Esquerda" },
      { key: "6", desc: "Direita" },
      { key: "5", desc: "OK / Confirmar", accent: true },
      { key: "C/CE", desc: "Voltar / Cancelar" },
      { key: "MU", desc: "PANIC — regressa de imediato ao modo calculadora", accent: true },
      { key: "▶", desc: "No modo calculadora: apagar (backspace)" },
    ],
  },
  s3: {
    eyebrow: "03 · Modo IA", title: "Resolver exercícios.", accent: "exercícios",
    intro: "O KalkMate envia o seu exercício para a IA (modelo Gemini através do nosso servidor) e devolve a resolução passo a passo. Funciona para **matemática, física, química e biologia**.",
    steps: [
      { title: "Introduza o código de IA", body: "No modo calculadora, escreva os 4 dígitos (predefinido `1111`) sem nenhuma operação entre eles. Abre-se o menu de IA." },
      { title: "Escolha um modo", body: "**[1] Foto camara** — aponte a câmara ao exercício. Pré-visualização em direto no ecrã (indicador de focagem à direita), prima `5 (OK)` para tirar a foto e enviá-la para a IA.\n\n**[2] Escrever texto** — teclado QWERTY no ecrã: 8/4/6/2 = navegar, 5 = escolher carácter, confirme com o botão OK (máx. 2000 caracteres).\n\n**[3] Historico** — consulte resoluções anteriores (offline). O botão → (direita) abre a pergunta para editar e reenviar para a IA." },
      { title: "Nível de detalhe", body: "Em Definicoes → Resolucao → Modo resolucao escolha:", list: ["**Detalhado** — passo a passo com explicações", "**So calculo** — só fórmulas + passos", "**Resultado** — só a resposta final"] },
      { title: "Ler a resposta", body: "Com 8 / 2 (cima/baixo) percorre respostas longas. C/CE volta ao menu. Cada resposta é guardada automaticamente no histórico." },
    ],
  },
  s4: {
    eyebrow: "04 · Memória", title: "Notas e testes.", accent: "testes",
    intro: "O KalkMate guarda até **50 notas (60 KB)** e **50 testes (160 KB)** offline — pode lê-los mesmo sem WiFi. Edita-os em kalkmate.pl/panel.",
    steps: [
      { title: "Adicione no site", body: "Aceda a kalkmate.pl/panel → separador Notas / Testes → adicione o conteúdo (até 4000 caracteres por nota, 30 000 por teste). Suporta LaTeX e markdown." },
      { title: "Sincronize com a calculadora", body: "Na calculadora: Notas → clique na seta para baixo (v = sync). Requer WiFi. Transfere tudo da sua conta." },
      { title: "Leia offline", body: "Depois de sincronizados, ficam na memória flash da calculadora — leia-os em qualquer lugar. O LaTeX é convertido automaticamente em ASCII no ecrã OLED (∞ como bitmap, frações como `(a)/(b)`, etc.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Bateria", title: "Carregamento e bateria.", accent: "Carregamento",
    note: "A autonomia depende da utilização (o **WiFi e a câmara** são o que mais consome); o nível da bateria em % aparece em Definicoes → Bateria. Uma suspensão automática do ecrã mais curta (p. ex. 1–2 minutos) também poupa bateria — Definicoes → Ecra → Suspensao.",
    body: "**Carregamento**: a porta USB-C está por baixo da tampa traseira. Retire os 2 parafusos no topo da parte de trás e levante a tampa por cima. Serve qualquer carregador de ≥5V/1A (não requer PD). O LED vermelho da placa acende durante o carregamento e apaga aos 100 %. A bateria está protegida contra sobrecarga (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Capacidade (LiPo)" },
      { val: "~2", unit: "h", label: "Carregamento completo" },
      { val: "3.7", unit: "V", label: "Tensão nominal" },
      { val: "USB-C", label: "Conector de carregamento" },
    ],
  },
  s6: {
    eyebrow: "06 · Atualizações", title: "OTA — atualizações de firmware.", accent: "atualizações",
    step1Title: "Verifique se há atualizações",
    step1: (v) => `Definicoes → Sistema → Atualizacao → OK. A calculadora pergunta ao servidor se existe uma versão mais recente do que a sua (mostrada como \`v${v}\`, etc.).`,
    step2Title: "Instale",
    step2: "Se houver uma nova — mostra a lista de alterações + o botão `OK = instalar`. Transfere (~1 MB), grava a partição OTA e reinicia. ~1 minuto. Não desligue a alimentação durante a atualização.",
    note: "As atualizações são **gratuitas** e opcionais. O firmware antigo continua a funcionar, mas as novas funções (p. ex. melhor LaTeX) exigem a atualização.",
    versionLabel: "/ VERSÃO ATUAL NO SERVIDOR:",
    versionHint: "Veja a sua versão em Definicoes → Sistema → Atualizacao (ou Definicoes → Informacao → Sobre aparelho).",
  },
  s7: {
    eyebrow: "07 · Problemas", title: "Resolução de problemas comuns.", accent: "problemas",
    problems: [
      { issue: "O ecrã não liga / fica preto", fix: "1) Verifique o interruptor «F 5/4 CUT», por cima da tecla MC (deve estar deslizado para a direita). 2) Carregue 30+ minutos — a bateria pode estar totalmente descarregada. 3) Se o LED de carregamento não acender ao ligar o USB-C — o cabo/porta está danificado." },
      { issue: "O WiFi não encontra redes / lista vazia", fix: "Definicoes → WiFi e conta → Rede WiFi → OK Procurar. Se continuar vazia — a calculadora reinicia o rádio automaticamente antes de procurar. Tente novamente após 5 segundos. As redes de 5 GHz não são suportadas (ESP32 = apenas 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' ou tempo esgotado", fix: "1) Verifique o WiFi (Definicoes → WiFi e conta → Estado da conta — deve mostrar 'Estado: ASSOCIADO'). 2) A conta precisa de tokens de IA — consulte e carregue o saldo no painel, no separador AI. 3) Experimente um exercício mais curto — o limite é ~2000 caracteres." },
      { issue: "Algumas teclas não respondem", fix: "Definicoes → Diagnostico → Teste teclado. Se a tecla acender quando a prime — funciona (o problema está noutro lado). Se não acender — é uma avaria física (soldadura fria, cabo FFC). Contacte-nos através do formulário." },
      { issue: "As notas/testes não sincronizam", fix: "1) O WiFi tem de funcionar. 2) A conta tem de estar associada (Definicoes → WiFi e conta → Estado da conta = 'Estado: ASSOCIADO'). 3) Verifique em kalkmate.pl/panel se estão na sua conta. 4) Se houver dados a mais (>50 testes ou >160 KB no total) — a calculadora não transfere tudo." },
      { issue: "O conversor MT3608 zumbe / o ecrã tem riscas", fix: "É um problema de hardware com os condensadores cerâmicos (piezoelétricos). Contacte-nos através do formulário — substituímos a placa ao abrigo da garantia." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Perguntas frequentes.", accent: "frequentes",
    faqs: POMOC_FAQS.pt,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Histórico do firmware.", accent: "firmware",
    intro: "Todas as versões publicadas. Atualize em Definicoes → Sistema → Atualizacao.",
  },
  s10: {
    eyebrow: "10 · Contacto", title: "Escreva-nos.", accent: "Escreva-nos",
    intro: "Respondo em 24 h (normalmente mais depressa). Também pode escrever diretamente para kontakt@kalkmate.pl — em inglês, se preferir.",
    sentTitle: "/ ENVIADO",
    sentBody: "Obrigado pela sua mensagem. Respondo o mais depressa possível para o email indicado.",
    sentAgain: "Enviar outra →",
    labelName: "Nome", labelEmail: "Email", labelSubject: "Assunto", labelSubjectOptional: "opcional", labelMessage: "Mensagem",
    placeholderName: "Inês Silva", placeholderEmail: "o.seu@email.pt", placeholderSubject: "p. ex. Problema com o WiFi", placeholderMessage: "Descreva o problema ou faça a sua pergunta...",
    errorLabel: "/ ERRO", sending: "A enviar...", send: "Enviar mensagem",
    errSend: "Não foi possível enviar a mensagem", errNetwork: "Erro de rede",
  },
  footerTagline: "Calculadora com IA",
  footerTerms: "Termos e Condições",
  footerPrivacy: "Política de Privacidade",
  footerCe: "Declaração UE de conformidade (CE)",
};
