import type { CueHistoryItem, ExtensionSettings } from "./types";

const STORAGE_KEY = "aegis_interview_copilot_settings_v1";
const PENDING_QUESTION_KEY = "aegis_pending_question_v1";
const HISTORY_KEY = "aegis_interview_copilot_history_v1";

export const DEFAULT_SETTINGS: ExtensionSettings = {
  preferredMode: "AUTO",
  provider: {
    provider: "demo",
    apiKey: "",
    model: "gemini-2.5-flash",
    customBaseUrl: "",
  },
  candidate: {
    roleTitle: "Senior Software / Cloud & DevOps Architect",
    resumeSummary:
      "8+ years building distributed financial systems, multi-region Kubernetes/Cloud Run platforms, and deterministic AI guardrails.",
    keyMetrics:
      "99.99% uptime SLA, cut MTTR from 42m to <2s, $0.00 ledger drift, 0% hallucination leakage.",
    topProjects: [
      "1. AegisOS Sentinel: 3D WebGL + FastAPI + PostgreSQL 16 reliability platform on Cloud Run with SHA-256 hash-chained AI rollback (<10ms).",
      "2. Idempotent Settlement Mesh: Redis + Postgres deduplication shield absorbing 340+ retries/sec with zero double charges.",
      "3. Multi-Region CI/CD Zero-Downtime Pipeline: Cloud Build + Terraform scale-to-zero Cloud Run rollouts with automated health gates.",
      "4. Neuro-Symbolic SQL Deflection Core: Read-only deterministic query verifier eliminating LLM hallucination in Tier-0 escalations.",
    ].join("\n"),
  },
};

function hasChromeStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<ExtensionSettings> {
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const saved = result[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
    if (saved) {
      return {
        preferredMode: saved.preferredMode || DEFAULT_SETTINGS.preferredMode,
        candidate: { ...DEFAULT_SETTINGS.candidate, ...(saved.candidate || {}) },
        provider: { ...DEFAULT_SETTINGS.provider, ...(saved.provider || {}) },
      };
    }
  } else if (typeof localStorage !== "undefined") {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<ExtensionSettings>;
        return {
          preferredMode: parsed.preferredMode || DEFAULT_SETTINGS.preferredMode,
          candidate: { ...DEFAULT_SETTINGS.candidate, ...(parsed.candidate || {}) },
          provider: { ...DEFAULT_SETTINGS.provider, ...(parsed.provider || {}) },
        };
      } catch {
        // ignore corrupted local storage
      }
    }
  }
  return DEFAULT_SETTINGS;
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });
  } else if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
}

export async function loadHistory(): Promise<CueHistoryItem[]> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(HISTORY_KEY);
    return (res[HISTORY_KEY] as CueHistoryItem[] | undefined) || [];
  }
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as CueHistoryItem[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function saveHistory(items: CueHistoryItem[]): Promise<void> {
  const trimmed = items.slice(0, 10);
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [HISTORY_KEY]: trimmed });
  } else if (typeof localStorage !== "undefined") {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  }
}

export async function setPendingQuestion(question: string): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [PENDING_QUESTION_KEY]: question });
  }
}

export async function consumePendingQuestion(): Promise<string | null> {
  if (!hasChromeStorage()) return null;
  const res = await chrome.storage.local.get(PENDING_QUESTION_KEY);
  const q = res[PENDING_QUESTION_KEY] as string | undefined;
  if (q) {
    await chrome.storage.local.remove(PENDING_QUESTION_KEY);
    return q;
  }
  return null;
}
