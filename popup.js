// popup.js — Stop Doomscrolling

// ── Translations ─────────────────────────────────────────────────────────────

const STRINGS = {
  fr: {
    subtitle:            'Ferme ou redirige les onglets après la limite',
    focusSub:            'Bloque immédiatement tous les sites',
    focusSubActive:      'Actif — tous les sites sont bloqués',
    formTitleAdd:        'Nouveau groupe',
    formTitleEdit:       'Modifier le groupe',
    save:                'Enregistrer',
    add:                 '+ Ajouter groupe',
    cancel:              '✕ Annuler',
    groupNamePlaceholder:'ex: Short-form video',
    patternsSectionLabel:'Sites (l\'URL doit contenir ce texte)',
    patternPlaceholder:  'ex: youtube.com/shorts',
    patternHint:         'Appuie sur + ou Entrée pour ajouter',
    useCurrentTab:       'Onglet actuel',
    limitLabel:          'Limite',
    resetLabel:          'Fenêtre de reset',
    redirectSectionLabel:'Redirection (vide = fermer l\'onglet)',
    redirectPlaceholder: 'https://...',
    redirectHint:        'Laisse vide pour fermer l\'onglet',
    empty:               'Aucun groupe configuré',
    resetsIn:            'Réinit. dans',
    resetsReady:         'Prête au prochain visit',
    neverUsed:           'Jamais utilisé',
    usedOf:              '/',
    darkOn:              '☀',
    darkOff:             '☽',
    alertNoPatterns:     'Ajoute au moins un site.',
    alertNoLimit:        'Définis une limite (min).',
    alertNoReset:        'Définis une fenêtre de reset (min).',
    alertDuplicate:      'Un groupe avec ce nom existe déjà.',
  },
  en: {
    subtitle:            'Closes or redirects tabs after the limit',
    focusSub:            'Immediately blocks all sites',
    focusSubActive:      'Active — all sites are blocked',
    formTitleAdd:        'New group',
    formTitleEdit:       'Edit group',
    save:                'Save',
    add:                 '+ Add group',
    cancel:              '✕ Cancel',
    groupNamePlaceholder:'e.g. Short-form video',
    patternsSectionLabel:'Sites (URL must contain this text)',
    patternPlaceholder:  'e.g. youtube.com/shorts',
    patternHint:         'Press + or Enter to add',
    useCurrentTab:       'Current tab',
    limitLabel:          'Limit',
    resetLabel:          'Reset window',
    redirectSectionLabel:'Redirect (empty = close tab)',
    redirectPlaceholder: 'https://...',
    redirectHint:        'Leave empty to close the tab',
    empty:               'No groups configured',
    resetsIn:            'Resets in',
    resetsReady:         'Ready on next visit',
    neverUsed:           'Never used',
    usedOf:              '/',
    darkOn:              '☀',
    darkOff:             '☽',
    alertNoPatterns:     'Add at least one site.',
    alertNoLimit:        'Set a limit (min).',
    alertNoReset:        'Set a reset window (min).',
    alertDuplicate:      'A group with this name already exists.',
  },
};

let currentLang  = 'fr';
let isDark       = false;
let editingId    = null;   // group ID being edited, or null
let formPatterns = [];     // patterns being built in the form

function t(key) { return STRINGS[currentLang][key]; }

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getGroups() {
  const { groups } = await chrome.storage.local.get({ groups: [] });
  return groups;
}

async function saveGroups(groups) {
  await chrome.storage.local.set({ groups });
}

async function getGroupStates() {
  const { groupStates } = await chrome.storage.local.get({ groupStates: {} });
  return groupStates;
}

