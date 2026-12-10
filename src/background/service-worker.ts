const CONTEXT_MENU_ID = "aegis-send-to-copilot";
const PENDING_QUESTION_KEY = "aegis_pending_question_v1";

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Send to Interview Copilot",
      contexts: ["selection"],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !info.selectionText) return;
  const text = info.selectionText.trim();
  if (!text) return;

  await chrome.storage.local.set({ [PENDING_QUESTION_KEY]: text });

  if (tab?.id && chrome.sidePanel?.open) {
    try {
      await chrome.sidePanel.open({ tabId: tab.id });
    } catch {
      // ignore if window already has panel open
    }
  }

  try {
    await chrome.runtime.sendMessage({ type: "COPILOT_QUESTION", text });
  } catch {
    // sidepanel will consume pending question on mount
  }
});
