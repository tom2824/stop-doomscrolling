// popup.js — Stop Doomscrolling

// ── Translations ─────────────────────────────────────────────────────────────

const STRINGS = {
  fr: {
    subtitle:         'Ferme ou redirige les onglets après la limite',
    focusSub:         'Bloque immédiatement tous les sites',
    focusSubActive:   'Actif — tous les sites sont bloqués',
    sitesTitle:       'Sites',
    addSite:          '+ Site',
    timersTitle:      'Timers',
    addTimer:         '+ Timer',
    sfTitleAdd:       'Nouveau site',
    sfTitleEdit:      'Modifier le site',
    sfPatternHint:    "Bloqué si l'URL contient ce texte",
    sfRedirectHint:   'Vide = fermer l\'onglet',
    sfPatternPh:      'ex: youtube.com/shorts',
    sfRedirectPh:     'https://... (optionnel)',
    useCurrentTab:    'Onglet actuel',
    tfTitleAdd:       'Nouveau timer',
    tfTitleEdit:      'Modifier le timer',
    tfNamePh:         'ex: Short-form video',
    tfLimitLabel:     'Limite',
    tfResetLabel:     'Fenêtre de reset',
    save:             'Enregistrer',
    cancel:           'Annuler',
    dropHintOuter:    'Glisse des sites ici pour les désassigner',
    dropHintInner:    'Glisse un site ici',
    noSites:          'Aucun site — clique + Site pour en ajouter',
    noTimers:         'Aucun timer configuré',
    resetsIn:         'Réinit. dans',
    reset:            'reset',
    redirectClose:    '✕ ferme',
    darkOn:           '☀',
    darkOff:          '☽',
    alertPattern:     'Entre un pattern de site.',
    alertLimit:       'Entre une limite en minutes.',
    alertReset:       'Entre une fenêtre de reset en minutes.',
    alertName:        'Entre un nom pour le timer.',
  },
  en: {
    subtitle:         'Closes or redirects tabs after the limit',
    focusSub:         'Immediately blocks all sites',
    focusSubActive:   'Active — all sites are blocked',
    sitesTitle:       'Sites',
    addSite:          '+ Site',
    timersTitle:      'Timers',
    addTimer:         '+ Timer',
    sfTitleAdd:       'New site',
    sfTitleEdit:      'Edit site',
    sfPatternHint:    'Blocked if the URL contains this text',
    sfRedirectHint:   'Empty = close the tab',
    sfPatternPh:      'e.g. youtube.com/shorts',
    sfRedirectPh:     'https://... (optional)',
    useCurrentTab:    'Current tab',
    tfTitleAdd:       'New timer',
    tfTitleEdit:      'Edit timer',
    tfNamePh:         'e.g. Short-form video',
    tfLimitLabel:     'Limit',
    tfResetLabel:     'Reset window',
    save:             'Save',
    cancel:           'Cancel',
    dropHintOuter:    'Drop sites here to unassign them',
    dropHintInner:    'Drop a site here',
    noSites:          'No sites — click + Site to add one',
    noTimers:         'No timers configured',
    resetsIn:         'Resets in',
    reset:            'reset',
    redirectClose:    '✕ close',
    darkOn:           '☀',
    darkOff:          '☽',
    alertPattern:     'Enter a site pattern.',
    alertLimit:       'Enter a limit in minutes.',
    alertReset:       'Enter a reset window in minutes.',
    alertName:        'Enter a timer name.',
  },
};

let currentLang   = 'fr';
let isDark        = false;
let editingSiteId = null;   // site ID being edited, or null (add mode)
let editingTimerId = null;  // timer ID being edited, or null (add mode)

function t(key) { return STRINGS[currentLang][key]; }

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getSites()  { const { sites }  = await chrome.storage.local.get({ sites: [] });  return sites; }
async function getTimers() { const { timers } = await chrome.storage.local.get({ timers: [] }); return timers; }
async function getTimerStates() { const { timerStates } = await chrome.storage.local.get({ timerStates: {} }); return timerStates; }
async function saveSites(s)  { await chrome.storage.local.set({ sites: s }); }
async function saveTimers(t) { await chrome.storage.local.set({ timers: t }); }

