import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AI_MODEL_IDS, getCostMultiplier, modelSupportsVision, resolveModelId } from "@/lib/aiModels";
import {
  effectiveTokensFromUsage,
  estimateInputTokens,
  estimateReservation,
  reserveTokens,
  settleTokens,
  refundTokens,
  readTokenBalance,
} from "@/lib/aiCost";
import { MIN_TOKENS_FOR_AI } from "@/lib/tokenGrants";
import { rateLimit } from "@/lib/rate-limit";
import { SYSTEM_PROMPT, SYSTEM_PROMPT_RAW } from "@/lib/chat/prompts";
import { CHAT_MAX_TOKENS, DB_ERROR_MSG, UPSTREAM_ERROR_MSG } from "@/lib/chat/limits";
import { parseChatBody, readJsonBounded } from "@/lib/chat/request";
import { loadHistory } from "@/lib/chat/history";
import {
  OPENROUTER_DEFAULT_MODEL,
  buildOpenRouterMessages,
  callOpenRouter,
  isUpstreamConfigured,
} from "@/lib/chat/upstream";
import { saveExchange } from "@/lib/chat/persist";

// Czat webowy (panel). Logika podzielona na moduly w src/lib/chat/:
// prompts (tresc promptow), limits, request (walidacja), history, upstream
// (OpenRouter), persist (zapis do bazy). Tu zostaje orkiestracja + rozliczanie tokenow.

