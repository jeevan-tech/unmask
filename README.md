# Aegis Interview Copilot (Chrome Extension · Manifest V3)

An ultra-low-latency Chrome Side Panel extension that feeds glanceable (`<= 45 words`), resume-grounded micro-cues across **Coding**, **System Design**, **DevOps/Incident**, and **Behavioral STAR** prompts.

## Features
- **Chrome Native Side Panel (`sidePanel`):** Opens via toolbar click or `Cmd+Shift+K` (`Ctrl+Shift+K` on Windows/Linux).
- **4 Auto-Routed Modes:** Coding (`Mode A`), System Design (`Mode B`), DevOps/Incident (`Mode C`), Behavioral STAR (`Mode D`), plus a `CODE` toggle for clean optimal code.
- **Right-Click Context Menu:** Select any question on a webpage → **Send to Interview Copilot**.
- **Built-in Demo + BYOK Providers:** Works immediately in Demo mode, or connect your own **Google Gemini**, **OpenAI**, or **Groq** key in `chrome.storage.local`.

## Load in Google Chrome (Developer Mode)
1. Build the extension (already built in `dist/`):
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
