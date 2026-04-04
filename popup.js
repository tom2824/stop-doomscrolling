// popup.js — Stop Doomscrolling

// ── Translations ─────────────────────────────────────────────────────────────

const STRINGS = {
  fr: {
    subtitle:        'Ferme ou redirige les onglets après la limite',
    focusSub:        'Bloque immédiatement tous les sites',
    focusSubActive:  'Actif — tous les sites sont bloqués',
    timersTitle:     'Timers',
    addTimer:        '+ Timer',
    tfTitleAdd:      'Nouveau timer',
    tfTitleEdit:     'Modifier le timer',
    tfNamePh:        'ex: Short-form video',
    tfLimitLabel:    'Limite',
    tfResetLabel:    'Fenêtre de reset',
    sfTitleAdd:      'Nouveau site',
    sfTitleEdit:     'Modifier le site',
    sfPatternPh:     'ex: youtube.com/shorts',
    sfRedirectPh:    'https://... (vide = fermer l\'onglet)',
    sfRedirectHint:  'Vide = fermer l\'onglet',
    useCurrentTab:   'Onglet actuel',
    addSiteToTimer:  '+ Site',
    dropHint:        'Glisse un site ici',
    noTimers:        'Aucun timer — clique + Timer pour commencer',
    resetsIn:        'Réinit. dans',
    reset:           'reset',
    redirectClose:   '✕ ferme',
    save:            'Enregistrer',
    cancel:          'Annuler',
    darkOn:          '☀',
    darkOff:         '☽',
    alertPattern:    'Entre un pattern de site.',
    alertLimit:      'Entre une limite en minutes.',
    alertReset:      'Entre une fenêtre de reset en minutes.',
    alertName:       'Entre un nom pour le timer.',
  },
  en: {
    subtitle:        'Closes or redirects tabs after the limit',
    focusSub:        'Immediately blocks all sites',
    focusSubActive:  'Active — all sites are blocked',
    timersTitle:     'Timers',
    addTimer:        '+ Timer',
    tfTitleAdd:      'New timer',
    tfTitleEdit:     'Edit timer',
    tfNamePh:        'e.g. Short-form video',
    tfLimitLabel:    'Limit',
    tfResetLabel:    'Reset window',
    sfTitleAdd:      'New site',
    sfTitleEdit:     'Edit site',
    sfPatternPh:     'e.g. youtube.com/shorts',
    sfRedirectPh:    'https://... (empty = close tab)',
    sfRedirectHint:  'Empty = close the tab',
    useCurrentTab:   'Current tab',
    addSiteToTimer:  '+ Site',
    dropHint:        'Drop a site here',
    noTimers:        'No timers — click + Timer to get started',
    resetsIn:        'Resets in',
    reset:           'reset',
    redirectClose:   '✕ close',
    save:            'Save',
    cancel:          'Cancel',
    darkOn:          '☀',
    darkOff:         '☽',
    alertPattern:    'Enter a site pattern.',
    alertLimit:      'Enter a limit in minutes.',
    alertReset:      'Enter a reset window in minutes.',
    alertName:       'Enter a timer name.',
  },
};

let currentLang = 'fr';
let isDark      = false;
let editingTimerId    = null;  // timer being edited (null = add mode)
let activeSiteFormTimerId = null; // which timer's site form is open
let editingSiteId     = null;  // site being edited (null = add mode)

function t(key) { return STRINGS[currentLang][key]; }

// ── Storage ──────────────────────────────────────────────────────────────────

async function getSites()      { const { sites }  = await chrome.storage.local.get({ sites: [] });  return sites; }
async function getTimers()     { const { timers } = await chrome.storage.local.get({ timers: [] }); return timers; }
async function saveSites(s)    { await chrome.storage.local.set({ sites: s }); }
async function saveTimers(t)   { await chrome.storage.local.set({ timers: t }); }

// Returns timerStates with the active session's live elapsed time added in
async function getLiveTimerStates() {
  const [{ timerStates }, session] = await Promise.all([
    chrome.storage.local.get({ timerStates: {} }),
    chrome.storage.session.get({ activeTimerId: null, activeSince: null }),
  ]);
  if (session.activeTimerId && session.activeSince) {
    const elapsed  = Math.floor((Date.now() - session.activeSince) / 1000);
    const current  = timerStates[session.activeTimerId] || { windowStart: null, usedSeconds: 0 };
    timerStates[session.activeTimerId] = { ...current, usedSeconds: current.usedSeconds + elapsed };
  }
  return timerStates;
}

