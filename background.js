const STORAGE_KEY = "enabled";
let enabled = true;

// Tabs we muted ourselves this session.
let mutedByUs = new Set();
// Tabs the user manually unmuted: tabId -> url. Never muted again while open.
let exemptTabs = new Map();
// Restored exemptions from a previous browser session, url -> count, waiting
// to be claimed by the matching restored tab.
let pendingCounts = new Map();
let sessionStore = null;

function countUrls(urls) {
  const counts = new Map();
  for (const url of urls) {
    if (url) {
      counts.set(url, (counts.get(url) || 0) + 1);
    }
  }
  return counts;
}

function saveSession() {
  if (!sessionStore) {
    return;
  }
  sessionStore
    .set({
      mutedByUs: [...mutedByUs],
      exemptTabs: Object.fromEntries(exemptTabs),
    })
    .catch(() => {});
}

function persistExemptUrls() {
  const urls = [...exemptTabs.values()].filter(Boolean);
  for (const [url, count] of pendingCounts) {
    for (let i = 0; i < count; i++) {
      urls.push(url);
    }
  }
  browser.storage.local.set({ exemptUrls: urls }).catch(() => {});
}

function claimPending(tabId, url) {
  if (!url || !pendingCounts.get(url)) {
    return false;
  }
  const left = pendingCounts.get(url) - 1;
  if (left > 0) {
    pendingCounts.set(url, left);
  } else {
    pendingCounts.delete(url);
  }
  exemptTabs.set(tabId, url);
  saveSession();
  persistExemptUrls();
  return true;
}

const ready = (async () => {
  const local = await browser.storage.local.get({
    enabled: true,
    exemptUrls: [],
  });
  enabled = local.enabled;
  await browser.storage.local.set({ [STORAGE_KEY]: enabled });
  await refreshAction();

  if (browser.storage.session) {
    sessionStore = browser.storage.session;
    try {
      const saved = await sessionStore.get({ mutedByUs: [], exemptTabs: {} });
      mutedByUs = new Set(saved.mutedByUs);
      exemptTabs = new Map(
        Object.entries(saved.exemptTabs || {}).map(([id, url]) => [
          Number(id),
          url,
        ])
      );
      // Carry over exemptions from the older session-only format on reload.
      const legacy = await sessionStore.get({ userUnmuted: [] });
      for (const id of legacy.userUnmuted || []) {
        if (exemptTabs.has(id)) {
          continue;
        }
        try {
          const tab = await browser.tabs.get(id);
          if (tab && tab.url) {
            exemptTabs.set(id, tab.url);
          }
        } catch {}
      }
    } catch (e) {
      console.warn("Zen Tab Mute: could not load session state", e);
    }
  }

  // Restored exemptions belong to the tabs that were open at shutdown.
  pendingCounts = countUrls(local.exemptUrls);
  for (const url of exemptTabs.values()) {
    if (!url) {
      continue;
    }
    const left = (pendingCounts.get(url) || 0) - 1;
    if (left > 0) {
      pendingCounts.set(url, left);
    } else {
      pendingCounts.delete(url);
    }
  }

  let tabs = [];
  try {
    tabs = await browser.tabs.query({});
  } catch {}
  for (const tab of tabs) {
    if (tab && tab.id != null && tab.url && !exemptTabs.has(tab.id)) {
      claimPending(tab.id, tab.url);
    }
  }

  saveSession();
  persistExemptUrls();
})();

async function refreshAction() {
  if (enabled) {
    await browser.action.setBadgeText({ text: "" });
    return;
  }
  await browser.action.setBadgeBackgroundColor({ color: "#c0392b" });
  await browser.action.setBadgeText({ text: "OFF" });
}

async function muteTab(tabId) {
  if (!enabled || tabId == null || tabId < 0 || exemptTabs.has(tabId)) {
    return;
  }
  if (pendingCounts.size > 0) {
    try {
      const tab = await browser.tabs.get(tabId);
      if (tab && claimPending(tabId, tab.url)) {
        return;
      }
    } catch {}
  }
  try {
    await browser.tabs.update(tabId, { muted: true });
    mutedByUs.add(tabId);
    saveSession();
  } catch (e) {
    console.warn("Zen Tab Mute: could not mute tab", tabId, e);
  }
}

// New tabs start muted.
browser.tabs.onCreated.addListener(async tab => {
  await ready;
  await muteTab(tab.id);
});

browser.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  await ready;
  if (changeInfo.discarded === true) {
    if (mutedByUs.delete(tabId)) {
      saveSession();
    }
    return;
  }
  if (changeInfo.url && exemptTabs.has(tabId)) {
    exemptTabs.set(tabId, changeInfo.url);
    saveSession();
    persistExemptUrls();
  }
  if (
    changeInfo.mutedInfo &&
    changeInfo.mutedInfo.muted === false &&
    changeInfo.discarded !== false
  ) {
    mutedByUs.delete(tabId);
    if (!exemptTabs.has(tabId)) {
      let url = changeInfo.url || "";
      if (!url) {
        try {
          url = (await browser.tabs.get(tabId)).url || "";
        } catch {}
      }
      exemptTabs.set(tabId, url);
      saveSession();
      persistExemptUrls();
    }
  }
  // A suspended tab just came back on: mute it (unless the user unmuted it).
  if (changeInfo.discarded === false) {
    await muteTab(tabId);
  }
});

browser.tabs.onRemoved.addListener(async tabId => {
  await ready;
  const changedMute = mutedByUs.delete(tabId);
  const changedExempt = exemptTabs.delete(tabId);
  if (changedMute || changedExempt) {
    saveSession();
    persistExemptUrls();
  }
});

browser.action.onClicked.addListener(async () => {
  await ready;
  enabled = !enabled;
  await browser.storage.local.set({ [STORAGE_KEY]: enabled });
  await refreshAction();
});
