import React, { useEffect, useState } from "react";
import { CheckCircle2, Mic, RotateCcw, Shield } from "lucide-react";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../core/storage";
import type { ExtensionSettings } from "../core/types";

export default function OptionsApp() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2400);
  };

  const handleReset = async () => {
    setSettings(DEFAULT_SETTINGS);
    await saveSettings(DEFAULT_SETTINGS);
    setSaved(true);
    setTimeout(() => setSaved(false), 2400);
  };

  const requestMicPermission = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicStatus("Microphone API unavailable in this browser.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicStatus("Microphone enabled for extension!");
    } catch (err) {
      setMicStatus(err instanceof Error ? err.message : "Microphone permission denied.");
    }
  };

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "28px 18px" }}>
      <div className="card" style={{ padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <Shield size={22} color="#38bdf8" />
          <div>
            <h1 style={{ margin: 0, fontSize: 18 }}>
              Aegis Interview Copilot — Candidate Context &amp; API Setup
            </h1>
            <p style={{ margin: "3px 0 0", fontSize: 12, color: "#94a3b8" }}>
              Stored strictly in local Chrome storage (`chrome.storage.local`). Never sent anywhere except your selected LLM endpoint.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <div>
              <label className="label">AI Provider</label>
              <select
                className="field"
                value={settings.provider.provider}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    provider: {
                      ...s.provider,
                      provider: e.target.value as ExtensionSettings["provider"]["provider"],
                    },
                  }))
                }
              >
                <option value="demo">Built-In Demo (No Key)</option>
                <option value="gemini">Google Gemini API</option>
                <option value="openai">OpenAI API</option>
                <option value="groq">Groq OpenAI-Compatible</option>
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
            <div>
              <label className="label">Default Mode</label>
              <select
                className="field"
                value={settings.preferredMode}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    preferredMode: e.target.value as ExtensionSettings["preferredMode"],
                  }))
                }
              >
                <option value="AUTO">Auto-Detect</option>
                <option value="CODING">Mode A · Coding</option>
                <option value="SYSTEM_DESIGN">Mode B · System Design</option>
                <option value="DEVOPS">Mode C · DevOps</option>
                <option value="BEHAVIORAL">Mode D · Behavioral STAR</option>
              </select>
            </div>
          </div>

          {settings.provider.provider !== "demo" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label className="label">API Key</label>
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
                  placeholder="AIza... or sk-..."
                />
              </div>
              <div>
                <label className="label">Custom Base URL (Optional)</label>
                <input
                  className="field"
                  value={settings.provider.customBaseUrl || ""}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      provider: { ...s.provider, customBaseUrl: e.target.value },
                    }))
                  }
                  placeholder="https://api.openai.com/v1"
                />
              </div>
            </div>
          )}

          <div>
            <label className="label">Target Role Title</label>
            <input
              className="field"
              value={settings.candidate.roleTitle}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  candidate: { ...s.candidate, roleTitle: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label className="label">Resume Summary</label>
            <textarea
              className="field"
              rows={3}
              value={settings.candidate.resumeSummary}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  candidate: { ...s.candidate, resumeSummary: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label className="label">Key Quantifiable Metrics</label>
            <textarea
              className="field"
              rows={2}
              value={settings.candidate.keyMetrics}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  candidate: { ...s.candidate, keyMetrics: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label className="label">Top 4 Projects (Grounding Context)</label>
            <textarea
              className="field"
              rows={6}
              value={settings.candidate.topProjects}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  candidate: { ...s.candidate, topProjects: e.target.value },
                }))
              }
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button type="button" className="btn" onClick={() => void handleReset()}>
                <RotateCcw size={13} />
                Reset Defaults
              </button>
              <button type="button" className="btn" onClick={() => void requestMicPermission()}>
                <Mic size={13} />
                Allow Mic
              </button>
              {micStatus && <span style={{ fontSize: 11, color: "#38bdf8" }}>{micStatus}</span>}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {saved && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 12,
                    color: "#34d399",
                  }}
                >
                  <CheckCircle2 size={14} />
                  Saved
                </span>
              )}
              <button type="submit" className="btn btn-primary" style={{ padding: "8px 16px" }}>
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
