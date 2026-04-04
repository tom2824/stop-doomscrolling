// content.js — Stop Doomscrolling live timer overlay

let overlay = null;
let pollInterval = null;
let expiredNotified = false; // send timerExpired only once

function createOverlay() {
  if (overlay || !document.body) return;
  overlay = document.createElement('div');
  overlay.id = '__sds_timer__';
  overlay.style.cssText = [
    'position:fixed',
    'top:0',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2147483647',
    'background:rgba(20,20,20,0.82)',
    'color:#fff',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:12px',
    'font-weight:700',
    'padding:4px 14px 5px',
    'border-radius:0 0 10px 10px',
    'pointer-events:none',
    'white-space:nowrap',
    'letter-spacing:0.04em',
    'backdrop-filter:blur(4px)',
    '-webkit-backdrop-filter:blur(4px)',
    'box-shadow:0 2px 8px rgba(0,0,0,0.3)',
    'transition:color 0.4s',
  ].join(';');
  document.body.appendChild(overlay);
}

function removeOverlay() {
  if (overlay) { overlay.remove(); overlay = null; }
}

function formatTime(seconds) {
  if (seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function poll() {
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type: 'getTimerStatus' });
  } catch {
    removeOverlay();
    clearInterval(pollInterval);
    pollInterval = null;
    return;
  }

  if (!res || !res.tracked) { removeOverlay(); expiredNotified = false; return; }

  // Timer hit 0 — notify background immediately instead of waiting for the alarm
  if (res.remainingSeconds <= 0) {
    if (!expiredNotified) {
      expiredNotified = true;
      try { chrome.runtime.sendMessage({ type: 'timerExpired' }); } catch {}
    }
    removeOverlay();
    return;
  }

  expiredNotified = false;
  createOverlay();
  if (!overlay) return;

  const { remainingSeconds, limitMinutes } = res;
  const limitSecs = limitMinutes * 60;
  const pct = 1 - (remainingSeconds / limitSecs);

  overlay.style.color = pct >= 0.9 ? '#ff5555' : pct >= 0.65 ? '#ffaa33' : '#ffffff';
  overlay.textContent = `⏱ ${formatTime(remainingSeconds)}`;
}

pollInterval = setInterval(poll, 1000);
poll();

window.addEventListener('beforeunload', () => {
  clearInterval(pollInterval);
  removeOverlay();
});
