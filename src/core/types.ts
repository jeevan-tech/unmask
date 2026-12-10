export type InterviewMode =
  | "AUTO"
  | "CODING"
  | "SYSTEM_DESIGN"
  | "DEVOPS"
  | "BEHAVIORAL";

export type ResolvedMode = Exclude<InterviewMode, "AUTO">;

export type LlmProvider = "demo" | "gemini" | "openai" | "groq";

export type CueVariant = "standard" | "followup" | "simpler";

export interface CandidateContext {
  roleTitle: string;
  resumeSummary: string;
  keyMetrics: string;
  topProjects: string;
}

export interface ProviderConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  customBaseUrl?: string;
}

export interface CueBullet {
  anchor: string;
  body: string;
}

export interface CueResponse {
  mode: ResolvedMode;
  bullets: CueBullet[];
  rawText: string;
  codeBlock?: string;
  wordCount: number;
  latencyMs: number;
  providerUsed: LlmProvider;
  streaming?: boolean;
  timestamp: string;
}

export interface CueHistoryItem {
  id: string;
  question: string;
  cue: CueResponse;
}

export interface ExtensionSettings {
  candidate: CandidateContext;
  provider: ProviderConfig;
  preferredMode: InterviewMode;
}
