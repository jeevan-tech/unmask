import {
  buildSystemPrompt,
  countWords,
  parseCueResponse,
} from "./promptBuilder";
import type {
  CandidateContext,
  CueResponse,
  CueVariant,
  ProviderConfig,
  ResolvedMode,
} from "./types";

function extractFirstProjectName(topProjects: string): string {
  const firstLine = topProjects.split("\n").find((l) => l.trim().length > 0) || "";
  const cleaned = firstLine.replace(/^\d+\.\s*/, "").split(":")[0]?.trim();
  return cleaned || "AegisOS Sentinel";
}

function buildDemoCue(
  question: string,
  mode: ResolvedMode,
  candidate: CandidateContext,
  includeCode: boolean,
  variant: CueVariant
): string {
  const topProject = extractFirstProjectName(candidate.topProjects);
  const qLower = question.toLowerCase();

  if (variant === "followup") {
    return `- **Probe 1:** Failure isolation -> show idempotency key + dead-letter queue.
- **Probe 2:** Scale bottleneck -> shard hot keys with jitter.
- **Probe 3:** Real metric -> cite ${topProject} (<2s MTTR).`;
  }

  if (variant === "simpler") {
    return `- **Say First:** Clarify constraints and scale.
- **Core Move:** Hash lookup or async queue.
- **Watch Out:** Guard duplicates and edges.`;
  }

  if (mode === "CODING") {
    const code = includeCode
      ? `\n\`\`\`python\ndef solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n\`\`\``
      : "";
    if (qLower.includes("rate limit") || qLower.includes("sliding")) {
      return `- **Say First:** Ask if limits are per-user or global.
- **Pattern Cost:** Sliding Window | Time O(1) | Space O(W)
- **Step Flow:** 1) Evict expired 2) Check window 3) Push hit
- **Bug Trap:** Clock skew or non-atomic worker updates.${code}`;
    }
    return `- **Say First:** Ask about duplicates, negatives, or empty input.
- **Pattern Cost:** Hash Map | Time O(n) | Space O(n)
- **Step Flow:** 1) Lookup complement 2) Return match 3) Save index
- **Bug Trap:** Reusing same index twice before insert.${code}`;
  }

  if (mode === "SYSTEM_DESIGN") {
    return `- **Say First:** Ask peak QPS, DAU, and read/write ratio.
- **Core Stack:** WAF -> Kafka -> Workers -> Postgres/Redis
- **Key Tradeoff:** Async queue over RPC; absorbs traffic bursts.
- **Scale Fix:** Hot partition -> tenant hash sharding + jitter.`;
  }

  if (mode === "DEVOPS") {
    return `- **First Triage:** Check pod logs, revision diff, error spike.
- **Root Fix:** Roll back bad revision; tighten health probes.
- **Guard Rail:** Canary gate, Idempotency-Key, Terraform state lock.`;
  }

  return `- **Best Match:** ${topProject}
- **Situation Goal:** Production latency spike and partial batch risk.
- **My Actions:** Built SQL gates and SHA-256 rollback.
- **Hard Metric:** MTTR under 2s; $0.00 ledger drift.
- **Trap Alert:** Expect probe on false-positive verification.`;
}

export async function readSseStream(
  response: Response,
  onChunk: (deltaText: string) => void,
  extractDelta: (jsonPayload: unknown) => string
): Promise<string> {
  if (!response.body) {
    throw new Error("Streaming response body missing.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(dataStr) as unknown;
        const delta = extractDelta(parsed);
        if (delta) {
          accumulated += delta;
          onChunk(accumulated);
        }
      } catch {
        // ignore partial or non-json SSE keepalive frames
      }
    }
  }

  return accumulated;
}

function buildCueSnapshot(
  rawText: string,
  mode: ResolvedMode,
  providerUsed: ProviderConfig["provider"],
  startedAt: number,
  streaming: boolean
): CueResponse {
  const parsed = parseCueResponse(rawText);
  return {
    mode,
    bullets: parsed.bullets,
    rawText: parsed.proseText,
    codeBlock: parsed.codeBlock,
    wordCount: countWords(parsed.proseText),
    latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    providerUsed,
    streaming,
    timestamp: new Date().toISOString(),
  };
}

async function callGeminiStreaming(
  systemPrompt: string,
  question: string,
  config: ProviderConfig,
  onRawUpdate: (raw: string) => void
): Promise<string> {
  const model = config.model || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey.trim())}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: question }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 320,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const full = await readSseStream(res, onRawUpdate, (payload) => {
    const p = payload as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return p.candidates?.[0]?.content?.parts?.[0]?.text || "";
  });

  if (!full) throw new Error("Gemini returned empty stream.");
  return full;
}

async function callOpenAiCompatibleStreaming(
  systemPrompt: string,
  question: string,
  config: ProviderConfig,
  onRawUpdate: (raw: string) => void
): Promise<string> {
  const baseUrl =
    config.customBaseUrl?.trim().replace(/\/+$/, "") ||
    (config.provider === "groq"
      ? "https://api.groq.com/openai/v1"
      : "https://api.openai.com/v1");

  const defaultModel =
    config.provider === "groq" ? "llama-3.3-70b-versatile" : "gpt-4o-mini";

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.model || defaultModel,
      temperature: 0.2,
      max_tokens: 320,
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: question },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${config.provider} HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const full = await readSseStream(res, onRawUpdate, (payload) => {
    const p = payload as {
      choices?: { delta?: { content?: string }; message?: { content?: string } }[];
    };
    return p.choices?.[0]?.delta?.content || p.choices?.[0]?.message?.content || "";
  });

  if (!full) throw new Error("Provider returned empty completion.");
  return full;
}

export async function generateInterviewCue(params: {
  question: string;
  mode: ResolvedMode;
  candidate: CandidateContext;
  provider: ProviderConfig;
  includeCode?: boolean;
  variant?: CueVariant;
  onPartial?: (partialCue: CueResponse) => void;
}): Promise<CueResponse> {
  const {
    question,
    mode,
    candidate,
    provider,
    includeCode = false,
    variant = "standard",
    onPartial,
  } = params;
  const started = performance.now();
  const systemPrompt = buildSystemPrompt(mode, candidate, includeCode, variant);

  let rawOutput: string;
  let providerUsed = provider.provider;

  const emitPartial = (accumulatedRaw: string) => {
    if (!onPartial) return;
    onPartial(buildCueSnapshot(accumulatedRaw, mode, providerUsed, started, true));
  };

  if (provider.provider === "demo" || !provider.apiKey.trim()) {
    providerUsed = "demo";
    rawOutput = buildDemoCue(question, mode, candidate, includeCode, variant);
  } else if (provider.provider === "gemini") {
    rawOutput = await callGeminiStreaming(systemPrompt, question, provider, emitPartial);
  } else {
    rawOutput = await callOpenAiCompatibleStreaming(
      systemPrompt,
      question,
      provider,
      emitPartial
    );
  }

  return buildCueSnapshot(rawOutput, mode, providerUsed, started, false);
}
