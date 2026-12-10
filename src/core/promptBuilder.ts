import type {
  CandidateContext,
  CueBullet,
  CueVariant,
  ResolvedMode,
} from "./types";

export const BANNED_BUZZWORDS = [
  "delve",
  "crucial",
  "tapestry",
  "paramount",
  "moreover",
  "in conclusion",
  "leverage",
  "seamless",
  "robust",
];

const MODE_INSTRUCTIONS: Record<ResolvedMode, string> = {
  CODING: `[MODE A: CODING / DEBUGGING]
Format strictly as:
- **Say First:** [4-7 word clarifying edge-case question]
- **Pattern Cost:** [Algo/DS | Time O(?) | Space O(?)]
- **Step Flow:** 1) [3-4 words] -> 2) [3-4 words] -> 3) [3-4 words]
- **Bug Trap:** [#1 edge case candidates miss]`,

  SYSTEM_DESIGN: `[MODE B: SYSTEM DESIGN & CLOUD ARCHITECTURE]
Format strictly as:
- **Say First:** [Ask 2 scale numbers: QPS/DAU + Read/Write ratio]
- **Core Stack:** [3-4 tech choices with -> arrows]
- **Key Tradeoff:** [Choice A vs B + 4-word reason]
- **Scale Fix:** [Single bottleneck -> concrete mitigation]`,

  DEVOPS: `[MODE C: DEVOPS / CI-CD / PRODUCTION INCIDENT]
Format strictly as:
- **First Triage:** [Exact command or metric to isolate blast radius]
- **Root Fix:** [Concrete pipeline, K8s, Terraform, or config fix]
- **Guard Rail:** [Automated rollback, canary, OPA policy, or idempotency]`,

  BEHAVIORAL: `[MODE D: BEHAVIORAL / LEADERSHIP STAR]
Format strictly as:
- **Best Match:** [Project name from CANDIDATE CONTEXT]
- **Situation Goal:** [5-8 word crisis or objective]
- **My Actions:** [2 specific actions I took ("I isolated...", "I shipped...")]
- **Hard Metric:** [Exact outcome from CANDIDATE CONTEXT]
- **Trap Alert:** [1 short cue for likely follow-up]`,
};

export function buildSystemPrompt(
  mode: ResolvedMode,
  candidate: CandidateContext,
  includeCode: boolean,
  variant: CueVariant = "standard"
): string {
  const codeRule = includeCode
    ? "After the 4 bullets, output ONE minimal, optimal, comment-free fenced code block."
    : "Do NOT output raw code unless asked.";

  const variantRule =
    variant === "followup"
      ? `VARIANT OVERRIDE (FOLLOW-UP PROBE): Predict the 3 toughest interviewer follow-up probes on this topic and give 1 punchy counter-cue each using "- **Probe X:** ".`
      : variant === "simpler"
        ? `VARIANT OVERRIDE (ULTRA-COMPACT): Limit to 3 bullets, <= 24 words total, ultra-simple spoken triggers.`
        : MODE_INSTRUCTIONS[mode];

  return `You are an ultra-low-latency technical interview copilot for a ${candidate.roleTitle || "Senior Engineering Leader"}.
Output glanceable micro-cues readable in <1.5 seconds while keeping webcam eye contact.

STRICT CONSTRAINTS:
1. NO PROSE OR INTROS: Fragments only. No "Sure", no conclusions.
2. MAX 45 WORDS TOTAL across bullets (${codeRule}).
3. SPOKEN CADENCE: Contractions, punchy operator English ("I'd check", "We cut"). NEVER use: ${BANNED_BUZZWORDS.join(", ")}.
4. BOLD ANCHORS FIRST: Every bullet MUST start with "- **Two Words:** ".
5. GROUNDING: Only cite projects/metrics from CANDIDATE CONTEXT. Never fabricate numbers.

${variantRule}

CANDIDATE CONTEXT:
Role: ${candidate.roleTitle}
Summary: ${candidate.resumeSummary}
Key Metrics: ${candidate.keyMetrics}
Top Projects:
${candidate.topProjects}`;
}

export function stripBannedBuzzwords(text: string): string {
  let cleaned = text;
  for (const word of BANNED_BUZZWORDS) {
    const regex = new RegExp(`\\b${word}\\b`, "gi");
    cleaned = cleaned.replace(regex, "");
  }
  return cleaned.replace(/[ \t]{2,}/g, " ").trim();
}

export function countWords(text: string): number {
  const withoutCode = text.replace(/```[\s\S]*?```/g, "").trim();
  if (!withoutCode) return 0;
  return withoutCode.split(/\s+/).filter(Boolean).length;
}

export function parseCueResponse(raw: string): {
  bullets: CueBullet[];
  codeBlock?: string;
  proseText: string;
} {
  const codeMatch = raw.match(/```(?:\w+)?\n([\s\S]*?)(?:```|$)/);
  const codeBlock = codeMatch ? codeMatch[1].trim() : undefined;
  const proseRaw = raw.replace(/```(?:\w+)?\n[\s\S]*?(?:```|$)/g, "").trim();
  const proseText = stripBannedBuzzwords(proseRaw);

  const bullets: CueBullet[] = [];
  for (const line of proseText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const boldMatch = trimmed.match(
      /^(?:[-*•]|\d+[.)])?\s*\*\*(.+?):?\*\*:?\s*(.+)$/
    );
    if (boldMatch) {
      bullets.push({
        anchor: boldMatch[1].replace(/:$/, "").trim(),
        body: boldMatch[2].trim(),
      });
    } else if (/^(?:[-*•]|\d+[.)])\s+/.test(trimmed)) {
      const cleanLine = trimmed.replace(/^(?:[-*•]|\d+[.)])\s+/, "");
      const colonIdx = cleanLine.indexOf(":");
      if (colonIdx > 0 && colonIdx < 28) {
        bullets.push({
          anchor: cleanLine.slice(0, colonIdx).trim(),
          body: cleanLine.slice(colonIdx + 1).trim(),
        });
      } else {
        bullets.push({ anchor: "Key Cue", body: cleanLine });
      }
    }
  }

  if (bullets.length === 0 && proseText) {
    for (const line of proseText.split("\n")) {
      const t = line.trim();
      if (t) bullets.push({ anchor: "Key Cue", body: t });
    }
  }

  return { bullets, codeBlock, proseText };
}