// ── Utils ─────────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatTime(seconds) {
  if (seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDuration(minutes) {
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ── Theme / Language ──────────────────────────────────────────────────────────

function applyTheme(dark) {
  isDark = dark;
  document.body.classList.toggle('dark', dark);
  document.getElementById('dark-btn').textContent = dark ? t('darkOn') : t('darkOff');
}

function applyLang(lang) {
  currentLang = lang;
  document.getElementById('lang-btn').textContent        = lang === 'fr' ? 'EN' : 'FR';
  document.getElementById('dark-btn').textContent        = isDark ? t('darkOn') : t('darkOff');
  document.getElementById('subtitle').textContent        = t('subtitle');
  document.getElementById('sites-title').textContent     = t('sitesTitle');
  document.getElementById('add-site-btn').textContent    = t('addSite');
  document.getElementById('timers-title').textContent    = t('timersTitle');
  document.getElementById('add-timer-btn').textContent   = t('addTimer');
  document.getElementById('sf-pattern-hint').textContent = t('sfPatternHint');
  document.getElementById('sf-redirect-hint').textContent = t('sfRedirectHint');
  document.getElementById('sf-pattern').placeholder      = t('sfPatternPh');
  document.getElementById('sf-redirect').placeholder     = t('sfRedirectPh');
  document.getElementById('use-current-tab').textContent = t('useCurrentTab');
  document.getElementById('tf-name').placeholder         = t('tfNamePh');
  document.getElementById('tf-limit-label').textContent  = t('tfLimitLabel');
  document.getElementById('tf-reset-label').textContent  = t('tfResetLabel');
  document.getElementById('tf-cancel').textContent       = t('cancel');
  document.getElementById('sf-cancel').textContent       = t('cancel');

  const focusActive = document.getElementById('focus-toggle').checked;
  document.getElementById('focus-sub').textContent = focusActive ? t('focusSubActive') : t('focusSub');

  refreshFormTitles();
  render();
}

function refreshFormTitles() {
  document.getElementById('sf-title').textContent    = editingSiteId  ? t('sfTitleEdit') : t('sfTitleAdd');
  document.getElementById('sf-submit').textContent   = editingSiteId  ? t('save') : t('addSite');
  document.getElementById('tf-title').textContent    = editingTimerId ? t('tfTitleEdit') : t('tfTitleAdd');
  document.getElementById('tf-submit').textContent   = editingTimerId ? t('save') : t('addTimer');
}

// ── Render ────────────────────────────────────────────────────────────────────

async function render() {
  const [sites, timers, timerStates] = await Promise.all([getSites(), getTimers(), getTimerStates()]);
  const assignedIds = new Set(timers.flatMap(timer => timer.siteIds));
  const unassigned  = sites.filter(s => !assignedIds.has(s.id));
  const siteMap     = Object.fromEntries(sites.map(s => [s.id, s]));

  renderUnassignedZone(unassigned);
  renderTimersList(timers, timerStates, siteMap);
}

function renderUnassignedZone(unassigned) {
  const zone = document.getElementById('unassigned-zone');
  zone.innerHTML = '';

  if (unassigned.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'drop-hint-outer';
    hint.textContent = t('dropHintOuter');
    zone.appendChild(hint);
  } else {
    unassigned.forEach(site => zone.appendChild(makeSiteCard(site)));
  }
}

function renderTimersList(timers, timerStates, siteMap) {
  const list = document.getElementById('timers-list');
  list.innerHTML = '';

  if (timers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = t('noTimers');
    list.appendChild(empty);
    return;
  }

  timers.forEach(timer => {
    list.appendChild(makeTimerBox(timer, timerStates[timer.id] || null, siteMap));
  });
}

// ── Site card (draggable) ─────────────────────────────────────────────────────

function makeSiteCard(site) {
  const card = document.createElement('div');
  card.className = 'site-card';
  card.draggable = true;
  card.dataset.siteId = site.id;

  const redirectText = site.redirectUrl
    ? `↪ ${site.redirectUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}`
    : t('redirectClose');

  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.textContent = '⠿';

  const pattern = document.createElement('span');
  pattern.className = 'site-pattern';
  pattern.textContent = site.pattern;
  pattern.title = site.pattern;

  const badge = document.createElement('span');
  badge.className = 'site-redirect-badge';
  badge.textContent = redirectText;
  badge.title = site.redirectUrl || '';

  const editBtn = document.createElement('button');
  editBtn.className = 'icon-btn';
  editBtn.textContent = '✏️';
  editBtn.title = 'Edit';

  const delBtn = document.createElement('button');
  delBtn.className = 'icon-btn delete';
  delBtn.textContent = '×';
  delBtn.title = 'Delete';

  card.append(handle, pattern, badge, editBtn, delBtn);

  // Drag events
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', site.id);
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => card.classList.add('dragging'), 0);
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));

  // Button events
  editBtn.addEventListener('click', (e) => { e.stopPropagation(); showSiteForm('edit', site); });
  delBtn.addEventListener('click',  (e) => { e.stopPropagation(); deleteSite(site.id); });

  return card;
}

