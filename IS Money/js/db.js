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
    last_backup_at: null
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
        last_backup_at: parsed.last_backup_at || null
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
  localStorage.setItem(stateKey(), JSON.stringify(st));
}

function exportManualBackup() {
  const acc = getCurrentAccount();
  const payload = {
    app: 'Money PWA',
    version: 'local-v1',
    exported_at: new Date().toISOString(),
    account: acc,
    state: getState()
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `money-backup-${acc.userId}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  const st = getState();
  st.last_backup_at = new Date().toISOString();
  saveState(st);
}

function importManualBackupFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('ফাইল পাওয়া যায়নি'));
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const incoming = parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
        if (!Array.isArray(incoming.funds) || !Array.isArray(incoming.transactions)) {
          return reject(new Error('সঠিক ব্যাকআপ JSON ফাইল নয়'));
        }
        const cleanState = {
          funds: incoming.funds,
          categories: Array.isArray(incoming.categories) ? incoming.categories : [],
          templates: Array.isArray(incoming.templates) ? incoming.templates : [],
          transactions: incoming.transactions,
          last_backup_at: new Date().toISOString()
        };
        saveState(cleanState);
        resolve(cleanState);
      } catch {
        reject(new Error('JSON ফাইল পড়া যায়নি'));
      }
    };
    reader.onerror = () => reject(new Error('ফাইল রিড করতে সমস্যা হয়েছে'));
    reader.readAsText(file);
  });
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
