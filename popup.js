// popup.js — ダッシュボード表示ロジック

const STATUS_CONFIG = {
  streaming: { label: "生成中", icon: "⚡", badge: "badge-streaming" },
  user_typing: { label: "入力中", icon: "✏️", badge: "badge-user_typing" },
  idle: { label: "待機中", icon: "⏳", badge: "badge-idle" },
  stale: { label: "無応答", icon: "🔴", badge: "badge-stale" },
  unknown: { label: "不明", icon: "❓", badge: "badge-unknown" },
};

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h${m % 60}m`;
}

function renderStates(states) {
  const tabList = document.getElementById("tabList");
  const statsEl = document.getElementById("stats");
  const footerEl = document.getElementById("footer");

  const entries = Object.values(states);

  if (entries.length === 0) {
    tabList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👀</div>
        <div class="empty-title">Claude タブが見つかりません</div>
        <div class="empty-desc">
          claude.ai のタブを開くと<br>ここに状態が表示されます
        </div>
      </div>
    `;
    statsEl.innerHTML = "";
    footerEl.textContent = "監視中...";
    return;
  }

  // Sort: streaming first, then idle, then stale, then unknown
  const order = { streaming: 0, user_typing: 1, idle: 2, stale: 3, unknown: 4 };
  entries.sort((a, b) => (order[a.displayStatus] || 9) - (order[b.displayStatus] || 9));

  // Stats
  const counts = { streaming: 0, idle: 0, stale: 0 };
  entries.forEach((e) => {
    if (e.displayStatus === "streaming") counts.streaming++;
    else if (e.displayStatus === "idle" || e.displayStatus === "user_typing") counts.idle++;
    else if (e.displayStatus === "stale") counts.stale++;
  });

  statsEl.innerHTML = `
    ${counts.streaming > 0 ? `<div class="stat"><span class="stat-dot streaming"></span>${counts.streaming}</div>` : ""}
    ${counts.idle > 0 ? `<div class="stat"><span class="stat-dot idle"></span>${counts.idle}</div>` : ""}
    ${counts.stale > 0 ? `<div class="stat"><span class="stat-dot stale"></span>${counts.stale}</div>` : ""}
  `;

  // Cards
  tabList.innerHTML = entries.map((tab) => {
    const cfg = STATUS_CONFIG[tab.displayStatus] || STATUS_CONFIG.unknown;
    const now = Date.now();
    const idleSec = Math.floor((now - tab.lastUpdate) / 1000);

    let metaRight = "";
    if (tab.displayStatus === "streaming" && tab.streamDuration > 0) {
      metaRight = `<span class="stream-timer">⚡ ${formatDuration(tab.streamDuration)}</span>`;
    } else if (tab.displayStatus === "stale") {
      metaRight = `<span class="idle-timer alert">⚠ ${formatDuration(idleSec)} 無応答</span>`;
    } else if (tab.displayStatus === "idle" && idleSec > 30) {
      metaRight = `<span class="idle-timer">${formatDuration(idleSec)} idle</span>`;
    }

    const timeStr = new Date(tab.lastUpdate).toLocaleTimeString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
    });

    return `
      <div class="tab-card status-${tab.displayStatus}" data-tab-id="${tab.tabId}">
        <div class="tab-row-top">
          <div class="tab-title">${escapeHtml(tab.title)}</div>
          <span class="tab-badge ${cfg.badge}">${cfg.icon} ${cfg.label}</span>
        </div>
        ${tab.preview ? `<div class="tab-preview">${escapeHtml(tab.preview)}</div>` : ""}
        <div class="tab-meta">
          <span>${timeStr}</span>
          ${metaRight}
        </div>
      </div>
    `;
  }).join("");

  // Click to focus
  tabList.querySelectorAll(".tab-card").forEach((card) => {
    card.addEventListener("click", () => {
      const tabId = parseInt(card.dataset.tabId, 10);
      chrome.runtime.sendMessage({ type: "FOCUS_TAB", tabId });
    });
  });

  footerEl.textContent = `${entries.length} タブ監視中 · ${new Date().toLocaleTimeString("ja-JP")}`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function refresh() {
  chrome.runtime.sendMessage({ type: "GET_TAB_STATES" }, (response) => {
    if (chrome.runtime.lastError) {
      // Extension error
      return;
    }
    if (response?.states) {
      renderStates(response.states);
    }
  });
}

// Initial load + auto refresh
refresh();
setInterval(refresh, 2000);