function errorJson(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);

    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "Unauthorized - please sign in" },
        { status: 401 }
      );
    }

    // H6: rate limit per user — 20 żądań/minutę
    const rl = rateLimit(`chat:${session.user.email}`, 20, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Za dużo żądań. Poczekaj chwilę przed kolejnym pytaniem." },
        { status: 429 }
      );
    }

    // Sprawdź użytkownika
    let user;
    try {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true },
      });
    } catch (e) {
      console.error("[chat] user read fail:", e);
      return errorJson(503, DB_ERROR_MSG);
    }

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    // Model tokenowy (2026-10): brak subskrypcji/triali — dostep do AI
    // wylacznie na saldzie konta. Prog MIN_TOKENS_FOR_AI; faktyczny koszt
    // i tak pokrywa atomowa rezerwacja nizej (402 gdy nie starcza).
    const balance = await readTokenBalance(user.id);
    if (balance === null) return errorJson(503, DB_ERROR_MSG);
    if (balance < MIN_TOKENS_FOR_AI) {
      return errorJson(402, `Za mało tokenów (${balance}). Doładuj tokeny w panelu albo aktywuj licencję z pudełka kalkulatora.`);
    }

    // Body czytane ze streamu z limitem bajtow (Content-Length mozna pominac
    // przy chunked transfer, wiec sam naglowek nie chroni pamieci).
    const raw = await readJsonBounded(request);
    if (!raw.ok) return errorJson(raw.status, raw.error);
    const parsed = parseChatBody(raw.body);
    if (!parsed.ok) return errorJson(parsed.status, parsed.error);
    const { messages, conversationId, lastText, attachments } = parsed;

    if (!isUpstreamConfigured()) {
      console.error("[chat] OPENROUTER_API_KEY not configured");
      return errorJson(503, UPSTREAM_ERROR_MSG);
    }

    // Odczytaj tryb AI i model z ustawień użytkownika
    // "custom" = wlasny system prompt z panelu (User.aiCustomPrompt), bez
    // dodatkow — czat renderuje markdown, wiec nie ma ograniczen ekranu.
    let aiMode: "matura" | "raw" | "custom" = "matura";
    let aiModel = "default";
    let customPrompt = "";
    try {
      const urows = await prisma.$queryRaw<{ aiModel: string | null; aiMode: string | null; aiCustomPrompt: string | null }[]>`
        SELECT "aiModel", "aiMode", "aiCustomPrompt" FROM "User" WHERE "id" = ${user.id} LIMIT 1
      `;
      if (urows?.[0]?.aiMode === "raw") aiMode = "raw";
      if (urows?.[0]?.aiMode === "custom" && urows[0].aiCustomPrompt) {
        aiMode = "custom";
        customPrompt = urows[0].aiCustomPrompt;
      }
      if (urows?.[0]?.aiModel) aiModel = resolveModelId(urows[0].aiModel);
    } catch (e) {
      // Ustawienia AI sa opcjonalne — przy bledzie lecimy na domyslnych.
      console.error("[chat] ai settings read fail (using defaults):", e);
    }
    let modelToUse = (aiModel !== "default" && aiModel.includes("/") && AI_MODEL_IDS.includes(aiModel))
      ? aiModel
      : OPENROUTER_DEFAULT_MODEL;
    const systemPrompt = aiMode === "custom" ? customPrompt : aiMode === "raw" ? SYSTEM_PROMPT_RAW : SYSTEM_PROMPT;
    let costMultiplier = getCostMultiplier(aiModel);
    if (attachments.length > 0 && !modelSupportsVision(modelToUse)) {
      modelToUse = OPENROUTER_DEFAULT_MODEL;
      costMultiplier = getCostMultiplier("default");
    }

    // --- Historia dla modelu ---
    const loaded = await loadHistory(user.id, conversationId, messages);
    if (!loaded.ok) return errorJson(loaded.status, loaded.error);
    const { history, existingConversationId } = loaded;

    const openRouterMessages = buildOpenRouterMessages(systemPrompt, history, lastText, attachments);

    // --- Atomowa rezerwacja salda przed wywolaniem (K9: blad DB -> 503) ---
    const inputChars =
      systemPrompt.length + lastText.length + history.reduce((s, h) => s + h.content.length, 0);
    const est = estimateReservation(
      estimateInputTokens(inputChars, attachments.length),
      CHAT_MAX_TOKENS,
      costMultiplier
    );
    const rr = await reserveTokens(user.id, est);
    if (rr === "db_error") return errorJson(503, DB_ERROR_MSG);
    if (rr === "insufficient") {
      const bal = await readTokenBalance(user.id);
      if (bal === null) return errorJson(503, DB_ERROR_MSG);
      return errorJson(402, `Za mało tokenów (${bal}, potrzeba ok. ${est}). Doładuj tokeny w panelu.`);
    }

    // --- Wywolanie upstream: timeout 90 s + przerwanie gdy klient sie rozlaczy ---
    const upstream = await callOpenRouter(modelToUse, openRouterMessages, CHAT_MAX_TOKENS, request.signal);
    if (!upstream.ok) {
      await refundTokens(user.id, est);
      return errorJson(502, UPSTREAM_ERROR_MSG);
    }
    const data = upstream.data;

    const choice = data?.choices?.[0];
    const aiResponse = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
    if (!aiResponse || choice?.finish_reason === "error") {
      // Pusta odpowiedz nie jest rozliczana.
      console.error(`[chat] pusta odpowiedz (model=${modelToUse}, finish=${choice?.finish_reason})`);
      await refundTokens(user.id, est);
      return errorJson(502, UPSTREAM_ERROR_MSG);
    }
    // Preferuje realny koszt zwrocony przez OpenRouter (usage.cost) zamiast
    // szacunku total_tokens * costMultiplier — patrz src/lib/aiCost.ts.
    const { effectiveTokens, source: costSource } = effectiveTokensFromUsage(data.usage, costMultiplier);
    if (costSource === "estimate") {
      console.warn(`[chat] usage.cost brak dla modelu ${modelToUse} — fallback na szacunek (tokens=${data.usage?.total_tokens}, mult=${costMultiplier})`);
    }
    await settleTokens(user.id, est, effectiveTokens);
    const tokensLeft = (await readTokenBalance(user.id)) ?? undefined;

    // Zapis historii (nowa konwersacja, jesli brak conversationId).
    try {
      const activeConversationId = await saveExchange({
        userId: user.id,
        existingConversationId,
        lastText,
        attachments,
        aiResponse,
      });
      return NextResponse.json({
        response: aiResponse,
        conversationId: activeConversationId,
        tokensUsed: effectiveTokens,
        tokensLeft,
      });
    } catch (saveError) {
      // Odpowiedz juz rozliczona — zwracamy ja mimo bledu zapisu historii.
      console.error("Failed to save messages:", saveError);
      return NextResponse.json({ response: aiResponse, tokensUsed: effectiveTokens, tokensLeft });
    }
  } catch (error) {
    console.error("Chat API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
