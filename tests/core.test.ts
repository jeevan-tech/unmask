import { describe, expect, it } from "vitest";
import { generateInterviewCue } from "../src/core/llmClient";
import { resolveInterviewMode } from "../src/core/modeRouter";
import {
  buildSystemPrompt,
  countWords,
  parseCueResponse,
  stripBannedBuzzwords,
} from "../src/core/promptBuilder";
import { DEFAULT_SETTINGS } from "../src/core/storage";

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
  it("strips banned buzzwords and parses bold 2-word anchors", () => {
    const raw = `
- **Say First:** Ask if duplicates exist.
- **Key Tradeoff:** Moreover, it is crucial to use a hash map.
\`\`\`python
def f(x):
    return x
\`\`\`
`;
    const parsed = parseCueResponse(raw);
    expect(parsed.bullets.length).toBe(2);
    expect(parsed.bullets[0].anchor).toBe("Say First");
    expect(parsed.bullets[1].body.toLowerCase()).not.toContain("crucial");
    expect(parsed.bullets[1].body.toLowerCase()).not.toContain("moreover");
    expect(parsed.codeBlock).toContain("def f(x):");
    expect(countWords(parsed.proseText)).toBeLessThanOrEqual(45);
  });

  it("embeds candidate context into the system prompt", () => {
    const prompt = buildSystemPrompt("BEHAVIORAL", DEFAULT_SETTINGS.candidate, false);
    expect(prompt).toContain("AegisOS Sentinel");
    expect(prompt).toContain("MAX 45 WORDS TOTAL");
  });

  it("stripBannedBuzzwords removes all banned words", () => {
    const cleaned = stripBannedBuzzwords("Delve into crucial seamless robust tapestry");
    expect(cleaned).toBe("into");
  });
});

describe("llmClient demo mode", () => {
  it("returns <=45 word micro-cues across all 4 modes and supports CODE toggle", async () => {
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
  });
});
