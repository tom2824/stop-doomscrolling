// background.js — Stop Doomscrolling

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const DEFAULT_SITES = [
  { id: 'site-yt-shorts', pattern: 'youtube.com/shorts',  redirectUrl: 'https://www.youtube.com' },
  { id: 'site-tiktok',    pattern: 'tiktok.com',          redirectUrl: 'https://www.tiktok.com' },
  { id: 'site-insta',     pattern: 'instagram.com/reels', redirectUrl: 'https://www.instagram.com' },
  { id: 'site-twitter',   pattern: 'twitter.com',         redirectUrl: null },
  { id: 'site-x',         pattern: 'x.com',               redirectUrl: null },
];

const DEFAULT_TIMERS = [
  {
    id: 'timer-shorts',
    name: 'Short-form video',
    limitMinutes: 15,
    resetIntervalMinutes: 60,
    siteIds: ['site-yt-shorts', 'site-tiktok', 'site-insta'],
  },
  {
    id: 'timer-twitter',
    name: 'Twitter / X',
    limitMinutes: 10,
    resetIntervalMinutes: 60,
    siteIds: ['site-twitter', 'site-x'],
  },
];

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get({ sites: null, timers: null, groups: null, rules: null });

  if (stored.sites !== null && stored.timers !== null) return; // already new format

  if (stored.groups !== null) {
    // Migrate from groups format
    const newSites = [];
    const newTimers = stored.groups.map(g => {
      const siteIds = g.patterns.map(p => {
        const id = generateId();
        newSites.push({ id, pattern: p, redirectUrl: g.redirectUrl || null });
        return id;
      });
      return { id: g.id, name: g.name, limitMinutes: g.limitMinutes, resetIntervalMinutes: g.resetIntervalMinutes, siteIds };
    });
    await chrome.storage.local.set({ sites: newSites, timers: newTimers });

  } else if (stored.rules !== null && stored.rules.length > 0) {
    // Migrate from original rules format
    const newSites = stored.rules.map(r => ({ id: generateId(), pattern: r.pattern, redirectUrl: r.redirectUrl || null }));
    const timer = { id: generateId(), name: 'Doomscrolling', limitMinutes: stored.rules[0].sessionLimit || 10, resetIntervalMinutes: 60, siteIds: newSites.map(s => s.id) };
    await chrome.storage.local.set({ sites: newSites, timers: [timer] });

  } else {
    await chrome.storage.local.set({ sites: DEFAULT_SITES, timers: DEFAULT_TIMERS });
  }
});

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getSites() {
  const { sites } = await chrome.storage.local.get({ sites: [] });
  return sites;
}

async function getTimers() {
  const { timers } = await chrome.storage.local.get({ timers: [] });
  return timers;
}

async function getTimerState(timerId) {
  const { timerStates } = await chrome.storage.local.get({ timerStates: {} });
  return timerStates[timerId] || { windowStart: null, usedSeconds: 0 };
}

async function saveTimerState(timerId, state) {
  const { timerStates } = await chrome.storage.local.get({ timerStates: {} });
  timerStates[timerId] = state;
  await chrome.storage.local.set({ timerStates });
}

function findMatchingSite(url, sites) {
  if (!url) return null;
  const lower = url.toLowerCase();
  return sites.find(s => lower.includes(s.pattern.toLowerCase())) || null;
}

function findMatchingTimer(url, sites, timers) {
  const site = findMatchingSite(url, sites);
  if (!site) return null;
  return timers.find(t => t.siteIds.includes(site.id)) || null;
}

async function isFocusModeOn() {
  const { focusMode } = await chrome.storage.local.get({ focusMode: false });
  return focusMode;
}

// Redirect using the site's individual redirectUrl, or close the tab
async function closeOrRedirect(tabId) {
  try {
    const tab   = await chrome.tabs.get(tabId);
    const sites = await getSites();
    const site  = findMatchingSite(tab.url, sites);
    if (site?.redirectUrl) {
      await chrome.tabs.update(tabId, { url: site.redirectUrl });
      return;
    }
  } catch {}
  try { chrome.tabs.remove(tabId); } catch {}
}

// Focus mode blocks all sites (whether in a timer or not)
async function checkFocusMode(tabId, url) {
  if (!await isFocusModeOn()) return false;
  const sites = await getSites();
  const site = findMatchingSite(url, sites);
  if (!site) return false;
  await closeOrRedirect(tabId);
  return true;
}

// ── Session state ─────────────────────────────────────────────────────────────

async function getState() {
  return await chrome.storage.session.get({ activeTabId: null, activeSince: null, activeTimerId: null });
}

async function clearState() {
  await chrome.storage.session.set({ activeTabId: null, activeSince: null, activeTimerId: null });
}

// ── Tracking ──────────────────────────────────────────────────────────────────

