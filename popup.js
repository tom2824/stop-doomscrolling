// popup.js — Stop Doomscrolling

// ── Translations ────────────────────────────────────────────────────────────

const STRINGS = {
  fr: {
    subtitle:          'Ferme les onglets après la limite définie',
    focusSub:          'Bloque immédiatement tous les sites',
    focusSubActive:    'Actif — tous les sites sont bloqués',
    formTitleAdd:      'Nouvelle règle',
    formTitleEdit:     'Modifier la règle',
    save:              'Enregistrer',
    add:               '+ Ajouter règle',
    cancel:            '✕ Annuler',
    useCurrentTab:     'Onglet actuel',
    patternHint:       "L'onglet est redirigé/fermé si l'URL contient ce texte",
    sessionLabel:      'Limite par session',
    dailyLabel:        'Quota journalier',
    redirectLabel:     'Redirection (vide = fermer l\'onglet)',
    redirectPlaceholder: 'https://...',
    redirectHint:      'Laisse vide pour fermer l\'onglet',
    redirectClose:     'ferme l\'onglet',
    empty:             'Aucune règle configurée',
    today:             "Aujourd'hui",
    session:           'session',
    day:               'jour',
    noLimit:           'Aucune limite',
    alertNoLimit:      'Ajoute au moins une limite (session ou journalière).',
    alertDuplicate:    'Ce pattern existe déjà.',
    darkOn:            '☀',
    darkOff:           '☽',
  },
  en: {
    subtitle:          'Closes tabs after the defined limit',
    focusSub:          'Immediately blocks all sites',
    focusSubActive:    'Active — all sites are blocked',
    formTitleAdd:      'New rule',
    formTitleEdit:     'Edit rule',
    save:              'Save',
    add:               '+ Add rule',
    cancel:            '✕ Cancel',
    useCurrentTab:     'Current tab',
    patternHint:       'The tab is redirected/closed if the URL contains this text',
    sessionLabel:      'Session limit',
    dailyLabel:        'Daily quota',
    redirectLabel:     'Redirect (empty = close tab)',
    redirectPlaceholder: 'https://...',
    redirectHint:      'Leave empty to close the tab',
    redirectClose:     'closes tab',
    empty:             'No rules configured',
    today:             'Today',
    session:           'session',
    day:               'day',
    noLimit:           'No limit',
    alertNoLimit:      'Add at least one limit (session or daily).',
    alertDuplicate:    'This pattern already exists.',
    darkOn:            '☀',
    darkOff:           '☽',
  },
};

let currentLang = 'fr';
let isDark      = false;
let editingIndex = null;

function t(key) { return STRINGS[currentLang][key]; }

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getRules() {
  const { rules } = await chrome.storage.local.get({ rules: [] });
  return rules;
}
async function saveRules(rules) {
  await chrome.storage.local.set({ rules });
}
async function getDailyUsage() {
  const today = new Date().toISOString().split('T')[0];
  const { daily } = await chrome.storage.local.get({ daily: { date: '', usage: {} } });
  if (daily.date !== today) return {};
  return daily.usage;
}

// ── Theme ────────────────────────────────────────────────────────────────────

function applyTheme(dark) {
  isDark = dark;
  document.body.classList.toggle('dark', dark);
  document.getElementById('dark-btn').textContent = dark ? t('darkOn') : t('darkOff');
}

// ── Language ─────────────────────────────────────────────────────────────────

