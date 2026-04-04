// background.js — Stop Doomscrolling

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const DEFAULT_GROUPS = [
  {
    id: 'default-shorts',
    name: 'Short-form video',
    patterns: ['youtube.com/shorts', 'tiktok.com', 'instagram.com/reels'],
    limitMinutes: 15,
    resetIntervalMinutes: 60,
    redirectUrl: null,
  },
  {
    id: 'default-twitter',
    name: 'Twitter / X',
    patterns: ['twitter.com', 'x.com'],
    limitMinutes: 10,
    resetIntervalMinutes: 60,
    redirectUrl: null,
  },
];

chrome.runtime.onInstalled.addListener(async () => {
  const { groups, rules } = await chrome.storage.local.get({ groups: null, rules: null });
  if (groups !== null) return; // already on new format

  if (rules && rules.length > 0) {
    // Migrate old single-rule format to groups
    const migrated = rules.map(r => ({
      id: generateId(),
      name: r.pattern,
      patterns: [r.pattern],
      limitMinutes: r.sessionLimit || 10,
      resetIntervalMinutes: 60,
      redirectUrl: r.redirectUrl || null,
    }));
    await chrome.storage.local.set({ groups: migrated });
  } else {
    await chrome.storage.local.set({ groups: DEFAULT_GROUPS });
  }
});

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getGroups() {
  const { groups } = await chrome.storage.local.get({ groups: [] });
  return groups;
}

async function getGroupState(groupId) {
  const { groupStates } = await chrome.storage.local.get({ groupStates: {} });
  return groupStates[groupId] || { windowStart: null, usedSeconds: 0 };
}

async function saveGroupState(groupId, state) {
  const { groupStates } = await chrome.storage.local.get({ groupStates: {} });
  groupStates[groupId] = state;
  await chrome.storage.local.set({ groupStates });
}

function findMatchingGroup(url, groups) {
  if (!url) return null;
  const lower = url.toLowerCase();
  return groups.find(g => g.patterns.some(p => lower.includes(p.toLowerCase()))) || null;
}

async function isFocusModeOn() {
  const { focusMode } = await chrome.storage.local.get({ focusMode: false });
  return focusMode;
}

async function closeOrRedirect(tabId, group) {
  if (group.redirectUrl) {
    try { await chrome.tabs.update(tabId, { url: group.redirectUrl }); } catch {}
  } else {
    try { chrome.tabs.remove(tabId); } catch {}
  }
}

// In focus mode: immediately close (no redirect)
async function checkFocusMode(tabId, url) {
  if (!await isFocusModeOn()) return false;
  const groups = await getGroups();
  if (!findMatchingGroup(url, groups)) return false;
  try { chrome.tabs.remove(tabId); } catch {}
  return true;
}

// ── Session state ─────────────────────────────────────────────────────────────

async function getState() {
  return await chrome.storage.session.get({
    activeTabId:   null,
    activeSince:   null,
    activeGroupId: null,
  });
}

async function setState(updates) {
  await chrome.storage.session.set(updates);
}

async function clearState() {
  await chrome.storage.session.set({ activeTabId: null, activeSince: null, activeGroupId: null });
}

// ── Tracking ──────────────────────────────────────────────────────────────────

async function stopTracking() {
  const { activeTabId, activeSince, activeGroupId } = await getState();
  if (activeTabId === null || activeSince === null) return;

  if (activeGroupId) {
    const elapsed = Math.floor((Date.now() - activeSince) / 1000);
    if (elapsed > 0) {
      const gs = await getGroupState(activeGroupId);
      await saveGroupState(activeGroupId, { ...gs, usedSeconds: gs.usedSeconds + elapsed });
    }
  }

  await clearState();
}

