// ============================================================================
// FIREBASE REALTIME DATABASE CLOUD SYNC + 15-VERSION HISTORY + JSON BACKUP
// Zero external SDK dependencies — uses Firebase RTDB REST API + EventSource SSE
// ============================================================================

export const FIREBASE_DB_URL =
  'https://agribank-kh2027-default-rtdb.asia-southeast1.firebasedatabase.app/agribank2027';

export const MAX_HISTORY_SNAPSHOTS = 15;
const AUTH_STORAGE_KEY = 'agribank_kh2027_cloud_auth_v1';

// Deterministic lightweight hash (works on both HTTP localhost and HTTPS GitHub Pages)
function hashPasscode(str) {
  let h1 = 0xdeadbeef ^ 2027;
  let h2 = 0x41c6ce57 ^ 2027;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Precomputed hash for group editor passcode
const EXPECTED_PASS_HASH = hashPasscode('TuKH2027');

export function verifyEditorPasscode(rawInput) {
  return hashPasscode(String(rawInput || '').trim()) === EXPECTED_PASS_HASH;
}

export function loadSavedCloudAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { unlocked: false, userName: '' };
    const parsed = JSON.parse(raw);
    if (parsed && parsed.unlocked && parsed.passHash === EXPECTED_PASS_HASH && parsed.userName) {
      return { unlocked: true, userName: String(parsed.userName) };
    }
  } catch (_) {}
  return { unlocked: false, userName: '' };
}

export function saveCloudAuth(userName) {
  try {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        unlocked: true,
        userName: String(userName || '').trim(),
        passHash: EXPECTED_PASS_HASH,
      })
    );
  } catch (_) {}
}

export function clearCloudAuth() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (_) {}
}

