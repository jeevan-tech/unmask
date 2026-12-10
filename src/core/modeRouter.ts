import type { InterviewMode, ResolvedMode } from "./types";

const MODE_PATTERNS: { mode: ResolvedMode; keywords: RegExp }[] = [
  {
    mode: "BEHAVIORAL",
    keywords:
      /\b(tell me about a time|conflict|disagree|mistake|failure|leadership|stakeholder|deadline|proud of|challenging project|mentor|manage|team)\b/i,
  },
  {
    mode: "DEVOPS",
    keywords:
      /\b(kubernetes|k8s|pod|crashloop|terraform|docker|ci\/cd|github actions|pipeline|cloud run|helm|incident|outage|rollback|canary|prometheus|grafana|iam|vpc|nginx|tls)\b/i,
  },
  {
    mode: "SYSTEM_DESIGN",
    keywords:
      /\b(design a|scale|qps|dau|architecture|distributed|kafka|redis|sharding|partition|load balancer|rate limit|cdn|pub\/sub|eventual consistency|microservice|throughput)\b/i,
  },
  {
    mode: "CODING",
    keywords:
      /\b(algorithm|array|string|tree|graph|linked list|hash map|two pointer|sliding window|dynamic programming|binary search|recursion|leetcode|o\(n\)|complexity|debug|function|sql query|invert|merge|sort)\b/i,
  },
];

export function resolveInterviewMode(
  question: string,
  override: InterviewMode = "AUTO"
): ResolvedMode {
  if (override !== "AUTO") {
    return override;
  }

  const trimmed = question.trim();
  if (!trimmed) return "SYSTEM_DESIGN";

  for (const rule of MODE_PATTERNS) {
    if (rule.keywords.test(trimmed)) {
      return rule.mode;
    }
  }

  return "SYSTEM_DESIGN";
}

export const MODE_LABELS: Record<ResolvedMode, string> = {
  CODING: "Mode A · Coding",
  SYSTEM_DESIGN: "Mode B · System Design",
  DEVOPS: "Mode C · DevOps / Incident",
  BEHAVIORAL: "Mode D · Behavioral STAR",
};
