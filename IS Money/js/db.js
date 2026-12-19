const THEME_KEY = 'money_theme_v3';
const AUTO_SYNC_INTERVAL_MS = 30000;

let __syncInFlight = null;
let __autoSyncTimer = null;
let __lastStateSnapshot = '';

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : 'id_' + Date.now() + '_' + Math.random().toString(16).slice(2);
}

function stateKey() {
  return `money_state_${getUserId()}`;
}

function createDefaultState() {
  return {
    funds: [
      { id: uid(), name: 'মানিব্যাগ', initial_balance: 0, note: 'বাইরের দৈনন্দিন খরচ', is_deleted: false },
      { id: uid(), name: 'মূল / বিল ফান্ড', initial_balance: 0, note: 'হোস্টেল, কলেজ ও বড় প্রয়োজন', is_deleted: false },
      { id: uid(), name: 'সঞ্চয়', initial_balance: 0, note: 'সম্পূর্ণ ব্যক্তিগত সঞ্চয়', is_deleted: false }
    ],
    categories: [
      { id: uid(), kind: 'expense', name: 'খাবার', is_deleted: false },
      { id: uid(), kind: 'expense', name: 'যাতায়াত', is_deleted: false },
      { id: uid(), kind: 'expense', name: 'ইন্টারনেট/ওয়াইফাই', is_deleted: false },
      { id: uid(), kind: 'expense', name: 'পড়াশোনা', is_deleted: false },
      { id: uid(), kind: 'income', name: 'বাসা থেকে', is_deleted: false },
      { id: uid(), kind: 'income', name: 'টিউশন/আয়', is_deleted: false }
    ],
    templates: [
      { id: uid(), label: 'চা / নাস্তা', amount: 10, category_name: 'খাবার', fund_id: '', is_deleted: false }
    ],
    transactions: [],
    queue: []
  };
}

function getState() {
  const raw = localStorage.getItem(stateKey());
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      return {
        funds: Array.isArray(parsed.funds) ? parsed.funds : [],
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        queue: Array.isArray(parsed.queue) ? parsed.queue : []
      };
    } catch {
      // করাপ্টেড JSON হলে ডিফল্ট স্টেটে ফিরে যাবে
    }
  }
  const st = createDefaultState();
  saveState(st);
  return st;
}

function saveState(st) {
  const serialized = JSON.stringify(st);
  localStorage.setItem(stateKey(), serialized);
  __lastStateSnapshot = serialized;
}

function enqueue(table, row) {
  const st = getState();
  row.updated_at = new Date().toISOString();
  st.queue = st.queue.filter(q => !(q.table === table && q.row?.id === row.id));
  st.queue.push({ table, row });
  saveState(st);
  scheduleSync(150);
}

function rerenderCurrentView() {
  if (typeof renderHome === 'function' && document.getElementById('totalBalance')) renderHome();
  if (typeof renderFunds === 'function' && document.getElementById('fundsList')) renderFunds();
  if (typeof renderLoans === 'function' && document.getElementById('peopleLedger')) renderLoans();
  if (typeof renderReports === 'function' && document.getElementById('repCats')) renderReports();
  if (typeof renderSettings === 'function' && document.getElementById('currentEmail')) renderSettings();
}

async function fetchWithAuth(url, options = {}) {
  let session = getSession();
  if (!session?.access_token) return null;

  session = (await refreshSessionIfNeeded(false)) || session;
  const makeReq = (token) => fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'apikey': window.MONEY_CONFIG.supabaseAnonKey,
      'Authorization': `Bearer ${token}`
    }
  });

  let res = await makeReq(session.access_token);
  if (res.status === 401) {
    const refreshed = await refreshSessionIfNeeded(true);
    if (refreshed?.access_token) {
      res = await makeReq(refreshed.access_token);
    }
  }
  return res;
}