// ── Utils ────────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(seconds) {
  if (seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDuration(minutes) {
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ── Theme / Language ─────────────────────────────────────────────────────────

function applyTheme(dark) {
  isDark = dark;
  document.body.classList.toggle('dark', dark);
  document.getElementById('dark-btn').textContent = dark ? t('darkOn') : t('darkOff');
}

function applyLang(lang) {
  currentLang = lang;
  document.getElementById('lang-btn').textContent             = lang === 'fr' ? 'EN' : 'FR';
  document.getElementById('dark-btn').textContent             = isDark ? t('darkOn') : t('darkOff');
  document.getElementById('subtitle').textContent             = t('subtitle');
  document.getElementById('patterns-section-label').textContent = t('patternsSectionLabel');
  document.getElementById('new-pattern').placeholder          = t('patternPlaceholder');
  document.getElementById('pattern-hint').textContent         = t('patternHint');
  document.getElementById('use-current-tab').textContent      = t('useCurrentTab');
  document.getElementById('limit-label').textContent          = t('limitLabel');
  document.getElementById('reset-label').textContent          = t('resetLabel');
  document.getElementById('redirect-section-label').textContent = t('redirectSectionLabel');
  document.getElementById('redirectUrl').placeholder          = t('redirectPlaceholder');
  document.getElementById('redirect-hint').textContent        = t('redirectHint');
  document.getElementById('group-name').placeholder           = t('groupNamePlaceholder');

  const focusActive = document.getElementById('focus-toggle').checked;
  document.getElementById('focus-sub').textContent = focusActive ? t('focusSubActive') : t('focusSub');

  const isEditing = editingId !== null;
  document.getElementById('form-title').textContent       = isEditing ? t('formTitleEdit') : t('formTitleAdd');
  document.getElementById('submit-btn').textContent       = isEditing ? t('save') : t('add');
  document.getElementById('cancel-edit-btn').textContent  = t('cancel');

  render();
}

// ── Render groups list ────────────────────────────────────────────────────────

async function render() {
  const [groups, groupStates] = await Promise.all([getGroups(), getGroupStates()]);
  const list = document.getElementById('groups-list');

  if (groups.length === 0) {
    list.innerHTML = `<div class="empty">${t('empty')}</div>`;
    return;
  }

  const now = Date.now();

  list.innerHTML = groups.map(g => {
    const gs         = groupStates[g.id] || { windowStart: null, usedSeconds: 0 };
    const isEditing  = editingId === g.id;
    const limitSecs  = g.limitMinutes * 60;
    const usedSecs   = gs.usedSeconds;
    const pct        = limitSecs > 0 ? Math.min(100, Math.round((usedSecs / limitSecs) * 100)) : 0;
    const barClass   = pct >= 90 ? 'danger' : pct >= 65 ? 'warn' : '';

    let progressHtml = '';
    let resetHtml    = '';

    if (gs.windowStart !== null) {
      const windowExpiry = gs.windowStart + g.resetIntervalMinutes * 60 * 1000;
      if (now < windowExpiry) {
        const minsLeft = Math.ceil((windowExpiry - now) / 60000);
        progressHtml = `
          <div class="group-progress-row">
            <div class="progress-wrap">
              <div class="progress-bar ${barClass}" style="width:${pct}%"></div>
            </div>
            <span>${formatTime(usedSecs)} ${t('usedOf')} ${g.limitMinutes}min</span>
          </div>`;
        resetHtml = `<div class="group-reset">${t('resetsIn')} ${formatDuration(minsLeft)}</div>`;
      } else {
        resetHtml = `<div class="group-reset">${t('resetsReady')}</div>`;
      }
    }

    const patternsDisplay = g.patterns.map(esc).join(' · ');

    return `
      <div class="group${isEditing ? ' editing' : ''}">
        <div class="group-header">
          <div class="group-name" title="${esc(g.name)}">${esc(g.name)}</div>
          <button class="icon-btn edit-btn" data-id="${g.id}" title="Edit">✏️</button>
          <button class="icon-btn delete delete-btn" data-id="${g.id}" title="Delete">×</button>
        </div>
        <div class="group-patterns" title="${patternsDisplay}">${patternsDisplay}</div>
        ${progressHtml}
        ${resetHtml}
      </div>`;
  }).join('');

  list.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const groups = await getGroups();
      const group = groups.find(g => g.id === btn.dataset.id);
      if (group) setFormMode('edit', group);
    });
  });

  list.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (editingId === id) setFormMode('add');
      const groups = await getGroups();
      await saveGroups(groups.filter(g => g.id !== id));
      // Also remove group state
      const { groupStates } = await chrome.storage.local.get({ groupStates: {} });
      delete groupStates[id];
      await chrome.storage.local.set({ groupStates });
      render();
    });
  });
}

// ── Pattern tags in form ──────────────────────────────────────────────────────

function renderFormPatterns() {
  const container = document.getElementById('patterns-list');
  container.innerHTML = '';

  formPatterns.forEach((p, i) => {
    const row  = document.createElement('div');
    row.className = 'pattern-tag';

    const span = document.createElement('span');
    span.className = 'pattern-tag-text';
    span.textContent = p;

    const btn  = document.createElement('button');
    btn.type = 'button';
    btn.className = 'remove-pattern';
    btn.textContent = '×';
    btn.addEventListener('click', () => {
      formPatterns.splice(i, 1);
      renderFormPatterns();
    });

    row.append(span, btn);
    container.appendChild(row);
  });
}

