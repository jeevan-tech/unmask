import { describe, expect, it, vi } from "vitest";
import { generateInterviewCue } from "../src/core/llmClient";
import { resolveInterviewMode } from "../src/core/modeRouter";
import {
  buildSystemPrompt,
  countWords,
  parseCueResponse,
  stripBannedBuzzwords,
} from "../src/core/promptBuilder";
import { DEFAULT_SETTINGS } from "../src/core/storage";

function makeSseResponse(events: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const line of events) {
        controller.enqueue(encoder.encode(line));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("modeRouter", () => {
  it("routes coding, system design, devops, and behavioral questions accurately", () => {
    expect(resolveInterviewMode("Find two sum in an array using hash map")).toBe("CODING");
    expect(resolveInterviewMode("Design a rate limiter for 50k QPS")).toBe("SYSTEM_DESIGN");
    expect(resolveInterviewMode("Kubernetes pod in CrashLoopBackOff after rollback")).toBe("DEVOPS");
    expect(resolveInterviewMode("Tell me about a time you handled conflict")).toBe("BEHAVIORAL");
  });

  it("respects explicit manual mode override", () => {
    expect(resolveInterviewMode("Design a cache", "CODING")).toBe("CODING");
  });
});

describe("promptBuilder & formatting", () => {
  it("strips banned buzzwords and parses bold, numbered, and streaming code blocks", () => {
    const raw = `
1. **Say First:** Ask if duplicates exist.
- **Key Tradeoff:** Moreover, it is crucial to use a hash map.
\`\`\`python
def f(x):
    return x
`;
    const parsed = parseCueResponse(raw);
    expect(parsed.bullets.length).toBe(2);
    expect(parsed.bullets[0].anchor).toBe("Say First");
    expect(parsed.bullets[1].body.toLowerCase()).not.toContain("crucial");
    expect(parsed.bullets[1].body.toLowerCase()).not.toContain("moreover");
    expect(parsed.codeBlock).toContain("def f(x):");
    expect(countWords(parsed.proseText)).toBeLessThanOrEqual(45);
  });

  it("embeds candidate context and variant instructions into system prompt", () => {
    const prompt = buildSystemPrompt("BEHAVIORAL", DEFAULT_SETTINGS.candidate, false, "followup");
    expect(prompt).toContain("AegisOS Sentinel");
    expect(prompt).toContain("FOLLOW-UP PROBE");
  });

  it("stripBannedBuzzwords removes all banned words", () => {
    const cleaned = stripBannedBuzzwords("Delve into crucial seamless robust tapestry");
    expect(cleaned).toBe("into");
  });
});

describe("llmClient demo & SSE streaming", () => {
  it("returns <=45 word micro-cues across all 4 modes, variants, and CODE toggle", async () => {
    const questions: [string, "CODING" | "SYSTEM_DESIGN" | "DEVOPS" | "BEHAVIORAL"][] = [
      ["Solve two sum with array", "CODING"],
      ["Design global notification service at 100k QPS", "SYSTEM_DESIGN"],
      ["Terraform deployment broke prod Cloud Run", "DEVOPS"],
      ["Tell me about a time you solved a prod outage", "BEHAVIORAL"],
    ];

    for (const [q, expectedMode] of questions) {
      const cue = await generateInterviewCue({
        question: q,
        mode: expectedMode,
        candidate: DEFAULT_SETTINGS.candidate,
        provider: DEFAULT_SETTINGS.provider,
        includeCode: expectedMode === "CODING",
      });
      expect(cue.mode).toBe(expectedMode);
      expect(cue.bullets.length).toBeGreaterThanOrEqual(3);
      expect(cue.wordCount).toBeLessThanOrEqual(45);
      if (expectedMode === "CODING") {
        expect(cue.codeBlock).toContain("def solve");
      }
    }

    const followUp = await generateInterviewCue({
      question: "Design rate limiter",
      mode: "SYSTEM_DESIGN",
      candidate: DEFAULT_SETTINGS.candidate,
      provider: DEFAULT_SETTINGS.provider,
      variant: "followup",
    });
    expect(followUp.bullets.length).toBe(3);
    expect(followUp.wordCount).toBeLessThanOrEqual(45);

    const simpler = await generateInterviewCue({
      question: "Design rate limiter",
      mode: "SYSTEM_DESIGN",
      candidate: DEFAULT_SETTINGS.candidate,
      provider: DEFAULT_SETTINGS.provider,
      variant: "simpler",
    });
    expect(simpler.wordCount).toBeLessThanOrEqual(24);
  });

  it("streams Gemini SSE chunks progressively via onPartial", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      makeSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"- **Say First:** Ask QPS?\\n"}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"- **Core Stack:** Kafka -> Postgres"}]}}]}\n\n',
      ])
    );
    vi.stubGlobal("fetch", mockFetch);

    const partials: number[] = [];
    try {
      const res = await generateInterviewCue({
        question: "Design ledger",
        mode: "SYSTEM_DESIGN",
        candidate: DEFAULT_SETTINGS.candidate,
        provider: {
          provider: "gemini",
          apiKey: "test-gemini-key",
          model: "gemini-2.5-flash",
        },
        onPartial: (p) => partials.push(p.bullets.length),
      });

      expect(partials).toEqual([1, 2]);
      expect(res.streaming).toBe(false);
      expect(res.bullets[0].anchor).toBe("Say First");
      expect(res.bullets[1].body).toContain("Kafka -> Postgres");
      expect(mockFetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("streams OpenAI/Groq SSE chunks progressively via onPartial", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      makeSseResponse([
        'data: {"choices":[{"delta":{"content":"- **First Triage:** Check pod logs.\\n"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"- **Root Fix:** Rollback revision."}}]}\n\n',
        "data: [DONE]\n\n",
      ])
    );
    vi.stubGlobal("fetch", mockFetch);

    const partials: string[] = [];
    try {
      const res = await generateInterviewCue({
        question: "Pod CrashLoopBackOff",
        mode: "DEVOPS",
        candidate: DEFAULT_SETTINGS.candidate,
        provider: {
          provider: "groq",
          apiKey: "test-groq-key",
          model: "llama-3.3-70b-versatile",
        },
        onPartial: (p) => partials.push(p.rawText),
      });

      expect(partials.length).toBe(2);
      expect(res.providerUsed).toBe("groq");
      expect(res.bullets.length).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
