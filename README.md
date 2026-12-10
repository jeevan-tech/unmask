# Unmask — Aegis Interview Copilot (Chrome Extension · Manifest V3)

An ultra-low-latency Chrome Side Panel extension that streams glanceable (`<= 45 words`), resume-grounded micro-cues across **Coding**, **System Design**, **DevOps/Incident**, and **Behavioral STAR** prompts.

## Features
- **Chrome Native Side Panel (`sidePanel`):** Opens via toolbar click or `Cmd+Shift+K` (`Ctrl+Shift+K` on Windows/Linux).
- **Real-Time Token Streaming (SSE):** Progressive token rendering for **Google Gemini** (`streamGenerateContent?alt=sse`), **OpenAI**, and **Groq**, plus instant offline **Demo Mode**.
- **4 Auto-Routed Modes + Variants:** Coding (`Mode A`), System Design (`Mode B`), DevOps/Incident (`Mode C`), Behavioral STAR (`Mode D`), plus `CODE` toggle, **Follow-Up Traps**, and **Ultra-Short (<24w)**.
- **Tab & Selection Capture:** Use **Scan Tab** to extract the active page's problem text, **Voice** capture, or right-click selected text → **Send to Interview Copilot**.
- **Local Privacy & History:** Resume summary, top 4 projects, API keys, and recent cue history stay strictly in `chrome.storage.local`.

## Load in Google Chrome (Developer Mode)
1. Install, test, and build:
   ```bash
   npm install
   npm test
   npm run build
   ```
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select:
   `/Users/jeevansaisantoshbaliji/interview-copilot-chrome/dist`
5. Click the extension icon or press `Cmd+Shift+K` (`Ctrl+Shift+K`) to open the Side Panel.
