// Lista modeli AI do wyboru w panelu (sekcja AI).
// Wszystkie modele ida przez OpenRouter (OPENROUTER_API_KEY w env serwera).
//
// costMultiplier — mnożnik kosztu względem Gemini 2.5 Flash (baseline = 1.0).
// System odejmuje od salda: Math.ceil(real_api_tokens * costMultiplier)
// Gwarantuje ze niezaleznie od modelu 1M "efektywnych tokenow" kosztuje ~$1.40 w API.
// Sugestia: 1M efektywnych tokenow = 1 subskrypcja (API cost ~5.6 PLN, mozna sprzedac za 30 PLN).
//
// vision — czy model przyjmuje obraz na wejsciu. Tryb "zdjecie" w kalkulatorze
// wymaga vision=true; dla modeli tekstowych solve podmienia model na domyslny
// z wizja (inaczej OpenRouter zwraca 404 "No endpoints support image input").
//
// Aby dodac/zmienic model — edytuj ponizsza tablice.
export type AiModelOption = {
  id: string;
  label: string;
  provider: string;
  note?: string;
  costMultiplier: number; // wzgledem Gemini 2.5 Flash = 1.0
  vision: boolean;        // czy obsluguje obraz na wejsciu
};

export const AI_MODELS: AiModelOption[] = [
  // costMultiplier obliczony z: avg(input_price, output_price) / 1.40  (ceny per 1M tokenow)
  // (to tylko szacunek do rezerwacji — faktyczne zuzycie liczone z usage.cost OpenRoutera).
  // Lista odswiezona 2026-12-17 na podstawie zywego https://openrouter.ai/api/v1/models;
  // kazdy nowy model sprawdzony prawdziwym zapytaniem przez nasz klucz (odpowiedz OK).
  // Starsze wersje usuniete z listy -> MODEL_UPGRADES (zapisany wybor przechodzi na nastepce).
  { id: "default",                       label: "Domyślny (Gemini 3.1 Pro)",  provider: "KalkMate",   note: "Domyślny model serwera",                       costMultiplier: 4,    vision: true  },
  { id: "google/gemini-3.1-pro-preview", label: "Gemini 3.1 Pro",             provider: "Google",     note: "Multimodal, nauki ścisłe",                      costMultiplier: 5,    vision: true  },
  { id: "google/gemini-4-argon",         label: "Gemini 4 Argon",             provider: "Google",     note: "Nowy flagowiec Google, trudna matematyka",      costMultiplier: 8.6,  vision: true  },
  { id: "google/gemini-4-hydrogen",      label: "Gemini 4 Hydrogen",          provider: "Google",     note: "Nowy, szybki i niedrogi Gemini 4",              costMultiplier: 3.2,  vision: true  },
  { id: "google/gemini-3.8-flash",       label: "Gemini 3.8 Flash",           provider: "Google",     note: "Szybki i tani",                                 costMultiplier: 1.8,  vision: true  },
  { id: "anthropic/claude-fable-5.2",    label: "Claude Fable 5.2",           provider: "Anthropic",  note: "Najmocniejszy model Anthropic",                 costMultiplier: 17.1, vision: true  },
  { id: "anthropic/claude-opus-5.5",     label: "Claude Opus 5.5",            provider: "Anthropic",  note: "Najlepszy do rozumowania i pisania",            costMultiplier: 8.6,  vision: true  },
  { id: "anthropic/claude-sonnet-5.5",   label: "Claude Sonnet 5.5",          provider: "Anthropic",  note: "Świetny stosunek jakości do ceny",              costMultiplier: 4.3,  vision: true  },
  { id: "anthropic/claude-haiku-5.5",    label: "Claude Haiku 5.5",           provider: "Anthropic",  note: "Najszybszy i najtańszy Claude",                 costMultiplier: 0.2,  vision: true  },
  { id: "openai/gpt-6.3-astra",          label: "GPT-6.3 Astra",              provider: "OpenAI",     note: "Flagowiec OpenAI, mocne rozumowanie",           costMultiplier: 17.1, vision: true  },
  { id: "openai/gpt-6.2-sol",            label: "GPT-6.2 Sol",                provider: "OpenAI",     note: "Uniwersalny, dobry stosunek jakości do ceny",   costMultiplier: 4.3,  vision: true  },
  { id: "openai/gpt-6-luna",             label: "GPT-6 Luna",                 provider: "OpenAI",     note: "Szybka i tania opcja OpenAI",                   costMultiplier: 0.2,  vision: true  },
  { id: "x-ai/grok-4.7",                 label: "Grok 4.7",                   provider: "xAI",        note: "Sam sprawdza swoje obliczenia",                 costMultiplier: 2.9,  vision: true  },
  { id: "qwen/qwen4-max",                label: "Qwen4 Max",                  provider: "Alibaba",    note: "Nowy flagowiec Qwen",                           costMultiplier: 2,    vision: true  },
  { id: "qwen/qwen3.8-flash",            label: "Qwen3.8 Flash",              provider: "Alibaba",    note: "Szybki i bardzo tani",                          costMultiplier: 0.2,  vision: true  },
  { id: "deepseek/deepseek-v4.1-flash",  label: "DeepSeek V4.1 Flash",        provider: "DeepSeek",   note: "Tani specjalista od rozumowania",               costMultiplier: 0.2,  vision: true  },
  { id: "moonshotai/kimi-k3.1-pro",      label: "Kimi K3.1 Pro",              provider: "Moonshot",   note: "Mocny model rozumujący",                        costMultiplier: 3,    vision: true  },
  { id: "z-ai/glm-5.4",                  label: "GLM 5.4",                    provider: "Z.ai",       note: "Nowy flagowiec Z.ai z obsługą zdjęć",           costMultiplier: 2.1,  vision: true  },
  { id: "meta/muse-spark-1.3",           label: "Muse Spark 1.3",             provider: "Meta",       note: "Model Meta (następca Llama)",                   costMultiplier: 2,    vision: true  },
  { id: "mistralai/mistral-large-4-0",   label: "Mistral Large 4",            provider: "Mistral",    note: "Europejski flagowy model",                      costMultiplier: 1,    vision: true  },
  // Starsze, bardzo tanie (zapytanie ze zdjeciem sprawdzone 2026-12-17). GPT-4o mini
  // odrzucony: obraz liczy ~170x drozej niz Flash Lite (zly wybor do kalkulatora).
  { id: "google/gemini-2.5-flash-lite",  label: "Gemini 2.5 Flash Lite",      provider: "Google",     note: "Starszy, bardzo tani",                          costMultiplier: 0.18, vision: true  },
  { id: "openai/gpt-5-nano",             label: "GPT-5 Nano",                 provider: "OpenAI",     note: "Starszy, bardzo tani",                          costMultiplier: 0.16, vision: true  },
  { id: "meta-llama/llama-4-scout",      label: "Llama 4 Scout",              provider: "Meta",       note: "Starszy, najtańszy na liście",                  costMultiplier: 0.14, vision: true  },
  { id: "perplexity/sonar-pro",          label: "Sonar Pro",                  provider: "Perplexity", note: "AI z dostępem do internetu",                    costMultiplier: 6.4,  vision: true  },
];