// ── Timer box ─────────────────────────────────────────────────────────────────

function makeTimerBox(timer, state, siteMap) {
  const box = document.createElement('div');
  box.className = 'timer-box';

  const now        = Date.now();
  const ts         = state || { windowStart: null, usedSeconds: 0 };
  const limitSecs  = timer.limitMinutes * 60;
  const pct        = limitSecs > 0 ? Math.min(100, Math.round((ts.usedSeconds / limitSecs) * 100)) : 0;
  const barClass   = pct >= 90 ? 'danger' : pct >= 65 ? 'warn' : '';
  const metaText   = `${timer.limitMinutes}min · ${t('reset')} ${formatDuration(timer.resetIntervalMinutes)}`;

  // Progress area (only if window is active and not expired)
  let progressHtml = '';
  if (ts.windowStart !== null) {
    const expiry = ts.windowStart + timer.resetIntervalMinutes * 60 * 1000;
    if (now < expiry) {
      const minsLeft = Math.ceil((expiry - now) / 60000);
      progressHtml = `
        <div class="timer-progress-area">
          <div class="progress-row">
            <div class="progress-wrap"><div class="progress-bar ${barClass}" style="width:${pct}%"></div></div>
            <span>${formatTime(ts.usedSeconds)} / ${timer.limitMinutes}min &nbsp;·&nbsp; ${t('resetsIn')} ${formatDuration(minsLeft)}</span>
          </div>
        </div>`;
    }
  }

  box.innerHTML = `
    <div class="timer-header">
      <div class="timer-name-meta">
        <span class="timer-name" title="${esc(timer.name)}">${esc(timer.name)}</span>
        <span class="timer-meta">${metaText}</span>
      </div>
      <button class="icon-btn edit-timer-btn" title="Edit">✏️</button>
      <button class="icon-btn delete delete-timer-btn" title="Delete">×</button>
    </div>
    ${progressHtml}
    <div class="timer-drop-zone" data-timer-id="${timer.id}"></div>`;

  const dropZone = box.querySelector('.timer-drop-zone');

  // Populate sites
  timer.siteIds.forEach(id => {
    const site = siteMap[id];
    if (site) dropZone.appendChild(makeSiteCard(site));
  });

  // Drop hint (always last in the zone)
  const hint = document.createElement('div');
  hint.className = 'drop-hint-inner';
  hint.textContent = t('dropHintInner');
  dropZone.appendChild(hint);

  setupDropZone(dropZone, timer.id);

  box.querySelector('.edit-timer-btn').addEventListener('click', () => showTimerForm('edit', timer));
  box.querySelector('.delete-timer-btn').addEventListener('click', () => deleteTimer(timer.id));

  return box;
}