function applyLang(lang) {
  currentLang = lang;
  document.getElementById('lang-btn').textContent      = lang === 'fr' ? 'EN' : 'FR';
  document.getElementById('dark-btn').textContent      = isDark ? t('darkOn') : t('darkOff');
  document.getElementById('subtitle').textContent      = t('subtitle');
  document.getElementById('pattern-hint').textContent  = t('patternHint');
  document.getElementById('session-label').textContent  = t('sessionLabel');
  document.getElementById('daily-label').textContent    = t('dailyLabel');
  document.getElementById('redirect-label').textContent = t('redirectLabel');
  document.getElementById('redirectUrl').placeholder    = t('redirectPlaceholder');
  document.getElementById('redirect-hint').textContent  = t('redirectHint');
  document.getElementById('use-current-tab').textContent = t('useCurrentTab');
  document.getElementById('pattern').placeholder        = 'ex: youtube.com/shorts';

  // Refresh focus sub text based on current state
  const focusActive = document.getElementById('focus-toggle').checked;
  document.getElementById('focus-sub').textContent = focusActive ? t('focusSubActive') : t('focusSub');

  // Refresh form mode labels
  const isEditing = editingIndex !== null;
  document.getElementById('form-title').textContent   = isEditing ? t('formTitleEdit') : t('formTitleAdd');
  document.getElementById('submit-btn').textContent   = isEditing ? t('save') : t('add');
  document.getElementById('cancel-edit-btn').textContent = t('cancel');

  render();
}

