const SESSION_KEY = 'money_sb_session_v3';
const ACCOUNTS_KEY = 'money_saved_accounts_v3';
const PIN_PREFIX = 'money_pin_';
const UNLOCK_KEY = 'money_unlocked_v3';

function getAuthBase() {
  return `${window.MONEY_CONFIG.supabaseUrl}/auth/v1`;
}

function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
  catch { return null; }
}

function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  if (session?.user?.email) {
    const accounts = getSavedAccounts();
    const filtered = accounts.filter(a => a.userId !== session.user.id);
    filtered.unshift({ userId: session.user.id, email: session.user.email });
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(filtered));
  }
}

function getSavedAccounts() {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); }
  catch { return []; }
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(UNLOCK_KEY);
}

async function authFetch(path, body) {
  const res = await fetch(`${getAuthBase()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': window.MONEY_CONFIG.supabaseAnonKey
    },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.msg || data.error_description || 'অথেনটিকেশন এরর');
  return data;
}

async function signUp(email, password) {
  return authFetch('/signup', { email, password });
}

async function signIn(email, password) {
  const data = await authFetch('/token?grant_type=password', { email, password });
  saveSession(data);
  sessionStorage.setItem(UNLOCK_KEY, '1');
  return data;
}

async function sendPasswordReset(email) {
  return authFetch('/recover', { email, redirect_to: `${location.origin}/auth.html` });
}

function getUserId() {
  return getSession()?.user?.id || 'local_guest';
}

function setUserPin(pin) {
  localStorage.setItem(PIN_PREFIX + getUserId(), pin);
  sessionStorage.setItem(UNLOCK_KEY, '1');
}

function hasUserPin() {
  return Boolean(localStorage.getItem(PIN_PREFIX + getUserId()));
}

function verifyUserPin(pin) {
  const ok = localStorage.getItem(PIN_PREFIX + getUserId()) === pin;
  if (ok) sessionStorage.setItem(UNLOCK_KEY, '1');
  return ok;
}

function requireAuth() {
  const s = getSession();
  if (!s?.access_token) {
    location.href = 'auth.html';
    return false;
  }
  if (hasUserPin() && sessionStorage.getItem(UNLOCK_KEY) !== '1') {
    location.href = 'auth.html?mode=pin';
    return false;
  }
  return true;
}

async function deleteMyCloudData() {
  const s = getSession();
  if (!s?.access_token) throw new Error('লগইন করা নেই');
  const res = await fetch(`${window.MONEY_CONFIG.supabaseUrl}/rest/v1/rpc/delete_my_money_data`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': window.MONEY_CONFIG.supabaseAnonKey,
      'Authorization': `Bearer ${s.access_token}`
    },
    body: JSON.stringify({})
  });
  if (!res.ok) throw new Error('ক্লাউড ডেটা ডিলিট করা যায়নি');
  localStorage.removeItem(`money_state_${s.user.id}`);
  localStorage.removeItem(PIN_PREFIX + s.user.id);
  clearSession();
}
