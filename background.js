// background.js — タブ状態の集約管理

const TAB_STATES = {};
const IDLE_THRESHOLD_SEC = 30;
const STALE_THRESHOLD_SEC = 120;

// Content scriptからの状態レポートを受信
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "CLAUDE_TAB_STATE" && sender.tab) {
    const tabId = sender.tab.id;

    const prev = TAB_STATES[tabId];
    const wasStreaming = prev?.status === "streaming";
    const nowStreaming = message.status === "streaming";

    TAB_STATES[tabId] = {
      tabId: tabId,
      status: message.status,
      title: message.title,
      preview: message.preview,
      url: message.url,
      lastUpdate: message.timestamp,
      // ストリーミングが終わった瞬間を記録
      lastStreamEnd: (wasStreaming && !nowStreaming) ? message.timestamp : (prev?.lastStreamEnd || null),
      // ストリーミング開始時刻
      streamStart: (!wasStreaming && nowStreaming) ? message.timestamp : (prev?.streamStart || null),
      favicon: sender.tab.favIconUrl || "",
    };

    // バッジ更新
    updateBadge();
  }

  if (message.type === "GET_TAB_STATES") {
    // popupからのリクエスト
    const states = getEnrichedStates();
    sendResponse({ states });
    return true;
  }

  if (message.type === "FOCUS_TAB") {
    chrome.tabs.update(message.tabId, { active: true });
    chrome.tabs.get(message.tabId, (tab) => {
      if (tab?.windowId) {
        chrome.windows.update(tab.windowId, { focused: true });
      }
    });
  }
});

// タブが閉じられたら状態を削除
chrome.tabs.onRemoved.addListener((tabId) => {
  delete TAB_STATES[tabId];
  updateBadge();
});

// 状態にメタ情報を付与
function getEnrichedStates() {
  const now = Date.now();
  const enriched = {};

  for (const [tabId, state] of Object.entries(TAB_STATES)) {
    const age = (now - state.lastUpdate) / 1000;
    let displayStatus = state.status;

    // content scriptから5秒以上応答がない = タブが非アクティブまたは閉じられた可能性
    if (age > 15) {
      displayStatus = "unknown";
    } else if (state.status === "idle" && age > STALE_THRESHOLD_SEC) {
      displayStatus = "stale";
    }

    enriched[tabId] = {
      ...state,
      displayStatus,
      idleSeconds: state.status === "idle" ? Math.floor(age) : 0,
      streamDuration: state.status === "streaming" && state.streamStart
        ? Math.floor((now - state.streamStart) / 1000) : 0,
    };
  }

  return enriched;
}

// バッジにストリーミング中のタブ数を表示
function updateBadge() {
  const streamingCount = Object.values(TAB_STATES)
    .filter(s => s.status === "streaming").length;
  const totalCount = Object.keys(TAB_STATES).length;

  if (streamingCount > 0) {
    chrome.action.setBadgeText({ text: `${streamingCount}` });
    chrome.action.setBadgeBackgroundColor({ color: "#22c55e" });
  } else if (totalCount > 0) {
    chrome.action.setBadgeText({ text: `${totalCount}` });
    chrome.action.setBadgeBackgroundColor({ color: "#64748b" });
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}

// 定期的にバッジを更新
setInterval(updateBadge, 3000);
