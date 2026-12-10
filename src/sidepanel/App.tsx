import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  History,
  Mic,
  MicOff,
  ScanText,
  Send,
  Settings,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";
import { generateInterviewCue } from "../core/llmClient";
import { MODE_LABELS, resolveInterviewMode } from "../core/modeRouter";
import {
  consumePendingQuestion,
  DEFAULT_SETTINGS,
  loadHistory,
  loadSettings,
  saveHistory,
  saveSettings,
} from "../core/storage";
import type {
  CueHistoryItem,
  CueResponse,
  CueVariant,
  ExtensionSettings,
  InterviewMode,
} from "../core/types";

const MODE_OPTIONS: { id: InterviewMode; label: string }[] = [
  { id: "AUTO", label: "Auto" },
  { id: "CODING", label: "Coding" },
  { id: "SYSTEM_DESIGN", label: "Design" },
  { id: "DEVOPS", label: "DevOps" },
  { id: "BEHAVIORAL", label: "STAR" },
];

const QUICK_PROMPTS = [
  "Design a distributed rate limiter handling 50k QPS",
  "Two sum with duplicate values — optimize memory",
  "Kubernetes pod stuck in CrashLoopBackOff after deploy",
  "Tell me about a time you resolved a critical outage",
];

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((evt: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((evt: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [modeOverride, setModeOverride] = useState<InterviewMode>("AUTO");
  const [includeCode, setIncludeCode] = useState(false);
  const [question, setQuestion] = useState("");
  const [cue, setCue] = useState<CueResponse | null>(null);
  const [history, setHistory] = useState<CueHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCue, setCopiedCue] = useState(false);
  const [listening, setListening] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const runCue = useCallback(
    async (
      rawQuestion: string,
      override: InterviewMode = modeOverride,
      codeFlag: boolean = includeCode,
      activeSettings: ExtensionSettings = settings,
      variant: CueVariant = "standard"
    ) => {
      const q = rawQuestion.trim();
      if (!q) return;
      setLoading(true);
      setError(null);
      setShowHistory(false);
      try {
        const resolved = resolveInterviewMode(q, override);
        const result = await generateInterviewCue({
          question: q,
          mode: resolved,
          candidate: activeSettings.candidate,
          provider: activeSettings.provider,
          includeCode: codeFlag,
          variant,
          onPartial: (partial) => {
            setCue(partial);
          },
        });
        setCue(result);
        setHistory((prev) => {
          const next: CueHistoryItem[] = [
            { id: `${Date.now()}`, question: q, cue: result },
            ...prev.filter((item) => item.question !== q || variant !== "standard"),
          ].slice(0, 10);
          void saveHistory(next);
          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to generate cue.");
      } finally {
        setLoading(false);
      }
    },
    [includeCode, modeOverride, settings]
  );

  const runCueRef = useRef(runCue);
  useEffect(() => {
    runCueRef.current = runCue;
  }, [runCue]);

  useEffect(() => {
    let mounted = true;

    void (async () => {
      const [loaded, savedHist] = await Promise.all([loadSettings(), loadHistory()]);
      if (!mounted) return;
      setSettings(loaded);
      setModeOverride(loaded.preferredMode);
      setHistory(savedHist);

      const pending = await consumePendingQuestion();
      if (pending && mounted) {
        setQuestion(pending);
        await runCueRef.current(pending, loaded.preferredMode, false, loaded, "standard");
      }
    })();

    const onMessage = (msg: { type?: string; text?: string }) => {
      if (msg?.type === "COPILOT_QUESTION" && msg.text) {
        setQuestion(msg.text);
        void consumePendingQuestion();
        void runCueRef.current(msg.text);
      }
    };

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName === "local" && changes.aegis_interview_copilot_settings_v1) {
        void loadSettings().then((updated) => {
          if (mounted) setSettings(updated);
        });
      }
    };

    if (typeof chrome !== "undefined") {
      chrome.runtime?.onMessage?.addListener(onMessage);
      chrome.storage?.onChanged?.addListener(onStorageChanged);
    }

    return () => {
      mounted = false;
      if (typeof chrome !== "undefined") {
        chrome.runtime?.onMessage?.removeListener(onMessage);
        chrome.storage?.onChanged?.removeListener(onStorageChanged);
      }
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Speech recognition unavailable here. Type, paste, or use Scan Tab.");
      return;
    }

    setError(null);
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (evt) => {
      let transcript = "";
      for (let i = 0; i < evt.results.length; i++) {
        transcript += evt.results[i][0].transcript + " ";
      }
      setQuestion(transcript.trim());
    };
    rec.onerror = (evt) => {
      setError(
        evt.error === "not-allowed"
          ? "Mic blocked in side panel — click gear -> Full Page -> Allow Mic."
          : `Mic: ${evt.error}`
      );
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const scanActiveTab = async () => {
    setError(null);
    if (typeof chrome === "undefined" || !chrome.tabs?.query || !chrome.scripting?.executeScript) {
      setError("Scan Tab works inside Chrome. Paste or highlight text on a webpage.");
      return;
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setError("No active tab found.");
        return;
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const selected = window.getSelection()?.toString().trim();
          if (selected) return selected.slice(0, 1800);
          const mainEl =
            document.querySelector("main, article, [data-track-load='description_content']") ||
            document.body;
          return (mainEl?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 1400);
        },
      });
      const extracted = results?.[0]?.result?.trim();
      if (!extracted) {
        setError("No readable question found on tab. Highlight text -> Right-click -> Send.");
        return;
      }
      setQuestion(extracted);
      await runCue(extracted);
    } catch {
      setError("Highlight text on page -> Right-click -> Send to Interview Copilot.");
    }
  };

  const handleSaveQuickSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings(settings);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const openFullOptions = () => {
    if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      setShowQuickSettings((v) => !v);
    }
  };

  const copyCode = async () => {
    if (!cue?.codeBlock) return;
    await navigator.clipboard.writeText(cue.codeBlock);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const copyAllCues = async () => {
    if (!cue) return;
    const text = cue.bullets.map((b) => `${b.anchor}: ${b.body}`).join("\n");
    await navigator.clipboard.writeText(text);
    setCopiedCue(true);
    setTimeout(() => setCopiedCue(false), 1500);
  };

  const isLiveKey = settings.provider.provider !== "demo" && Boolean(settings.provider.apiKey.trim());

  return (
    <div className="hud-shell">
      {/* Top Status HUD */}
      <div className="card topbar">
        <div className="brand">
          <Shield size={15} color="#38bdf8" />
          <span>Aegis Copilot</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span className={`badge ${isLiveKey ? "live" : "demo"}`}>
            {cue?.streaming
              ? "STREAMING"
              : isLiveKey
                ? settings.provider.provider.toUpperCase()
                : "DEMO"}
          </span>
          {cue && (
            <span className={`badge ${cue.wordCount > 45 ? "warn" : ""}`}>
              {cue.wordCount}w · {cue.latencyMs}ms
            </span>
          )}
          <button
            type="button"
            className="btn"
            style={{ padding: "4px 6px" }}
            onClick={() => {
              setShowHistory((v) => !v);
              setShowQuickSettings(false);
            }}
            title="Recent Cues History"
            aria-label="Toggle History"
          >
            <History size={13} />
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: "4px 6px" }}
            onClick={() => {
              setShowQuickSettings((v) => !v);
              setShowHistory(false);
            }}
            title="Context & API Settings"
            aria-label="Toggle Settings"
          >
            <Settings size={13} />
          </button>
        </div>
      </div>

      {/* Inline Settings / Resume Grounding Drawer */}
      {showQuickSettings && (
        <form className="card" onSubmit={handleSaveQuickSettings} style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="label" style={{ margin: 0 }}>
              Provider & Resume Grounding
            </span>
            <button
              type="button"
              onClick={openFullOptions}
              style={{
                background: "none",
                border: "none",
                color: "#38bdf8",
                fontSize: 11,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Full Page →
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <div>
              <label className="label">Engine</label>
              <select
                className="field"
                value={settings.provider.provider}
                onChange={(e) => {
                  const nextProvider = e.target.value as ExtensionSettings["provider"]["provider"];
                  const nextModel =
                    nextProvider === "gemini"
                      ? "gemini-2.5-flash"
                      : nextProvider === "openai"
                        ? "gpt-4o-mini"
                        : nextProvider === "groq"
                          ? "llama-3.3-70b-versatile"
                          : settings.provider.model;
                  setSettings((s) => ({
                    ...s,
                    provider: {
                      ...s.provider,
                      provider: nextProvider,
                      model: nextModel,
                    },
                  }));
                }}
              >
                <option value="demo">Demo (No Key)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="groq">Groq (Fast)</option>
              </select>
            </div>
            <div>
              <label className="label">Model</label>
              <input
                className="field"
                value={settings.provider.model}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    provider: { ...s.provider, model: e.target.value },
                  }))
                }
                placeholder="gemini-2.5-flash"
              />
            </div>
          </div>

          {settings.provider.provider !== "demo" && (
            <div>
              <label className="label">API Key (Stored Locally)</label>
              <input
                type="password"
                className="field"
                value={settings.provider.apiKey}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    provider: { ...s.provider, apiKey: e.target.value },
                  }))
                }
                placeholder="Paste API key..."
              />
            </div>
          )}

          <div>
            <label className="label">Top 4 Projects & Metrics</label>
            <textarea
              className="field"
              rows={3}
              value={settings.candidate.topProjects}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  candidate: { ...s.candidate, topProjects: e.target.value },
                }))
              }
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "#34d399" }}>
              {savedNotice ? "Saved to chrome.storage.local" : ""}
            </span>
            <button type="submit" className="btn btn-primary">
              Save Context
            </button>
          </div>
        </form>
      )}

      {/* History Drawer */}
      {showHistory && (
        <div className="card" style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="label" style={{ margin: 0 }}>
              Recent Cues ({history.length})
            </span>
            {history.length > 0 && (
              <button
                type="button"
                className="btn"
                style={{ padding: "3px 7px", fontSize: 10 }}
                onClick={() => {
                  setHistory([]);
                  void saveHistory([]);
                }}
              >
                Clear
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <div style={{ fontSize: 11.5, color: "#94a3b8" }}>No recent cues yet.</div>
          ) : (
            history.map((item) => (
              <button
                key={item.id}
                type="button"
                className="cue-item"
                style={{ textAlign: "left", cursor: "pointer", padding: "7px 9px", fontSize: 11.5 }}
                onClick={() => {
                  setQuestion(item.question);
                  setCue(item.cue);
                  setShowHistory(false);
                }}
              >
                <span className="cue-anchor">{item.cue.mode}:</span>
                <span className="cue-body">
                  {item.question.length > 62 ? `${item.question.slice(0, 62)}...` : item.question}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* Mode Routing Bar */}
      <div className="pill-row">
        {MODE_OPTIONS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`pill ${modeOverride === m.id ? "active" : ""}`}
            onClick={() => setModeOverride(m.id)}
          >
            {m.label}
          </button>
        ))}
        <button
          type="button"
          className={`pill ${includeCode ? "code-active" : ""}`}
          onClick={() => setIncludeCode((v) => !v)}
          title="Include minimal optimal raw code"
          style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <Code2 size={11} />
          CODE
        </button>
      </div>

      {/* Glanceable Micro-Cue Output Area */}
      <div className="card" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
        {error && <div className="error-banner">{error}</div>}

        {loading && !cue?.streaming ? (
          <div style={{ padding: "28px 0", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
            <Zap size={18} color="#38bdf8" style={{ marginBottom: 6 }} />
            <div>Synthesizing &lt;45w Micro-Cue...</div>
          </div>
        ) : cue ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="badge demo">{MODE_LABELS[cue.mode]}</span>
              <button
                type="button"
                onClick={() => void copyAllCues()}
                className="btn"
                style={{ padding: "3px 7px", fontSize: 10 }}
              >
                {copiedCue ? <Check size={10} color="#34d399" /> : <Copy size={10} />}
                {copiedCue ? "Copied" : "Copy Cue"}
              </button>
            </div>

            <div className="cue-list">
              {cue.bullets.map((b, idx) => {
                const lower = b.anchor.toLowerCase();
                const toneClass =
                  lower.includes("trap") ||
                  lower.includes("tradeoff") ||
                  lower.includes("triage") ||
                  lower.includes("probe")
                    ? "trap"
                    : lower.includes("metric") || lower.includes("guard") || lower.includes("fix")
                      ? "metric"
                      : "";
                return (
                  <div key={idx} className={`cue-item ${toneClass}`}>
                    <span className="cue-anchor">{b.anchor}:</span>
                    <span className="cue-body">{b.body}</span>
                  </div>
                );
              })}
            </div>

            {cue.codeBlock && (
              <div className="code-block">
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="btn"
                  style={{ position: "absolute", top: 6, right: 6, padding: "3px 6px" }}
                  aria-label="Copy code"
                >
                  {copiedCode ? <Check size={11} color="#34d399" /> : <Copy size={11} />}
                </button>
                {cue.codeBlock}
              </div>
            )}

            {/* Instant Follow-Up / Simpler Triggers */}
            {!cue.streaming && question.trim() && (
              <div className="pill-row" style={{ marginTop: "auto", paddingTop: 4 }}>
                <button
                  type="button"
                  className="pill"
                  disabled={loading}
                  onClick={() => void runCue(question, modeOverride, includeCode, settings, "followup")}
                >
                  Follow-Up Traps
                </button>
                <button
                  type="button"
                  className="pill"
                  disabled={loading}
                  onClick={() => void runCue(question, modeOverride, false, settings, "simpler")}
                >
                  Ultra-Short (&lt;24w)
                </button>
              </div>
            )}
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#cbd5e1" }}>
              <Sparkles size={14} color="#e879f9" />
              <span>Instant Test Triggers (Click to Run):</span>
            </div>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                className="cue-item"
                style={{ textAlign: "left", cursor: "pointer", fontSize: 12, color: "#cbd5e1" }}
                onClick={() => {
                  setQuestion(qp);
                  void runCue(qp);
                }}
              >
                {qp}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Question Capture Bar */}
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          void runCue(question);
        }}
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      >
        <textarea
          className="input-box"
          rows={2}
          placeholder="Paste question (Enter = Cue, Esc = Clear)..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void runCue(question);
            } else if (e.key === "Escape") {
              setQuestion("");
            }
          }}
        />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <div style={{ display: "flex", gap: 5 }}>
            <button
              type="button"
              onClick={toggleVoice}
              className={`btn ${listening ? "btn-mic-on" : ""}`}
            >
              {listening ? <MicOff size={13} /> : <Mic size={13} />}
              {listening ? "Stop" : "Voice"}
            </button>
            <button
              type="button"
              onClick={() => void scanActiveTab()}
              className="btn"
              title="Extract problem text from current browser tab"
            >
              <ScanText size={13} />
              Scan Tab
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="btn btn-primary"
          >
            <Send size={13} />
            Get Cue
          </button>
        </div>
      </form>
    </div>
  );
}
