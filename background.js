// background.js — service worker Stop Doomscrolling

const DEFAULT_RULES = [
  { pattern: 'youtube.com/shorts', sessionLimit: 10, dailyLimit: null },
  { pattern: 'tiktok.com',         sessionLimit: 10, dailyLimit: null },
  { pattern: 'instagram.com/reels', sessionLimit: 10, dailyLimit: null },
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

// In focus mode: immediately close any tab matching a rule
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
  if (daily.date !== today) {
    return { date: today, usage: {} };
  }
  return daily;
}

async function addDailySeconds(pattern, seconds) {
  if (seconds <= 0) return;
  const daily = await getDailyUsage();
  daily.usage[pattern] = (daily.usage[pattern] || 0) + seconds;
  await chrome.storage.local.set({ daily });
}

// State persisted in session storage (survives service worker restarts within browser session)
async function getState() {
  return await chrome.storage.session.get({
    activeTabId: null,
    activeSince: null
  });
}

async function setState(updates) {
  await chrome.storage.session.set(updates);
}

async function clearState() {
  await chrome.storage.session.set({ activeTabId: null, activeSince: null });
}

// Save elapsed time to daily usage and clear active state
async function stopTracking() {
  const { activeTabId, activeSince } = await getState();
  if (activeTabId === null || activeSince === null) return;

  try {
    const tab = await chrome.tabs.get(activeTabId);
    const rules = await getRules();
    const rule = findMatchingRule(tab.url, rules);
    if (rule) {
      const elapsed = Math.floor((Date.now() - activeSince) / 1000);
      await addDailySeconds(rule.pattern, elapsed);
    }
  } catch {}

  await clearState();
}

async function startTracking(tabId) {
  await setState({ activeTabId: tabId, activeSince: Date.now() });
}

// Called every 30 seconds by alarm — checks if current tab has exceeded limits
async function checkCurrentTab() {
  const { activeTabId, activeSince } = await getState();
  if (activeTabId === null || activeSince === null) return;

  let tab;
  try {
    tab = await chrome.tabs.get(activeTabId);
  } catch {
    await clearState();
    return;
  }

  const rules = await getRules();
  const rule = findMatchingRule(tab.url, rules);
  if (!rule) return;

  const sessionElapsedSeconds = Math.floor((Date.now() - activeSince) / 1000);

  // Check session limit
  if (rule.sessionLimit) {
    if (sessionElapsedSeconds >= rule.sessionLimit * 60) {
      await clearState();
      chrome.tabs.remove(activeTabId);
      return;
    }
  }

  // Check daily limit
  if (rule.dailyLimit) {
    const daily = await getDailyUsage();
    const prevSeconds = daily.usage[rule.pattern] || 0;
    const totalSeconds = prevSeconds + sessionElapsedSeconds;
    if (totalSeconds >= rule.dailyLimit * 60) {
      await clearState();
      chrome.tabs.remove(activeTabId);
      return;
    }
  }
}

// User switches tab
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await stopTracking();
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (await checkFocusMode(activeInfo.tabId, tab.url)) return;
  } catch {}
  await startTracking(activeInfo.tabId);
});

// URL changes on the active tab (navigation)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  if (await checkFocusMode(tabId, changeInfo.url)) return;
  const { activeTabId } = await getState();
  if (tabId !== activeTabId) return;
  await stopTracking();
  await startTracking(tabId);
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
        await startTracking(tab.id);
      }
    } catch {}
  }
});

// Tab closed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { activeTabId } = await getState();
  if (tabId === activeTabId) await clearState();
});

// Alarm every 30 seconds (works for unpacked/personal extensions)
chrome.alarms.create('check', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check') checkCurrentTab();
});