async function stopTracking() {
  const { activeTabId, activeSince, activeTimerId } = await getState();
  if (activeTabId === null || activeSince === null) return;

  if (activeTimerId) {
    const elapsed = Math.floor((Date.now() - activeSince) / 1000);
    if (elapsed > 0) {
      const ts = await getTimerState(activeTimerId);
      await saveTimerState(activeTimerId, { ...ts, usedSeconds: ts.usedSeconds + elapsed });
    }
  }

  await clearState();
}

async function ensureWindowActive(timerId, resetIntervalMinutes) {
  const ts  = await getTimerState(timerId);
  const now = Date.now();
  if (ts.windowStart === null || now >= ts.windowStart + resetIntervalMinutes * 60 * 1000) {
    const fresh = { windowStart: now, usedSeconds: 0 };
    await saveTimerState(timerId, fresh);
    return fresh;
  }
  return ts;
}

async function startTracking(tabId, url = null) {
  let timerId = null;
  try {
    const resolvedUrl = url ?? (await chrome.tabs.get(tabId)).url;
    const [sites, timers] = await Promise.all([getSites(), getTimers()]);
    const timer = findMatchingTimer(resolvedUrl, sites, timers);
    if (timer) {
      await ensureWindowActive(timer.id, timer.resetIntervalMinutes);
      timerId = timer.id;
    }
  } catch {}
  await chrome.storage.session.set({ activeTabId: tabId, activeSince: Date.now(), activeTimerId: timerId });
}

async function checkCurrentTab() {
  const { activeTabId, activeSince, activeTimerId } = await getState();
  if (activeTabId === null || activeSince === null || !activeTimerId) return;

  const timers = await getTimers();
  const timer  = timers.find(t => t.id === activeTimerId);
  if (!timer) return;

  const ts  = await getTimerState(activeTimerId);
  const now = Date.now();

  // Window expired while browsing → fresh window
  if (ts.windowStart !== null && now >= ts.windowStart + timer.resetIntervalMinutes * 60 * 1000) {
    await stopTracking();
    await startTracking(activeTabId);
    return;
  }

  const sessionElapsed = Math.floor((now - activeSince) / 1000);
  const totalUsed      = ts.usedSeconds + sessionElapsed;

  if (totalUsed >= timer.limitMinutes * 60) {
    await saveTimerState(activeTimerId, { ...ts, usedSeconds: totalUsed });
    await clearState();
    await closeOrRedirect(activeTabId);
  }
}

// ── Content script message ────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'timerExpired') {
    (async () => {
      const { activeTabId, activeSince, activeTimerId } = await getState();
      const tabId = sender.tab?.id;
      if (!tabId || tabId !== activeTabId || !activeTimerId || !activeSince) return;
      const timers = await getTimers();
      const timer  = timers.find(t => t.id === activeTimerId);
      if (!timer) return;
      const ts = await getTimerState(activeTimerId);
      const sessionElapsed = Math.floor((Date.now() - activeSince) / 1000);
      await saveTimerState(activeTimerId, { ...ts, usedSeconds: ts.usedSeconds + sessionElapsed });
      await clearState();
      await closeOrRedirect(tabId);
    })();
    return;
  }

  if (msg.type === 'getTimerStatus') {
    (async () => {
      const { activeTabId, activeSince, activeTimerId } = await getState();
      const tabId = sender.tab?.id;
      if (tabId === undefined || tabId !== activeTabId || activeSince === null || !activeTimerId) {
        sendResponse({ tracked: false }); return;
      }
      const timers = await getTimers();
      const timer  = timers.find(t => t.id === activeTimerId);
      if (!timer) { sendResponse({ tracked: false }); return; }

      const ts             = await getTimerState(activeTimerId);
      const sessionElapsed = Math.floor((Date.now() - activeSince) / 1000);
      const totalUsed      = ts.usedSeconds + sessionElapsed;
      const remainingSeconds = Math.max(0, timer.limitMinutes * 60 - totalUsed);

      sendResponse({ tracked: true, remainingSeconds, totalUsedSeconds: totalUsed, limitMinutes: timer.limitMinutes, timerName: timer.name });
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
  } catch { await startTracking(activeInfo.tabId); }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  if (await checkFocusMode(tabId, changeInfo.url)) return;

  const { activeTabId, activeTimerId } = await getState();
  if (tabId !== activeTabId) return;

  const [sites, timers] = await Promise.all([getSites(), getTimers()]);
  const newTimer = findMatchingTimer(changeInfo.url, sites, timers);

  if (newTimer && newTimer.id === activeTimerId) return; // same timer, keep running

  await stopTracking();
  await startTracking(tabId, changeInfo.url);
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await stopTracking();
  } else {
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab) { await stopTracking(); await startTracking(tab.id, tab.url); }
    } catch {}
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { activeTabId } = await getState();
  if (tabId === activeTabId) await stopTracking();
});

chrome.alarms.create('check', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === 'check') checkCurrentTab(); });