// Modele usuniete z listy -> nastepca. Zapisany w koncie wybor (User.aiModel)
// dziala dalej na nowszej wersji, zamiast po cichu przechodzic na domyslny.
export const MODEL_UPGRADES: Record<string, string> = {
  "anthropic/claude-opus-5": "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5": "anthropic/claude-sonnet-5.5",
  "anthropic/claude-fable-5.1": "anthropic/claude-fable-5.2",
  "openai/gpt-6-astra": "openai/gpt-6.3-astra",
  "openai/gpt-5.6-luna": "openai/gpt-6-luna",
  "openai/gpt-5.4": "openai/gpt-6.2-sol",
  "x-ai/grok-4.6": "x-ai/grok-4.7",
  "x-ai/grok-4.3": "x-ai/grok-4.7",
  "mistralai/mistral-medium-3-5": "mistralai/mistral-large-4-0",
};

// Zapisany wybor -> aktualny id z AI_MODELS (nastepca albo bez zmian).
export function resolveModelId(modelId: string | null | undefined): string {
  const id = modelId || "default";
  return MODEL_UPGRADES[id] ?? id;
}

export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id);

// Zwraca mnoznik kosztu dla danego model ID (fallback na "default" jesli nieznany)
export function getCostMultiplier(modelId: string): number {
  modelId = resolveModelId(modelId);
  return AI_MODELS.find((m) => m.id === modelId)?.costMultiplier
    ?? AI_MODELS.find((m) => m.id === "default")!.costMultiplier;
}

// Czy dany model (id z AI_MODELS) obsluguje obraz na wejsciu. Nieznany id -> true
// (zakladamy ze serwerowy default ma wizje; OPENROUTER_DEFAULT_MODEL = Gemini).
export function modelSupportsVision(modelId: string): boolean {
  const m = AI_MODELS.find((x) => x.id === resolveModelId(modelId));
  return m ? m.vision : true;
}
