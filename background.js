// background.js — service worker Stop Doomscrolling

const DEFAULT_RULES = [
  { pattern: 'youtube.com/shorts',  sessionLimit: 10, dailyLimit: null, redirectUrl: 'https://www.youtube.com' },
  { pattern: 'tiktok.com',          sessionLimit: 10, dailyLimit: null, redirectUrl: 'https://www.tiktok.com' },
  { pattern: 'instagram.com/reels', sessionLimit: 10, dailyLimit: null, redirectUrl: 'https://www.instagram.com' },
  { pattern: 'twitter.com',         sessionLimit: 10, dailyLimit: null, redirectUrl: null },
  { pattern: 'x.com',               sessionLimit: 10, dailyLimit: null, redirectUrl: null },
];

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    const { rules } = await chrome.storage.local.get({ rules: [] });
    if (rules.length === 0) {
      await chrome.storage.local.set({ rules: DEFAULT_RULES });
    }
  }
});

function getToday() {
  return new Date().toISOString().split('T')[0];
}

function urlMatchesPattern(url, pattern) {
  if (!url) return false;
  return url.toLowerCase().includes(pattern.toLowerCase());
}

function findMatchingRule(url, rules) {
  return rules.find(r => urlMatchesPattern(url, r.pattern)) || null;
}

async function getRules() {
  const { rules } = await chrome.storage.local.get({ rules: [] });
  return rules;
}

async function isFocusModeOn() {
  const { focusMode } = await chrome.storage.local.get({ focusMode: false });
  return focusMode;
}

async function closeOrRedirect(tabId, rule) {
  if (rule.redirectUrl) {
    try { await chrome.tabs.update(tabId, { url: rule.redirectUrl }); } catch {}
  } else {
    try { chrome.tabs.remove(tabId); } catch {}
  }
}

// In focus mode: immediately close any tab matching a rule (no redirect)
async function checkFocusMode(tabId, url) {
  if (!await isFocusModeOn()) return false;
  const rules = await getRules();
  if (!findMatchingRule(url, rules)) return false;
  try { chrome.tabs.remove(tabId); } catch {}
  return true;
}

async function getDailyUsage() {
  const today = getToday();
  const { daily } = await chrome.storage.local.get({ daily: { date: '', usage: {} } });
  if (daily.date !== today) return { date: today, usage: {} };
  return daily;
}

async function addDailySeconds(pattern, seconds) {
  if (seconds <= 0) return;
  const daily = await getDailyUsage();
  daily.usage[pattern] = (daily.usage[pattern] || 0) + seconds;
  await chrome.storage.local.set({ daily });
}

// State persisted in session storage
// activePattern is stored so stopTracking can attribute time correctly even after
// the URL has already changed (e.g. navigating away from reels).
async function getState() {
  return await chrome.storage.session.get({
    activeTabId:   null,
    activeSince:   null,
    activePattern: null,
  });
}

async function setState(updates) {
  await chrome.storage.session.set(updates);
}

async function clearState() {
  await chrome.storage.session.set({ activeTabId: null, activeSince: null, activePattern: null });
}

// Save elapsed time using the stored pattern (not the current URL, which may have changed)
async function stopTracking() {
  const { activeTabId, activeSince, activePattern } = await getState();
  if (activeTabId === null || activeSince === null) return;

  if (activePattern) {
    const elapsed = Math.floor((Date.now() - activeSince) / 1000);
    await addDailySeconds(activePattern, elapsed);
  }

  await clearState();
}

// url is optional — if provided, avoids an extra chrome.tabs.get call
async function startTracking(tabId, url = null) {
  let pattern = null;
  try {
    const resolvedUrl = url ?? (await chrome.tabs.get(tabId)).url;
    const rules = await getRules();
    const rule = findMatchingRule(resolvedUrl, rules);
    pattern = rule ? rule.pattern : null;
  } catch {}
  await setState({ activeTabId: tabId, activeSince: Date.now(), activePattern: pattern });
}

// Called every 30 seconds by alarm
async function checkCurrentTab() {
  const { activeTabId, activeSince, activePattern } = await getState();
  if (activeTabId === null || activeSince === null || !activePattern) return;

  const rules = await getRules();
  const rule = rules.find(r => r.pattern === activePattern);
  if (!rule) return;

  const sessionElapsedSeconds = Math.floor((Date.now() - activeSince) / 1000);

  if (rule.sessionLimit && sessionElapsedSeconds >= rule.sessionLimit * 60) {
    await clearState();
    await closeOrRedirect(activeTabId, rule);
    return;
  }

  if (rule.dailyLimit) {
    const daily = await getDailyUsage();
    const prevSeconds = daily.usage[rule.pattern] || 0;
    if (prevSeconds + sessionElapsedSeconds >= rule.dailyLimit * 60) {
      await clearState();
      await closeOrRedirect(activeTabId, rule);
      return;
    }
  }
}

// Content script asks for its tab's timer status
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'getTimerStatus') {
    (async () => {
      const { activeTabId, activeSince, activePattern } = await getState();
      const tabId = sender.tab?.id;
      if (tabId === undefined || tabId !== activeTabId || activeSince === null || !activePattern) {
        sendResponse({ tracked: false });
        return;
      }
      const rules = await getRules();
      const rule = rules.find(r => r.pattern === activePattern);
      if (!rule) { sendResponse({ tracked: false }); return; }
      const elapsedSeconds = Math.floor((Date.now() - activeSince) / 1000);
      sendResponse({ tracked: true, elapsedSeconds, rule });
    })();
    return true;
  }
});

// User switches tab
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

// URL changes on the active tab (navigation)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  if (await checkFocusMode(tabId, changeInfo.url)) return;

  const { activeTabId, activePattern } = await getState();
  if (tabId !== activeTabId) return;

  const rules = await getRules();
  const newRule = findMatchingRule(changeInfo.url, rules);

  // Same rule pattern (e.g. scrolling between reels/shorts) → keep timer running
  if (newRule && newRule.pattern === activePattern) return;

  await stopTracking();
  await startTracking(tabId, changeInfo.url);
});

// Browser window focus changes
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

// Tab closed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { activeTabId } = await getState();
  if (tabId === activeTabId) await stopTracking();
});

// Alarm every 30 seconds
chrome.alarms.create('check', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check') checkCurrentTab();
});