// Check if the group's time window is still valid; reset if expired.
// Returns the current (possibly fresh) group state.
async function ensureWindowActive(groupId, resetIntervalMinutes) {
  const gs = await getGroupState(groupId);
  const now = Date.now();

  if (gs.windowStart === null || now >= gs.windowStart + resetIntervalMinutes * 60 * 1000) {
    const fresh = { windowStart: now, usedSeconds: 0 };
    await saveGroupState(groupId, fresh);
    return fresh;
  }

  return gs;
}

async function startTracking(tabId, url = null) {
  let groupId = null;
  try {
    const resolvedUrl = url ?? (await chrome.tabs.get(tabId)).url;
    const groups = await getGroups();
    const group = findMatchingGroup(resolvedUrl, groups);
    if (group) {
      await ensureWindowActive(group.id, group.resetIntervalMinutes);
      groupId = group.id;
    }
  } catch {}

  await setState({ activeTabId: tabId, activeSince: Date.now(), activeGroupId: groupId });
}

async function checkCurrentTab() {
  const { activeTabId, activeSince, activeGroupId } = await getState();
  if (activeTabId === null || activeSince === null || !activeGroupId) return;

  const groups = await getGroups();
  const group = groups.find(g => g.id === activeGroupId);
  if (!group) return;

  const gs = await getGroupState(activeGroupId);
  const now = Date.now();

  // Window expired while the user was actively browsing → give a fresh window
  if (gs.windowStart !== null && now >= gs.windowStart + group.resetIntervalMinutes * 60 * 1000) {
    await stopTracking();
    await startTracking(activeTabId);
    return;
  }

  const sessionElapsed = Math.floor((now - activeSince) / 1000);
  const totalUsed = gs.usedSeconds + sessionElapsed;

  if (totalUsed >= group.limitMinutes * 60) {
    await saveGroupState(activeGroupId, { ...gs, usedSeconds: totalUsed });
    await clearState();
    await closeOrRedirect(activeTabId, group);
  }
}

// ── Content script message ────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'getTimerStatus') {
    (async () => {
      const { activeTabId, activeSince, activeGroupId } = await getState();
      const tabId = sender.tab?.id;
      if (tabId === undefined || tabId !== activeTabId || activeSince === null || !activeGroupId) {
        sendResponse({ tracked: false });
        return;
      }
      const groups = await getGroups();
      const group = groups.find(g => g.id === activeGroupId);
      if (!group) { sendResponse({ tracked: false }); return; }

      const gs = await getGroupState(activeGroupId);
      const sessionElapsed = Math.floor((Date.now() - activeSince) / 1000);
      const totalUsed = gs.usedSeconds + sessionElapsed;
      const remainingSeconds = Math.max(0, group.limitMinutes * 60 - totalUsed);

      sendResponse({
        tracked: true,
        remainingSeconds,
        totalUsedSeconds: totalUsed,
        limitMinutes: group.limitMinutes,
        groupName: group.name,
      });
    })();
    return true;
  }
});

// ── Tab events ────────────────────────────────────────────────────────────────

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await stopTracking();
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (await checkFocusMode(activeInfo.tabId, tab.url)) return;
    await startTracking(activeInfo.tabId, tab.url);
  } catch {
    await startTracking(activeInfo.tabId);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  if (await checkFocusMode(tabId, changeInfo.url)) return;

  const { activeTabId, activeGroupId } = await getState();
  if (tabId !== activeTabId) return;

  const groups = await getGroups();
  const newGroup = findMatchingGroup(changeInfo.url, groups);

  // Same group (e.g. scrolling between reels) → keep timer running
  if (newGroup && newGroup.id === activeGroupId) return;

  await stopTracking();
  await startTracking(tabId, changeInfo.url);
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await stopTracking();
  } else {
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab) {
        await stopTracking();
        await startTracking(tab.id, tab.url);
      }
    } catch {}
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { activeTabId } = await getState();
  if (tabId === activeTabId) await stopTracking();
});

chrome.alarms.create('check', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check') checkCurrentTab();
});