function addPatternFromInput() {
  const input = document.getElementById('new-pattern');
  const val   = input.value.trim().toLowerCase();
  if (!val || formPatterns.includes(val)) { input.value = ''; return; }
  formPatterns.push(val);
  renderFormPatterns();
  input.value = '';
  input.focus();
}

document.getElementById('add-pattern-btn').addEventListener('click', addPatternFromInput);

document.getElementById('new-pattern').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); addPatternFromInput(); }
});

document.getElementById('use-current-tab').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  try {
    const url      = new URL(tab.url);
    const host     = url.hostname.replace(/^www\./, '');
    const segments = url.pathname.split('/').filter(Boolean);
    const pattern  = segments.length > 0 ? `${host}/${segments[0]}` : host;
    if (!formPatterns.includes(pattern)) {
      formPatterns.push(pattern);
      renderFormPatterns();
    }
  } catch {}
});

// ── Form mode ─────────────────────────────────────────────────────────────────

function setFormMode(mode, group = null) {
  const cancelBtn = document.getElementById('cancel-edit-btn');

  if (mode === 'edit' && group) {
    editingId = group.id;
    document.getElementById('form-title').textContent    = t('formTitleEdit');
    document.getElementById('submit-btn').textContent    = t('save');
    cancelBtn.style.display                              = 'inline-block';
    document.getElementById('group-name').value          = group.name;
    document.getElementById('limitMinutes').value        = group.limitMinutes;
    document.getElementById('resetIntervalMinutes').value = group.resetIntervalMinutes;
    document.getElementById('redirectUrl').value         = group.redirectUrl ?? '';
    formPatterns = [...group.patterns];
    renderFormPatterns();
  } else {
    editingId = null;
    document.getElementById('form-title').textContent    = t('formTitleAdd');
    document.getElementById('submit-btn').textContent    = t('add');
    cancelBtn.style.display                              = 'none';
    document.getElementById('group-name').value          = '';
    document.getElementById('limitMinutes').value        = '';
    document.getElementById('resetIntervalMinutes').value = '';
    document.getElementById('redirectUrl').value         = '';
    formPatterns = [];
    renderFormPatterns();
    render();
  }
}

document.getElementById('cancel-edit-btn').addEventListener('click', () => setFormMode('add'));

// ── Form submit ───────────────────────────────────────────────────────────────

document.getElementById('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const name                = document.getElementById('group-name').value.trim();
  const limitMinutes        = parseInt(document.getElementById('limitMinutes').value)         || null;
  const resetIntervalMinutes = parseInt(document.getElementById('resetIntervalMinutes').value) || null;
  const redirectUrl         = document.getElementById('redirectUrl').value.trim() || null;

  if (!name) return;
  if (formPatterns.length === 0) { alert(t('alertNoPatterns')); return; }
  if (!limitMinutes)             { alert(t('alertNoLimit'));    return; }
  if (!resetIntervalMinutes)     { alert(t('alertNoReset'));    return; }

  const groups = await getGroups();

  if (editingId !== null) {
    const idx = groups.findIndex(g => g.id === editingId);
    if (idx !== -1) {
      groups[idx] = { ...groups[idx], name, patterns: formPatterns, limitMinutes, resetIntervalMinutes, redirectUrl };
      await saveGroups(groups);
    }
    setFormMode('add');
  } else {
    if (groups.some(g => g.name === name)) { alert(t('alertDuplicate')); return; }
    groups.push({ id: generateId(), name, patterns: formPatterns, limitMinutes, resetIntervalMinutes, redirectUrl });
    await saveGroups(groups);
    setFormMode('add');
  }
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
    const groups  = await getGroups();
    const allTabs = await chrome.tabs.query({});
    for (const tab of allTabs) {
      if (!tab.url) continue;
      const lower = tab.url.toLowerCase();
      if (groups.some(g => g.patterns.some(p => lower.includes(p.toLowerCase())))) {
        chrome.tabs.remove(tab.id);
      }
    }
  }
});

// ── Dark mode ────────────────────────────────────────────────────────────────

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
  applyLang(lang);       // also calls render()
  applyFocusUI(focusMode);
})();
