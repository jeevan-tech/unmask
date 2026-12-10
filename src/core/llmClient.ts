import {
  buildSystemPrompt,
  countWords,
  parseCueResponse,
} from "./promptBuilder";
import type {
  CandidateContext,
  CueResponse,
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
  includeCode: boolean
): string {
  const topProject = extractFirstProjectName(candidate.topProjects);
  const qLower = question.toLowerCase();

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

async function callGemini(
  systemPrompt: string,
  question: string,
  config: ProviderConfig
): Promise<string> {
  const model = config.model || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: question }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 280,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned empty response.");
  return text;
}

async function callOpenAiCompatible(
  systemPrompt: string,
  question: string,
  config: ProviderConfig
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
      max_tokens: 280,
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

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Provider returned empty completion.");
  return text;
}

export async function generateInterviewCue(params: {
  question: string;
  mode: ResolvedMode;
  candidate: CandidateContext;
  provider: ProviderConfig;
  includeCode?: boolean;
}): Promise<CueResponse> {
  const { question, mode, candidate, provider, includeCode = false } = params;
  const started = performance.now();
  const systemPrompt = buildSystemPrompt(mode, candidate, includeCode);

  let rawOutput: string;
  let providerUsed = provider.provider;

  if (provider.provider === "demo" || !provider.apiKey.trim()) {
    providerUsed = "demo";
    rawOutput = buildDemoCue(question, mode, candidate, includeCode);
  } else if (provider.provider === "gemini") {
    rawOutput = await callGemini(systemPrompt, question, provider);
  } else {
    rawOutput = await callOpenAiCompatible(systemPrompt, question, provider);
  }

  const parsed = parseCueResponse(rawOutput);
  const latencyMs = Math.round(performance.now() - started);

  return {
    mode,
    bullets: parsed.bullets,
    rawText: parsed.proseText,
    codeBlock: parsed.codeBlock,
    wordCount: countWords(parsed.proseText),
    latencyMs,
    providerUsed,
    timestamp: new Date().toISOString(),
  };
}
