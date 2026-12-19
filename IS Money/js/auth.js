const ACCOUNTS_KEY = 'money_local_accounts_v1';
const ACTIVE_ACC_KEY = 'money_active_account_v1';
const PIN_PREFIX = 'money_local_pin_';
const UNLOCK_KEY = 'money_local_unlocked_v1';

function getSavedAccounts() {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); }
  catch { return []; }
}

function getCurrentAccount() {
  const saved = getSavedAccounts();
  const activeId = localStorage.getItem(ACTIVE_ACC_KEY);
  let acc = saved.find(a => a.userId === activeId) || saved[0];

  if (!acc) {
    acc = { userId: 'local_default', label: 'স্থানীয় প্রোফাইল' };
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([acc]));
    localStorage.setItem(ACTIVE_ACC_KEY, acc.userId);
  }
  return acc;
}

function getUserId() {
  return getCurrentAccount().userId;
}

function switchLocalAccount(label) {
  const clean = String(label || '').trim() || 'স্থানীয় প্রোফাইল';
  const id = 'local_' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'local_default';
  const accounts = getSavedAccounts().filter(a => a.userId !== id);
  accounts.unshift({ userId: id, label: clean });
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  localStorage.setItem(ACTIVE_ACC_KEY, id);
  sessionStorage.setItem(UNLOCK_KEY, '1');
}

function setUserPin(pin) {
  const clean = String(pin || '').trim();
  if (!clean) {
    localStorage.removeItem(PIN_PREFIX + getUserId());
    return;
  }
  localStorage.setItem(PIN_PREFIX + getUserId(), clean);
  sessionStorage.setItem(UNLOCK_KEY, '1');
}

function hasUserPin() {
  return Boolean(localStorage.getItem(PIN_PREFIX + getUserId()));
}

function verifyUserPin(pin) {
  const ok = localStorage.getItem(PIN_PREFIX + getUserId()) === String(pin || '').trim();
  if (ok) sessionStorage.setItem(UNLOCK_KEY, '1');
  return ok;
}

function lockLocalApp() {
  sessionStorage.removeItem(UNLOCK_KEY);
  if (typeof showPinLockOverlay === 'function') showPinLockOverlay();
}

function requireAuth() {
  if (!hasUserPin()) return true;
  if (sessionStorage.getItem(UNLOCK_KEY) === '1') return true;
  if (typeof showPinLockOverlay === 'function') {
    showPinLockOverlay();
    return false;
  }
  return true;
}

function clearLocalAccountData() {
  const uid = getUserId();
  localStorage.removeItem(`money_state_${uid}`);
  localStorage.removeItem(PIN_PREFIX + uid);
  sessionStorage.removeItem(UNLOCK_KEY);
}