// ── Utils ─────────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function formatTime(s) {
  if (s <= 0) return '0:00';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function formatDuration(min) {
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60), m = min % 60;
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
  document.getElementById('lang-btn').textContent       = lang === 'fr' ? 'EN' : 'FR';
  document.getElementById('dark-btn').textContent       = isDark ? t('darkOn') : t('darkOff');
  document.getElementById('subtitle').textContent       = t('subtitle');
  document.getElementById('timers-title').textContent   = t('timersTitle');
  document.getElementById('add-timer-btn').textContent  = t('addTimer');
  document.getElementById('tf-limit-label').textContent = t('tfLimitLabel');
  document.getElementById('tf-reset-label').textContent = t('tfResetLabel');
  document.getElementById('tf-name').placeholder        = t('tfNamePh');
  document.getElementById('tf-cancel').textContent      = t('cancel');

  const focusActive = document.getElementById('focus-toggle').checked;
  document.getElementById('focus-sub').textContent = focusActive ? t('focusSubActive') : t('focusSub');

  refreshTimerFormTitle();
  render();
}

function refreshTimerFormTitle() {
  document.getElementById('tf-title').textContent  = editingTimerId ? t('tfTitleEdit') : t('tfTitleAdd');
  document.getElementById('tf-submit').textContent = editingTimerId ? t('save') : t('addTimer');
}

// ── Render ────────────────────────────────────────────────────────────────────

async function render() {
  // Preserve site form values only if the form was already open AND for the same site
  const prevForm      = document.querySelector('.site-form-inline');
  const formWasOpen   = prevForm !== null;
  const prevSiteId    = prevForm?.dataset.siteId ?? null;
  const savedPattern  = formWasOpen ? (document.querySelector('.site-form-inline #sf-pattern')?.value  ?? '') : null;
  const savedRedirect = formWasOpen ? (document.querySelector('.site-form-inline #sf-redirect')?.value ?? '') : null;

  const [sites, timers, timerStates] = await Promise.all([getSites(), getTimers(), getLiveTimerStates()]);
  const siteMap = Object.fromEntries(sites.map(s => [s.id, s]));
  const list    = document.getElementById('timers-list');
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

  // Restore values only when the form was already open for the same site (e.g. DnD while typing)
  if (activeSiteFormTimerId && formWasOpen && prevSiteId === (editingSiteId ?? '')) {
    const patternEl  = document.querySelector('.site-form-inline #sf-pattern');
    const redirectEl = document.querySelector('.site-form-inline #sf-redirect');
    if (patternEl)  patternEl.value  = savedPattern;
    if (redirectEl) redirectEl.value = savedRedirect;
  }
}

// ── Timer box ─────────────────────────────────────────────────────────────────

