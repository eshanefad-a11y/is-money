const SESSION_KEY = 'money_sb_session_v4';
const ACCOUNTS_KEY = 'money_saved_accounts_v4';
const PIN_PREFIX = 'money_pin_';
const UNLOCK_KEY = 'money_unlocked_v4';

let __refreshPromise = null;

function getAuthBase() {
  const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
  return `${base}/auth/v1`;
}

function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
  catch { return null; }
}

function saveSession(session) {
  if (!session?.access_token || !session?.user?.id) return;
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

  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }

  if (!res.ok) {
    throw new Error(data.msg || data.error_description || data.message || `অথেনটিকেশন এরর (${res.status})`);
  }
  return data;
}

async function refreshSessionIfNeeded(force = false) {
  const s = getSession();
  if (!s?.refresh_token) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = Number(s.expires_at || 0);
  const nearExpiry = expiresAt > 0 && expiresAt - nowSec < 120;

  if (!force && !nearExpiry && s.access_token) {
    return s;
  }

  if (__refreshPromise) return __refreshPromise;

  __refreshPromise = (async () => {
    try {
      const data = await authFetch('/token?grant_type=refresh_token', {
        refresh_token: s.refresh_token
      });
      const merged = {
        ...s,
        ...data,
        user: data.user || s.user
      };
      if (merged?.access_token && merged?.user?.id) {
        saveSession(merged);
        return merged;
      }
      return null;
    } catch {
      return null;
    } finally {
      __refreshPromise = null;
    }
  })();

  return __refreshPromise;
}

async function signUp(email, password) {
  const data = await authFetch('/signup', {
    email,
    password,
    email_redirect_to: `${location.origin}/auth.html`
  });
  if (data?.access_token && data?.user?.id) {
    saveSession(data);
    sessionStorage.setItem(UNLOCK_KEY, '1');
  }
  return data;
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
  let s = getSession();
  if (!s?.access_token) throw new Error('লগইন করা নেই');
  s = (await refreshSessionIfNeeded(false)) || s;

  const base = String(window.MONEY_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
  const res = await fetch(`${base}/rest/v1/rpc/delete_my_money_data`, {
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