// ── Drag & Drop ───────────────────────────────────────────────────────────────

function setupDropZone(zone, timerId) {
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', (e) => {
    if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over');
  });
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const siteId = e.dataTransfer.getData('text/plain');
    if (siteId) await moveSiteToTimer(siteId, timerId);
  });
}

async function moveSiteToTimer(siteId, targetTimerId) {
  const timers = await getTimers();
  // Remove from all timers
  const updated = timers.map(t => ({ ...t, siteIds: t.siteIds.filter(id => id !== siteId) }));
  // Add to target (if not unassigning)
  if (targetTimerId) {
    const idx = updated.findIndex(t => t.id === targetTimerId);
    if (idx !== -1 && !updated[idx].siteIds.includes(siteId)) updated[idx].siteIds.push(siteId);
  }
  await saveTimers(updated);
  await render();
}

// ── Delete helpers ────────────────────────────────────────────────────────────

async function deleteSite(siteId) {
  const [sites, timers] = await Promise.all([getSites(), getTimers()]);
  await saveSites(sites.filter(s => s.id !== siteId));
  await saveTimers(timers.map(t => ({ ...t, siteIds: t.siteIds.filter(id => id !== siteId) })));
  if (editingSiteId === siteId) hideSiteForm();
  await render();
}

async function deleteTimer(timerId) {
  const timers = await getTimers();
  await saveTimers(timers.filter(t => t.id !== timerId));
  // Also remove timer state
  const { timerStates } = await chrome.storage.local.get({ timerStates: {} });
  delete timerStates[timerId];
  await chrome.storage.local.set({ timerStates });
  if (editingTimerId === timerId) hideTimerForm();
  await render();
}

// ── Site form ─────────────────────────────────────────────────────────────────

function showSiteForm(mode, site = null) {
  editingSiteId = mode === 'edit' ? site.id : null;
  document.getElementById('sf-pattern').value = site?.pattern ?? '';
  document.getElementById('sf-redirect').value = site?.redirectUrl ?? '';
  document.getElementById('sf-pattern').readOnly = mode === 'edit';
  refreshFormTitles();
  document.getElementById('site-form').hidden = false;
  document.getElementById('sf-pattern').focus();
}

function hideSiteForm() {
  editingSiteId = null;
  document.getElementById('site-form').hidden = true;
  document.getElementById('sf-pattern').readOnly = false;
  refreshFormTitles();
}

document.getElementById('add-site-btn').addEventListener('click', () => {
  if (!document.getElementById('site-form').hidden && editingSiteId === null) { hideSiteForm(); return; }
  showSiteForm('add');
});

document.getElementById('sf-cancel').addEventListener('click', hideSiteForm);

document.getElementById('use-current-tab').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  try {
    const url      = new URL(tab.url);
    const host     = url.hostname.replace(/^www\./, '');
    const segments = url.pathname.split('/').filter(Boolean);
    document.getElementById('sf-pattern').value = segments.length > 0 ? `${host}/${segments[0]}` : host;
  } catch {}
});

document.getElementById('site-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pattern    = document.getElementById('sf-pattern').value.trim();
  const redirectUrl = document.getElementById('sf-redirect').value.trim() || null;
  if (!pattern) { alert(t('alertPattern')); return; }

  const sites = await getSites();

  if (editingSiteId !== null) {
    const idx = sites.findIndex(s => s.id === editingSiteId);
    if (idx !== -1) sites[idx] = { ...sites[idx], redirectUrl };
    await saveSites(sites);
  } else {
    sites.push({ id: generateId(), pattern, redirectUrl });
    await saveSites(sites);
  }

  hideSiteForm();
  await render();
});

// ── Timer form ────────────────────────────────────────────────────────────────