function makeTimerBox(timer, state, siteMap) {
  const box = document.createElement('div');
  box.className = 'timer-box';

  const now       = Date.now();
  const ts        = state || { windowStart: null, usedSeconds: 0 };
  const limitSecs = timer.limitMinutes * 60;
  const pct       = limitSecs > 0 ? Math.min(100, Math.round((ts.usedSeconds / limitSecs) * 100)) : 0;
  const barClass  = pct >= 90 ? 'danger' : pct >= 65 ? 'warn' : '';
  const meta      = `${timer.limitMinutes}min · ${t('reset')} ${formatDuration(timer.resetIntervalMinutes)}`;

  // Header
  const header = document.createElement('div');
  header.className = 'timer-header';
  header.innerHTML = `
    <div class="timer-name-meta">
      <span class="timer-name" title="${esc(timer.name)}">${esc(timer.name)}</span>
      <span class="timer-meta">${meta}</span>
    </div>`;

  const editBtn = document.createElement('button');
  editBtn.className = 'icon-btn';
  editBtn.title = 'Edit';
  editBtn.textContent = '✏️';
  editBtn.addEventListener('click', () => showTimerForm('edit', timer));

  const delBtn = document.createElement('button');
  delBtn.className = 'icon-btn delete';
  delBtn.title = 'Delete';
  delBtn.textContent = '×';
  delBtn.addEventListener('click', () => deleteTimer(timer.id));

  header.append(editBtn, delBtn);
  box.appendChild(header);

  // Progress (if window is active)
  if (ts.windowStart !== null) {
    const expiry = ts.windowStart + timer.resetIntervalMinutes * 60 * 1000;
    if (now < expiry) {
      const minsLeft = Math.ceil((expiry - now) / 60000);
      const progressArea = document.createElement('div');
      progressArea.className = 'timer-progress-area';
      progressArea.innerHTML = `
        <div class="progress-row">
          <div class="progress-wrap"><div class="progress-bar ${barClass}" style="width:${pct}%"></div></div>
          <span>${formatTime(ts.usedSeconds)} / ${timer.limitMinutes}min &nbsp;·&nbsp; ${t('resetsIn')} ${formatDuration(minsLeft)}</span>
        </div>`;
      box.appendChild(progressArea);
    }
  }

  // Sites drop zone
  const sitesZone = document.createElement('div');
  sitesZone.className = 'timer-sites';
  sitesZone.dataset.timerId = timer.id;

  timer.siteIds.forEach(id => {
    const site = siteMap[id];
    if (site) sitesZone.appendChild(makeSiteCard(site, timer.id, siteMap));
  });


  setupDropZone(sitesZone, timer.id);
  box.appendChild(sitesZone);

  // Add-site button row
  const addRow = document.createElement('div');
  addRow.className = 'add-site-row';
  const addSiteBtn = document.createElement('button');
  addSiteBtn.type = 'button';
  addSiteBtn.className = 'add-site-inner';
  addSiteBtn.textContent = t('addSiteToTimer');
  addSiteBtn.addEventListener('click', () => {
    if (activeSiteFormTimerId === timer.id && editingSiteId === null) {
      // Toggle off
      activeSiteFormTimerId = null;
      render();
      return;
    }
    activeSiteFormTimerId = timer.id;
    editingSiteId = null;
    render();
  });
  addRow.appendChild(addSiteBtn);
  box.appendChild(addRow);

  // Inline site form (when active for this timer)
  if (activeSiteFormTimerId === timer.id) {
    const editSite = editingSiteId ? siteMap[editingSiteId] ?? null : null;
    box.appendChild(makeSiteForm(timer.id, editSite));
  }

  return box;
}

// ── Site card ─────────────────────────────────────────────────────────────────

function makeSiteCard(site, timerId, siteMap) {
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

  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', site.id);
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => card.classList.add('dragging'), 0);
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));

  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    activeSiteFormTimerId = timerId;
    editingSiteId = site.id;
    render();
  });

  delBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteSite(site.id);
  });

  return card;
}

// ── Inline site form ──────────────────────────────────────────────────────────

function makeSiteForm(timerId, site = null) {
  const isEdit = site !== null;
  const formEl = document.createElement('form');
  formEl.className = 'site-form-inline';
  formEl.dataset.siteId = site?.id ?? '';

  // Pattern row
  const patternInput = document.createElement('input');
  patternInput.type = 'text';
  patternInput.id = 'sf-pattern';
  patternInput.className = 'full-input';
  patternInput.placeholder = t('sfPatternPh');
  patternInput.value = site?.pattern ?? '';
  if (isEdit) patternInput.readOnly = true; // pattern is the identifier

  const tabBtn = document.createElement('button');
  tabBtn.type = 'button';
  tabBtn.className = 'small-btn';
  tabBtn.textContent = t('useCurrentTab');
  tabBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;
    try {
      const url      = new URL(tab.url);
      const host     = url.hostname.replace(/^www\./, '');
      const segments = url.pathname.split('/').filter(Boolean);
      patternInput.value = segments.length > 0 ? `${host}/${segments[0]}` : host;
    } catch {}
  });

  const patternRow = document.createElement('div');
  patternRow.className = 'input-row';
  patternRow.append(patternInput, tabBtn);

  // Redirect input
  const redirectInput = document.createElement('input');
  redirectInput.type = 'text';
  redirectInput.id = 'sf-redirect';
  redirectInput.className = 'full-input';
  redirectInput.placeholder = t('sfRedirectPh');
  redirectInput.value = site?.redirectUrl ?? '';
  redirectInput.autocomplete = 'off';
  redirectInput.spellcheck = false;

  const redirectHint = document.createElement('div');
  redirectHint.className = 'hint';
  redirectHint.textContent = t('sfRedirectHint');

  // Actions
  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn-primary';
  submitBtn.textContent = isEdit ? t('save') : t('addSiteToTimer');

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-secondary';
  cancelBtn.textContent = t('cancel');
  cancelBtn.addEventListener('click', () => {
    activeSiteFormTimerId = null;
    editingSiteId = null;
    render();
  });

  const actions = document.createElement('div');
  actions.className = 'form-actions';
  actions.append(submitBtn, cancelBtn);

  formEl.append(patternRow, redirectInput, redirectHint, actions);

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pattern     = patternInput.value.trim();
    const redirectUrl = redirectInput.value.trim() || null;
    if (!pattern) { alert(t('alertPattern')); return; }

    const sites = await getSites();

    if (isEdit) {
      const idx = sites.findIndex(s => s.id === site.id);
      if (idx !== -1) sites[idx] = { ...sites[idx], redirectUrl };
      await saveSites(sites);
    } else {
      const newId = generateId();
      sites.push({ id: newId, pattern, redirectUrl });
      await saveSites(sites);
      // Assign to this timer
      const timers = await getTimers();
      const tIdx = timers.findIndex(tt => tt.id === timerId);
      if (tIdx !== -1) {
        timers[tIdx].siteIds.push(newId);
        await saveTimers(timers);
      }
    }

    activeSiteFormTimerId = null;
    editingSiteId = null;
    await render();
  });

  return formEl;
}

