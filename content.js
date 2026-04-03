// content.js — claude.ai のページ内で動作し、DOM変化を監視する

(() => {
  "use strict";

  const THROTTLE_MS = 2000;
  let lastReport = 0;
  let isStreaming = false;

  // ── ストリーミング検知 ──
  // claude.aiはレスポンス生成中に特定のDOM要素を更新し続ける
  // それを MutationObserver で検知する

  function detectStatus() {
    // 停止ボタンが表示されている = ストリーミング中
    const stopBtn = document.querySelector('[aria-label="Stop Response"]')
      || document.querySelector('button[aria-label="Stop"]')
      || document.querySelector('[data-testid="stop-button"]');

    // フォールバック: ストリーミングのインジケーター系
    const thinkingIndicator = document.querySelector('[data-is-streaming="true"]')
      || document.querySelector('.animate-pulse')
      || document.querySelector('[class*="streaming"]');

    // テキスト入力欄にフォーカスがあるか（ユーザー操作の可能性）
    const inputFocused = document.activeElement?.tagName === "TEXTAREA"
      || document.activeElement?.getAttribute("contenteditable") === "true";

    if (stopBtn || thinkingIndicator) {
      return "streaming";
    }

    if (inputFocused) {
      return "user_typing";
    }

    return "idle";
  }

  function getConversationTitle() {
    // タブタイトルから取得（最もシンプルで確実）
    const title = document.title || "";
    // "Claude" だけの場合は新規チャット
    if (title === "Claude" || title === "") {
      return "新規チャット";
    }
    // "conversation title - Claude" のパターン
    return title.replace(/\s*[-–—]\s*Claude\s*$/, "").trim() || "チャット";
  }

  function getLastMessagePreview() {
    // 最後のアシスタントメッセージのプレビューを取得
    const messages = document.querySelectorAll('[data-testid^="assistant-"]')
      || document.querySelectorAll('.font-claude-message');

    if (messages.length === 0) {
      // フォールバック: role=assistant的な要素を探す
      const allMsgContainers = document.querySelectorAll('[class*="message"]');
      const last = allMsgContainers[allMsgContainers.length - 1];
      if (last) {
        const text = last.textContent?.trim() || "";
        return text.substring(0, 100);
      }
      return "";
    }

    const lastMsg = messages[messages.length - 1];
    const text = lastMsg.textContent?.trim() || "";
    return text.substring(0, 100);
  }

  function reportState() {
    const now = Date.now();
    if (now - lastReport < THROTTLE_MS) return;
    lastReport = now;

    const status = detectStatus();
    const newIsStreaming = status === "streaming";

    // ストリーミング状態が変化した場合、または定期報告
    const payload = {
      type: "CLAUDE_TAB_STATE",
      status: status,
      title: getConversationTitle(),
      preview: getLastMessagePreview(),
      url: window.location.href,
      timestamp: now,
    };

    try {
      chrome.runtime.sendMessage(payload);
    } catch (e) {
      // Extension context invalidated — ignore
    }

    isStreaming = newIsStreaming;
  }

  // ── MutationObserver: DOM変化の検知 ──
  const observer = new MutationObserver((mutations) => {
    // ストリーミング中のテキスト追加など、意味のある変化があったら報告
    let hasRelevantChange = false;

    for (const mutation of mutations) {
      if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
        hasRelevantChange = true;
        break;
      }
      if (mutation.type === "characterData") {
        hasRelevantChange = true;
        break;
      }
      if (mutation.type === "attributes") {
        const attr = mutation.attributeName;
        if (attr === "data-is-streaming" || attr === "class" || attr === "aria-label") {
          hasRelevantChange = true;
          break;
        }
      }
    }

    if (hasRelevantChange) {
      reportState();
    }
  });

  // メインのチャットエリアを監視
  function startObserving() {
    const target = document.querySelector("main")
      || document.querySelector("#__next")
      || document.body;

    observer.observe(target, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-is-streaming", "class", "aria-label"],
    });
  }

  // ── 定期報告（フォールバック）──
  // MutationObserverが拾えない変化に対応するため、定期的にも報告
  setInterval(reportState, 5000);

  // ── 初期化 ──
  startObserving();
  reportState();

  // ページ遷移（SPA内）の検知
  let lastUrl = location.href;
  const urlObserver = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      // 少し待ってから再初期化
      setTimeout(() => {
        reportState();
      }, 1000);
    }
  });
  urlObserver.observe(document.body, { childList: true, subtree: true });
})();