function showTimerForm(mode, timer = null) {
  editingTimerId = mode === 'edit' ? timer.id : null;
  document.getElementById('tf-name').value  = timer?.name ?? '';
  document.getElementById('tf-limit').value = timer?.limitMinutes ?? '';
  document.getElementById('tf-reset').value = timer?.resetIntervalMinutes ?? '';
  refreshFormTitles();
  document.getElementById('timer-form').hidden = false;
  document.getElementById('tf-name').focus();
}

function hideTimerForm() {
  editingTimerId = null;
  document.getElementById('timer-form').hidden = true;
  refreshFormTitles();
}

document.getElementById('add-timer-btn').addEventListener('click', () => {
  if (!document.getElementById('timer-form').hidden && editingTimerId === null) { hideTimerForm(); return; }
  showTimerForm('add');
});

document.getElementById('tf-cancel').addEventListener('click', hideTimerForm);

document.getElementById('timer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name                 = document.getElementById('tf-name').value.trim();
  const limitMinutes         = parseInt(document.getElementById('tf-limit').value) || null;
  const resetIntervalMinutes = parseInt(document.getElementById('tf-reset').value) || null;
  if (!name)                 { alert(t('alertName'));  return; }
  if (!limitMinutes)         { alert(t('alertLimit')); return; }
  if (!resetIntervalMinutes) { alert(t('alertReset')); return; }

  const timers = await getTimers();

  if (editingTimerId !== null) {
    const idx = timers.findIndex(t => t.id === editingTimerId);
    if (idx !== -1) timers[idx] = { ...timers[idx], name, limitMinutes, resetIntervalMinutes };
    await saveTimers(timers);
  } else {
    timers.push({ id: generateId(), name, limitMinutes, resetIntervalMinutes, siteIds: [] });
    await saveTimers(timers);
  }

  hideTimerForm();
  await render();
});

// ── Focus mode ────────────────────────────────────────────────────────────────

function applyFocusUI(active) {
  document.getElementById('focus-toggle').checked = active;
  document.getElementById('focus-banner').classList.toggle('active', active);
  document.getElementById('focus-sub').textContent = active ? t('focusSubActive') : t('focusSub');
}

document.getElementById('focus-toggle').addEventListener('change', async (e) => {
  const active = e.target.checked;
  await chrome.storage.local.set({ focusMode: active });
  applyFocusUI(active);
  if (active) {
    const sites   = await getSites();
    const allTabs = await chrome.tabs.query({});
    for (const tab of allTabs) {
      if (!tab.url) continue;
      const lower = tab.url.toLowerCase();
      if (sites.some(s => lower.includes(s.pattern.toLowerCase()))) chrome.tabs.remove(tab.id);
    }
  }
});

// ── Dark mode / Language ──────────────────────────────────────────────────────

document.getElementById('dark-btn').addEventListener('click', async () => {
  await chrome.storage.local.set({ darkMode: !isDark });
  applyTheme(!isDark);
});

document.getElementById('lang-btn').addEventListener('click', async () => {
  const next = currentLang === 'fr' ? 'en' : 'fr';
  await chrome.storage.local.set({ lang: next });
  applyLang(next);
});

// ── Unassigned drop zone (set up once) ───────────────────────────────────────

const unassignedZone = document.getElementById('unassigned-zone');

unassignedZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  unassignedZone.classList.add('drag-over');
});
unassignedZone.addEventListener('dragleave', (e) => {
  if (!unassignedZone.contains(e.relatedTarget)) unassignedZone.classList.remove('drag-over');
});
unassignedZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  unassignedZone.classList.remove('drag-over');
  const siteId = e.dataTransfer.getData('text/plain');
  if (siteId) await moveSiteToTimer(siteId, null); // null = unassign
});

// ── Init ─────────────────────────────────────────────────────────────────────

(async () => {
  const { lang, darkMode, focusMode } = await chrome.storage.local.get({
    lang: 'fr', darkMode: false, focusMode: false,
  });
  applyTheme(darkMode);
  applyLang(lang);       // calls render()
  applyFocusUI(focusMode);
})();