async function fbFetch(path, options = {}) {
  const url = `${FIREBASE_DB_URL}/${path}.json`;
  const resp = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Lỗi kết nối Cloud (${resp.status})${txt ? ': ' + txt.slice(0, 120) : ''}`);
  }
  return resp.json();
}

export async function fetchCloudMeta() {
  return fbFetch('meta', { method: 'GET' });
}

export async function fetchCloudCurrent() {
  const [meta, data] = await Promise.all([
    fbFetch('meta', { method: 'GET' }),
    fbFetch('current', { method: 'GET' }),
  ]);
  return { meta: meta || null, data: data || null };
}

export async function fetchCloudHistoryList() {
  const idxObj = await fbFetch('historyIndex', { method: 'GET' });
  if (!idxObj || typeof idxObj !== 'object') return [];
  return Object.entries(idxObj)
    .map(([id, meta]) => ({ id, ...(meta || {}) }))
    .sort((a, b) => (b.version || 0) - (a.version || 0));
}

export async function fetchCloudSnapshot(snapId) {
  const snap = await fbFetch(`history/${encodeURIComponent(snapId)}`, { method: 'GET' });
  if (!snap || !snap.data) {
    throw new Error('Không tìm thấy dữ liệu của phiên bản này trên Cloud.');
  }
  return snap;
}

/**
 * Save shared state to Firebase RTDB + keep up to MAX_HISTORY_SNAPSHOTS (15) versions.
 * Checks for concurrent saves by teammates unless `force: true`.
 */
export async function saveCloudState(
  payload,
  { savedBy, note = '', stats = {}, expectedVersion = null, force = false } = {}
) {
  if (!force && expectedVersion) {
    const latestMeta = await fetchCloudMeta();
    if (latestMeta && latestMeta.version && latestMeta.version > expectedVersion) {
      const err = new Error(
        `${latestMeta.savedBy || 'Thành viên khác'} vừa lưu phiên bản mới lúc ${latestMeta.savedAt || ''}.`
      );
      err.code = 'VERSION_CONFLICT';
      err.latestMeta = latestMeta;
      throw err;
    }
  }

  const now = Date.now();
  const nowDate = new Date(now);
  const savedAt = `${nowDate.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  })} ${nowDate.toLocaleDateString('vi-VN')}`;

  const snapId = `v_${now}`;
  const meta = {
    id: snapId,
    version: now,
    savedAt,
    savedBy: String(savedBy || 'Điều phối viên').trim(),
    note: String(note || '').trim() || 'Cập nhật phương án điều phối',
    stats,
  };

  // 1. Write full current state + snapshot + historyIndex first
  await Promise.all([
    fbFetch('current', { method: 'PUT', body: JSON.stringify(payload) }),
    fbFetch(`history/${snapId}`, { method: 'PUT', body: JSON.stringify({ meta, data: payload }) }),
    fbFetch(`historyIndex/${snapId}`, { method: 'PUT', body: JSON.stringify(meta) }),
  ]);

  // 2. Write /meta LAST so real-time listeners only fetch /current after it's fully committed
  await fbFetch('meta', { method: 'PUT', body: JSON.stringify(meta) });

  // 3. Prune oldest snapshots beyond MAX_HISTORY_SNAPSHOTS (non-blocking)
  pruneOldHistory().catch((e) => console.warn('Prune history warning:', e));

  return meta;
}

async function pruneOldHistory() {
  const list = await fetchCloudHistoryList();
  if (list.length <= MAX_HISTORY_SNAPSHOTS) return;
  const toRemove = list.slice(MAX_HISTORY_SNAPSHOTS);
  await Promise.all(
    toRemove.flatMap((item) => [
      fbFetch(`history/${encodeURIComponent(item.id)}`, { method: 'DELETE' }),
      fbFetch(`historyIndex/${encodeURIComponent(item.id)}`, { method: 'DELETE' }),
    ])
  );
}

/**
 * Real-time subscription to /meta.json via Firebase SSE (EventSource) + lightweight polling fallback.
 * Calls `onMetaUpdate(meta)` whenever remote version changes.
 */
export function subscribeCloudMeta(onMetaUpdate, onStatusChange) {
  let closed = false;
  let es = null;
  let pollTimer = null;
  let lastSeenVersion = 0;

  const emitMeta = (meta) => {
    if (closed || !meta || typeof meta !== 'object' || !meta.version) return;
    if (meta.version !== lastSeenVersion) {
      lastSeenVersion = meta.version;
      onMetaUpdate(meta);
    }
  };

  const startPolling = () => {
    if (pollTimer || closed) return;
    pollTimer = setInterval(async () => {
      if (closed || document.hidden) return;
      try {
        const m = await fetchCloudMeta();
        if (onStatusChange) onStatusChange('connected');
        emitMeta(m);
      } catch (_) {
        if (onStatusChange) onStatusChange('offline');
      }
    }, 12000);
  };

  if (typeof window !== 'undefined' && typeof window.EventSource === 'function') {
    try {
      es = new window.EventSource(`${FIREBASE_DB_URL}/meta.json`);
      es.onopen = () => {
        if (!closed && onStatusChange) onStatusChange('connected');
      };
      es.addEventListener('put', (e) => {
        try {
          const parsed = JSON.parse(e.data);
          if (parsed && parsed.path === '/' && parsed.data) {
            emitMeta(parsed.data);
          }
        } catch (_) {}
      });
      es.onerror = () => {
        if (closed) return;
        // Fallback to gentle polling if corporate firewall drops long-lived SSE
        if (onStatusChange) onStatusChange('polling');
        startPolling();
      };
    } catch (_) {
      startPolling();
    }
  } else {
    startPolling();
  }

  return () => {
    closed = true;
    if (es) {
      try {
        es.close();
      } catch (_) {}
    }
    if (pollTimer) clearInterval(pollTimer);
  };
}

// ============================================================================
// OFFLINE JSON BACKUP EXPORT / IMPORT (SAFETY NET)
// ============================================================================
export function exportBackupJsonFile(payload, meta = {}) {
  const pkg = {
    app: 'Agribank-KH2027-Coordinator',
    exportedAt: new Date().toISOString(),
    meta,
    data: payload,
  };
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `Agribank_KH2027_PhuongAn_${stamp}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function parseBackupJsonFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || !Array.isArray(data.classes) || data.classes.length === 0) {
    throw new Error('File JSON không hợp lệ hoặc không chứa dữ liệu lịch đào tạo Agribank 2027.');
  }
  return {
    data,
    meta: parsed.meta || null,
  };
}