// ── Utils ────────────────────────────────────────────────────────────────────

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m} min`;
  return `${m} min ${s}s`;
}

// ── Form mode ────────────────────────────────────────────────────────────────

function setFormMode(mode, rule = null) {
  const cancelBtn = document.getElementById('cancel-edit-btn');

  if (mode === 'edit' && rule) {
    document.getElementById('form-title').textContent      = t('formTitleEdit');
    document.getElementById('submit-btn').textContent      = t('save');
    cancelBtn.style.display                                = 'inline-block';
    document.getElementById('pattern').value              = rule.pattern;
    document.getElementById('pattern').readOnly           = true;
    document.getElementById('sessionLimit').value         = rule.sessionLimit ?? '';
    document.getElementById('dailyLimit').value           = rule.dailyLimit ?? '';
    document.getElementById('redirectUrl').value          = rule.redirectUrl ?? '';
  } else {
    editingIndex = null;
    document.getElementById('form-title').textContent      = t('formTitleAdd');
    document.getElementById('submit-btn').textContent      = t('add');
    cancelBtn.style.display                                = 'none';
    document.getElementById('pattern').value              = '';
    document.getElementById('pattern').readOnly           = false;
    document.getElementById('sessionLimit').value         = '';
    document.getElementById('dailyLimit').value           = '';
    document.getElementById('redirectUrl').value          = '';
    render();
  }
}

// ── Rules render ─────────────────────────────────────────────────────────────

async function render() {
  const [rules, dailyUsage] = await Promise.all([getRules(), getDailyUsage()]);
  const list = document.getElementById('rules-list');

  if (rules.length === 0) {
    list.innerHTML = `<div class="empty">${t('empty')}</div>`;
    return;
  }

  list.innerHTML = rules.map((r, i) => {
    const limits = [];
    if (r.sessionLimit) limits.push(`${t('session')} : ${r.sessionLimit} min`);
    if (r.dailyLimit)   limits.push(`${t('day')} : ${r.dailyLimit} min`);

    const todaySeconds     = dailyUsage[r.pattern] || 0;
    const dailyLimitSecs   = r.dailyLimit ? r.dailyLimit * 60 : null;
    const pct              = dailyLimitSecs ? Math.min(100, Math.round((todaySeconds / dailyLimitSecs) * 100)) : null;
    const barClass         = pct === null ? '' : pct >= 100 ? 'over' : pct >= 75 ? 'warn' : '';
    const isEditing        = editingIndex === i;

    const todayRow = todaySeconds > 0 ? `
      <div class="today-row">
        <span>${t('today')} : ${formatTime(todaySeconds)}</span>
        ${pct !== null ? `
          <div class="today-bar-wrap">
            <div class="today-bar ${barClass}" style="width:${pct}%"></div>
          </div>
          <span>${pct}%</span>
        ` : ''}
      </div>` : '';

    const redirectDisplay = r.redirectUrl
      ? `↪ ${r.redirectUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}`
      : `✕ ${t('redirectClose')}`;

    return `
      <div class="rule${isEditing ? ' editing' : ''}">
        <div class="rule-info">
          <div class="rule-pattern" title="${r.pattern}">${r.pattern}</div>
          <div class="rule-limits">${limits.join(' · ') || t('noLimit')}</div>
          <div class="rule-redirect">${redirectDisplay}</div>
          ${todayRow}
        </div>
        <button class="icon-btn edit-btn"   data-index="${i}" title="Edit">✏️</button>
        <button class="icon-btn delete delete-btn" data-index="${i}" title="Delete">×</button>
      </div>`;
  }).join('');

  list.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = parseInt(btn.dataset.index);
      editingIndex = i;
      const rules = await getRules();
      setFormMode('edit', rules[i]);
      await render();
    });
  });

  list.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = parseInt(btn.dataset.index);
      if (editingIndex === i) setFormMode('add');
      const rules = await getRules();
      rules.splice(i, 1);
      await saveRules(rules);
      if (editingIndex !== null && editingIndex > i) editingIndex--;
      render();
    });
  });
}

// ── Current tab button ───────────────────────────────────────────────────────

document.getElementById('use-current-tab').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  try {
    const url      = new URL(tab.url);
    const host     = url.hostname.replace(/^www\./, '');
    const segments = url.pathname.split('/').filter(Boolean);
    document.getElementById('pattern').value    = segments.length > 0 ? `${host}/${segments[0]}` : host;
    document.getElementById('pattern').readOnly = false;
    document.getElementById('pattern').focus();
  } catch {}
});

// ── Form submit ──────────────────────────────────────────────────────────────

document.getElementById('cancel-edit-btn').addEventListener('click', () => setFormMode('add'));

document.getElementById('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pattern      = document.getElementById('pattern').value.trim();
  const sessionLimit = parseInt(document.getElementById('sessionLimit').value) || null;
  const dailyLimit   = parseInt(document.getElementById('dailyLimit').value)   || null;
  const redirectUrl  = document.getElementById('redirectUrl').value.trim() || null;

  if (!pattern) return;
  if (!sessionLimit && !dailyLimit) { alert(t('alertNoLimit')); return; }

  const rules = await getRules();

  if (editingIndex !== null) {
    rules[editingIndex] = { ...rules[editingIndex], sessionLimit, dailyLimit, redirectUrl };
    await saveRules(rules);
    setFormMode('add');
  } else {
    if (rules.some(r => r.pattern === pattern)) { alert(t('alertDuplicate')); return; }
    rules.push({ pattern, sessionLimit, dailyLimit, redirectUrl });
    await saveRules(rules);
    document.getElementById('pattern').value      = '';
    document.getElementById('sessionLimit').value = '';
    document.getElementById('dailyLimit').value   = '';
    document.getElementById('redirectUrl').value  = '';
    render();
  }
});

// ── Focus mode ───────────────────────────────────────────────────────────────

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
    const rules   = await getRules();
    const allTabs = await chrome.tabs.query({});
    for (const tab of allTabs) {
      if (!tab.url) continue;
      if (rules.some(r => tab.url.toLowerCase().includes(r.pattern.toLowerCase()))) {
        chrome.tabs.remove(tab.id);
      }
    }
  }
});

// ── Dark mode toggle ─────────────────────────────────────────────────────────

document.getElementById('dark-btn').addEventListener('click', async () => {
  const next = !isDark;
  await chrome.storage.local.set({ darkMode: next });
  applyTheme(next);
});

// ── Language toggle ──────────────────────────────────────────────────────────

document.getElementById('lang-btn').addEventListener('click', async () => {
  const next = currentLang === 'fr' ? 'en' : 'fr';
  await chrome.storage.local.set({ lang: next });
  applyLang(next);
});

// ── Init ─────────────────────────────────────────────────────────────────────

(async () => {
  const { lang, darkMode, focusMode } = await chrome.storage.local.get({
    lang: 'fr',
    darkMode: false,
    focusMode: false,
  });

  applyTheme(darkMode);
  applyLang(lang);      // also calls render()
  applyFocusUI(focusMode);
})();
