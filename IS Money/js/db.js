const THEME_KEY = 'money_theme_v3';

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
      // করাপ্টেড লোকাল ডেটা হলে রিকভার করা যাবে
    }
  }
  const st = createDefaultState();
  saveState(st);
  return st;
}

function saveState(st) {
  localStorage.setItem(stateKey(), JSON.stringify(st));
}

function enqueue(table, row) {
  const st = getState();
  row.updated_at = new Date().toISOString();
  st.queue.push({ table, row });
  saveState(st);
  syncNow().catch(() => {});
}

function rerenderCurrentView() {
  if (typeof renderHome === 'function' && document.getElementById('totalBalance')) renderHome();
  if (typeof renderFunds === 'function' && document.getElementById('fundsList')) renderFunds();
  if (typeof renderLoans === 'function' && document.getElementById('peopleLedger')) renderLoans();
  if (typeof renderReports === 'function' && document.getElementById('repCats')) renderReports();
  if (typeof renderSettings === 'function' && document.getElementById('currentEmail')) renderSettings();
}

async function pullFromCloud() {
  const s = getSession();
  if (!navigator.onLine || !s?.access_token) return;

  const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
  const headers = {
    'apikey': window.MONEY_CONFIG.supabaseAnonKey,
    'Authorization': `Bearer ${s.access_token}`
  };

  const tables = ['funds', 'categories', 'templates', 'transactions'];
  const st = getState();
  const pendingIdsByTable = {};

  for (const item of st.queue || []) {
    if (!pendingIdsByTable[item.table]) pendingIdsByTable[item.table] = new Set();
    if (item.row?.id) pendingIdsByTable[item.table].add(item.row.id);
  }

  for (const table of tables) {
    try {
      const res = await fetch(`${base}/rest/v1/${table}?select=*`, { headers });
      if (!res.ok) continue;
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
      // নেটওয়ার্ক ত্রুটি হলে লোকাল স্টেট অপরিবর্তিত থাকবে
    }
  }

  saveState(st);
  rerenderCurrentView();
}

async function syncNow() {
  const s = getSession();
  if (!navigator.onLine || !s?.access_token) return;
  const st = getState();

  const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
  const remaining = [];

  for (const item of st.queue || []) {
    const payload = { ...item.row, user_id: s.user.id, updated_at: new Date().toISOString() };
    try {
      const res = await fetch(`${base}/rest/v1/${item.table}?on_conflict=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': window.MONEY_CONFIG.supabaseAnonKey,
          'Authorization': `Bearer ${s.access_token}`,
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }

  st.queue = remaining;
  saveState(st);
  await pullFromCloud();
}

window.addEventListener('online', () => { syncNow().catch(() => {}); });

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