// ── Drag & Drop between timers ────────────────────────────────────────────────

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
    if (!siteId) return;

    const timers = await getTimers();
    const updated = timers.map(t => ({ ...t, siteIds: t.siteIds.filter(id => id !== siteId) }));
    const idx = updated.findIndex(t => t.id === timerId);
    if (idx !== -1 && !updated[idx].siteIds.includes(siteId)) updated[idx].siteIds.push(siteId);
    await saveTimers(updated);
    await render();
  });
}

// ── Delete ────────────────────────────────────────────────────────────────────

async function deleteSite(siteId) {
  const [sites, timers] = await Promise.all([getSites(), getTimers()]);
  await saveSites(sites.filter(s => s.id !== siteId));
  await saveTimers(timers.map(t => ({ ...t, siteIds: t.siteIds.filter(id => id !== siteId) })));
  if (editingSiteId === siteId) { activeSiteFormTimerId = null; editingSiteId = null; }
  await render();
}

async function deleteTimer(timerId) {
  const [sites, timers] = await Promise.all([getSites(), getTimers()]);
  const timer = timers.find(t => t.id === timerId);
  // Delete the timer's sites too
  const siteIdsToDelete = new Set(timer?.siteIds ?? []);
  await saveSites(sites.filter(s => !siteIdsToDelete.has(s.id)));
  await saveTimers(timers.filter(t => t.id !== timerId));
  // Clean up timer state
  const { timerStates } = await chrome.storage.local.get({ timerStates: {} });
  delete timerStates[timerId];
  await chrome.storage.local.set({ timerStates });
  if (editingTimerId === timerId) hideTimerForm();
  if (activeSiteFormTimerId === timerId) { activeSiteFormTimerId = null; editingSiteId = null; }
  await render();
}

// ── Timer form ────────────────────────────────────────────────────────────────

function showTimerForm(mode, timer = null) {
  editingTimerId = mode === 'edit' ? timer.id : null;
  document.getElementById('tf-name').value  = timer?.name ?? '';
  document.getElementById('tf-limit').value = timer?.limitMinutes ?? '';
  document.getElementById('tf-reset').value = timer?.resetIntervalMinutes ?? '';
  refreshTimerFormTitle();
  document.getElementById('timer-form').hidden = false;
  document.getElementById('tf-name').focus();
}

function hideTimerForm() {
  editingTimerId = null;
  document.getElementById('timer-form').hidden = true;
  refreshTimerFormTitle();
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
      const site  = sites.find(s => lower.includes(s.pattern.toLowerCase()));
      if (!site) continue;
      if (site.redirectUrl) {
        chrome.tabs.update(tab.id, { url: site.redirectUrl });
      } else {
        chrome.tabs.remove(tab.id);
      }
    }
  }
});

// ── Dark / Language ───────────────────────────────────────────────────────────

document.getElementById('dark-btn').addEventListener('click', async () => {
  await chrome.storage.local.set({ darkMode: !isDark });
  applyTheme(!isDark);
});

document.getElementById('lang-btn').addEventListener('click', async () => {
  const next = currentLang === 'fr' ? 'en' : 'fr';
  await chrome.storage.local.set({ lang: next });
  applyLang(next);
});

// ── Init ─────────────────────────────────────────────────────────────────────

(async () => {
  const { lang, darkMode, focusMode } = await chrome.storage.local.get({
    lang: 'fr', darkMode: false, focusMode: false,
  });
  applyTheme(darkMode);
  applyLang(lang);       // calls render()
  applyFocusUI(focusMode);

  // Refresh progress bars and countdowns every second
  setInterval(render, 1000);
})();