async function pullFromCloud() {
  const s = getSession();
  if (!navigator.onLine || !s?.access_token) return false;

  const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
  const tables = ['funds', 'categories', 'templates', 'transactions'];
  const st = getState();
  const beforeSnap = JSON.stringify({
    funds: st.funds,
    categories: st.categories,
    templates: st.templates,
    transactions: st.transactions
  });

  const pendingIdsByTable = {};
  for (const item of st.queue || []) {
    if (!pendingIdsByTable[item.table]) pendingIdsByTable[item.table] = new Set();
    if (item.row?.id) pendingIdsByTable[item.table].add(item.row.id);
  }

  let anySuccess = false;

  for (const table of tables) {
    try {
      const res = await fetchWithAuth(`${base}/rest/v1/${table}?select=*`, { method: 'GET' });
      if (!res || !res.ok) continue;
      anySuccess = true;

      const rows = await res.json();
      if (!Array.isArray(rows)) continue;

      const byId = new Map((st[table] || []).map(r => [r.id, r]));
      const pendingIds = pendingIdsByTable[table] || new Set();

      for (const remote of rows) {
        if (pendingIds.has(remote.id)) continue;
        const local = byId.get(remote.id);
        const remoteTime = new Date(remote.updated_at || 0).getTime();
        const localTime = new Date(local?.updated_at || 0).getTime();
        if (!local || remoteTime >= localTime) {
          byId.set(remote.id, remote);
        }
      }

      let merged = Array.from(byId.values());
      if (table === 'transactions') {
        merged.sort((a, b) => String(b.tx_date || '').localeCompare(String(a.tx_date || '')));
      }
      st[table] = merged;
    } catch {
      // অফলাইন বা সাময়িক ত্রুটি হলে লোকাল স্টেট ঠিক থাকবে
    }
  }

  const afterSnap = JSON.stringify({
    funds: st.funds,
    categories: st.categories,
    templates: st.templates,
    transactions: st.transactions
  });

  saveState(st);
  if (anySuccess && beforeSnap !== afterSnap) {
    rerenderCurrentView();
  }
  return anySuccess;
}

async function syncNow() {
  if (__syncInFlight) return __syncInFlight;

  __syncInFlight = (async () => {
    const s = getSession();
    if (!navigator.onLine || !s?.access_token) return;

    const st = getState();
    const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
    const remaining = [];

    for (const item of st.queue || []) {
      const payload = {
        ...item.row,
        user_id: s.user.id,
        updated_at: item.row?.updated_at || new Date().toISOString()
      };
      try {
        const res = await fetchWithAuth(`${base}/rest/v1/${item.table}?on_conflict=id`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify(payload)
        });
        if (!res || !res.ok) remaining.push(item);
      } catch {
        remaining.push(item);
      }
    }

    const latestState = getState();
    const currentQueuedKeys = new Set((latestState.queue || []).map(q => `${q.table}:${q.row?.id}`));
    const stillPending = remaining.filter(q => currentQueuedKeys.has(`${q.table}:${q.row?.id}`));
    latestState.queue = stillPending;
    saveState(latestState);

    await pullFromCloud();
  })().finally(() => {
    __syncInFlight = null;
  });

  return __syncInFlight;
}

let __debounceTimer = null;
function scheduleSync(delayMs = 300) {
  if (__debounceTimer) clearTimeout(__debounceTimer);
  __debounceTimer = setTimeout(() => {
    syncNow().catch(() => {});
  }, delayMs);
}

function startAutoSync(intervalMs = AUTO_SYNC_INTERVAL_MS) {
  if (__autoSyncTimer) clearInterval(__autoSyncTimer);

  const trigger = () => {
    if (!navigator.onLine) return;
    if (!getSession()?.access_token) return;
    syncNow().catch(() => {});
  };

  setTimeout(trigger, 500);

  window.addEventListener('online', trigger);
  window.addEventListener('focus', trigger);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') trigger();
  });

  // অন্য ট্যাবে localStorage বদলালে বর্তমান ট্যাবে রি-রেন্ডার
  window.addEventListener('storage', (e) => {
    if (e.key === stateKey() && e.newValue && e.newValue !== __lastStateSnapshot) {
      __lastStateSnapshot = e.newValue;
      rerenderCurrentView();
    }
  });

  __autoSyncTimer = setInterval(trigger, intervalMs);
}

function applyTheme() {
  const mode = localStorage.getItem(THEME_KEY) || 'dark';
  const isDark = mode === 'dark';
  if (document.body) document.body.classList.toggle('dark', isDark);
  document.documentElement.style.backgroundColor = isDark ? '#0b1220' : '#f4f6fb';
}

function toggleTheme() {
  const isCurrentlyDark = document.body.classList.contains('dark');
  const next = isCurrentlyDark ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme();
}

function fmt(num) {
  return '৳ ' + Number(num || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const TX_LABELS = {
  expense: 'খরচ',
  income: 'জমা',
  transfer: 'ট্রান্সফার',
  claim_add: 'আমি পাবো',
  claim_settle: 'পাওনা পেলাম',
  debt_add: 'অন্যজন পাবে',
  debt_settle: 'পাওনা দিলাম'
};

const KIND_LABELS = {
  loan: 'ঋণ',
  wifi: 'ওয়াইফাই বিল',
  passthrough: 'মাঝখান দিয়ে টাকা',
  other: 'অন্যান্য'
};

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
applyTheme();
startAutoSync();
