function activeFunds() {
  return getState().funds.filter(f => !f.is_deleted);
}

function activeCats(kind) {
  return getState().categories.filter(c => !c.is_deleted && c.kind === kind);
}

function activeTemplates() {
  return getState().templates.filter(t => !t.is_deleted);
}

function activeTxs() {
  return getState().transactions.filter(t => !t.is_deleted);
}

function fundName(id) {
  const f = getState().funds.find(x => x.id === id);
  return f ? f.name : 'ফান্ড';
}

function getFundBalances() {
  const funds = activeFunds();
  const bal = {};
  funds.forEach(f => bal[f.id] = Number(f.initial_balance) || 0);

  activeTxs().forEach(t => {
    const a = Number(t.amount) || 0;
    if (['income', 'claim_settle', 'debt_add'].includes(t.type) && bal[t.fund_id] !== undefined) bal[t.fund_id] += a;
    if (['expense', 'claim_add', 'debt_settle'].includes(t.type) && bal[t.fund_id] !== undefined) bal[t.fund_id] -= a;
    if (t.type === 'transfer') {
      if (bal[t.from_fund_id] !== undefined) bal[t.from_fund_id] -= a;
      if (bal[t.to_fund_id] !== undefined) bal[t.to_fund_id] += a;
    }
  });
  return funds.map(f => ({ ...f, balance: bal[f.id] ?? 0 }));
}

function getSummary() {
  const totalBalance = getFundBalances().reduce((s, f) => s + f.balance, 0);
  let inc = 0, exp = 0, rec = 0, pay = 0;
  activeTxs().forEach(t => {
    const a = Number(t.amount) || 0;
    if (t.type === 'income') inc += a;
    if (t.type === 'expense') exp += a;
    if (t.type === 'claim_add') rec += a;
    if (t.type === 'claim_settle') rec -= a;
    if (t.type === 'debt_add') pay += a;
    if (t.type === 'debt_settle') pay -= a;
  });
  return { totalBalance, inc, exp, rec: Math.max(0, rec), pay: Math.max(0, pay) };
}

function ensurePinLockOverlay() {
  if (document.getElementById('pinLockOverlay')) return;
  const div = document.createElement('div');
  div.id = 'pinLockOverlay';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(11,18,32,0.96);z-index:9999;display:none;align-items:center;justify-content:center;padding:20px;';
  div.innerHTML = `
    <div class="card" style="width:100%;max-width:340px;text-align:center;">
      <div class="card-title" style="justify-content:center;">PIN লক</div>
      <p style="font-size:0.85rem;color:var(--muted);margin-bottom:12px;">অ্যাপ খুলতে ৪ সংখ্যার PIN দিন</p>
      <div class="form-group"><input type="password" id="lockPinInput" maxlength="4" inputmode="numeric" placeholder="****"></div>
      <button class="btn" type="button" onclick="submitPinUnlock()">আনলক করুন</button>
      <p id="lockPinMsg" style="margin-top:10px;font-size:0.82rem;color:#ff6b6b;"></p>
    </div>
  `;
  document.body.appendChild(div);
}

function showPinLockOverlay() {
  ensurePinLockOverlay();
  document.getElementById('pinLockOverlay').style.display = 'flex';
}

function submitPinUnlock() {
  const val = document.getElementById('lockPinInput').value;
  if (verifyUserPin(val)) {
    document.getElementById('pinLockOverlay').style.display = 'none';
    document.getElementById('lockPinInput').value = '';
    document.getElementById('lockPinMsg').innerText = '';
    if (typeof renderHome === 'function' && document.getElementById('totalBalance')) renderHome();
    if (typeof renderFunds === 'function' && document.getElementById('fundsList')) renderFunds();
    if (typeof renderLoans === 'function' && document.getElementById('peopleLedger')) renderLoans();
    if (typeof renderReports === 'function' && document.getElementById('repCats')) renderReports();
    if (typeof renderSettings === 'function' && document.getElementById('currentEmail')) renderSettings();
  } else {
    document.getElementById('lockPinMsg').innerText = 'PIN ভুল হয়েছে';
  }
}

function fillSelects() {
  const opts = activeFunds().map(f => `<option value="${f.id}">${f.name}</option>`).join('');
  ['txFund', 'fromFund', 'toFund', 'tplFund'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}

function openModal(type) {
  fillSelects();
  document.getElementById('txType').value = type;
  document.getElementById('modalTitle').innerText = TX_LABELS[type] || 'নতুন হিসাব';
  document.getElementById('txDate').value = new Date().toISOString().split('T')[0];

  const isTr = type === 'transfer';
  const isLoan = ['claim_add', 'claim_settle', 'debt_add', 'debt_settle'].includes(type);
  const hasCat = type === 'expense' || type === 'income';

  document.getElementById('singleFundGroup').style.display = isTr ? 'none' : 'block';
  document.getElementById('transferFundsGroup').style.display = isTr ? 'grid' : 'none';
  document.getElementById('categoryGroup').style.display = hasCat ? 'block' : 'none';
  document.getElementById('personGroup').style.display = isLoan ? 'block' : 'none';
  document.getElementById('claimKindGroup').style.display = isLoan ? 'block' : 'none';

  if (hasCat) {
    document.getElementById('txCategory').innerHTML = activeCats(type).map(c => `<option value="${c.name}">${c.name}</option>`).join('');
  }
  document.getElementById('txModal').classList.add('show');
}

function closeModal() {
  document.getElementById('txModal')?.classList.remove('show');
}

function submitTx(e) {
  e.preventDefault();
  const type = document.getElementById('txType').value;
  const amount = Number(document.getElementById('txAmount').value);
  if (!amount || amount <= 0) return alert('সঠিক পরিমাণ দিন');

  const row = {
    id: uid(),
    type,
    amount,
    tx_date: document.getElementById('txDate').value,
    note: document.getElementById('txNote').value.trim(),
    is_deleted: false
  };

  if (type === 'transfer') {
    row.from_fund_id = document.getElementById('fromFund').value;
    row.to_fund_id = document.getElementById('toFund').value;
    if (row.from_fund_id === row.to_fund_id) return alert('একই ফান্ডে ট্রান্সফার সম্ভব নয়');
  } else {
    row.fund_id = document.getElementById('txFund').value;
  }

  if (type === 'expense' || type === 'income') row.category_name = document.getElementById('txCategory').value;
  if (['claim_add', 'claim_settle', 'debt_add', 'debt_settle'].includes(type)) {
    row.person_name = document.getElementById('txPerson').value.trim() || 'অজানা';
    row.claim_kind = document.getElementById('claimKind').value;
  }

  const st = getState();
  st.transactions.unshift(row);
  saveState(st);

  e.target.reset();
  closeModal();
  if (typeof renderHome === 'function') renderHome();
  if (typeof renderLoans === 'function') renderLoans();
}

function useTemplate(tplId) {
  const tpl = activeTemplates().find(t => t.id === tplId);
  if (!tpl) return;
  const defaultFund = tpl.fund_id || activeFunds()[0]?.id;
  const row = {
    id: uid(),
    type: 'expense',
    amount: Number(tpl.amount),
    fund_id: defaultFund,
    category_name: tpl.category_name,
    note: tpl.label,
    tx_date: new Date().toISOString().split('T')[0],
    is_deleted: false
  };
  const st = getState();
  st.transactions.unshift(row);
  saveState(st);
  renderHome();
}

function removeTx(id) {
  if (!confirm('এই হিসাবটি মুছে ফেলবেন?')) return;
  const st = getState();
  const tx = st.transactions.find(x => x.id === id);
  if (tx) {
    tx.is_deleted = true;
    saveState(st);
  }
  if (typeof renderHome === 'function') renderHome();
  if (typeof renderLoans === 'function') renderLoans();
  if (typeof renderReports === 'function') renderReports();
}

function renderHome() {
  if (!requireAuth()) return;
  const s = getSummary();
  document.getElementById('totalBalance').innerText = fmt(s.totalBalance);
  document.getElementById('statInc').innerText = fmt(s.inc);
  document.getElementById('statExp').innerText = fmt(s.exp);
  document.getElementById('statRec').innerText = fmt(s.rec);

  document.getElementById('homeTemplates').innerHTML = activeTemplates().map(t => `
    <button class="tpl-btn" onclick="useTemplate('${t.id}')">
      ${t.label}<small>${fmt(t.amount)} • ${t.category_name}</small>
    </button>
  `).join('');

  document.getElementById('homeFunds').innerHTML = getFundBalances().map(f => `
    <div class="fund-box">
      <h4>${f.name}</h4>
      <div class="bal">${fmt(f.balance)}</div>
      <small>${f.note || ''}</small>
    </div>
  `).join('');

  const txs = activeTxs().slice(0, 15);
  document.getElementById('recentTx').innerHTML = txs.length ? txs.map(t => {
    const plus = ['income', 'claim_settle', 'debt_add'].includes(t.type);
    const cls = t.type === 'transfer' ? 'loan' : (plus ? 'income' : 'expense');
    const sign = t.type === 'transfer' ? '⇄' : (plus ? '+' : '-');
    const title = t.type === 'transfer'
      ? `${fundName(t.from_fund_id)} → ${fundName(t.to_fund_id)}`
      : (t.person_name ? `${t.person_name} (${KIND_LABELS[t.claim_kind] || TX_LABELS[t.type]})` : t.category_name);
    return `
      <div class="tx-item">
        <div class="tx-info">
          <h4>${title}</h4>
          <p>${t.tx_date} • ${t.type === 'transfer' ? 'ট্রান্সফার' : fundName(t.fund_id)}${t.note ? ' — ' + t.note : ''}</p>
        </div>
        <div class="tx-amount ${cls}">${sign} ${fmt(t.amount)}<br><button class="btn-del" onclick="removeTx('${t.id}')">মুছুন</button></div>
      </div>
    `;
  }).join('') : '<p style="text-align:center;color:var(--muted);">কোনো লেনদেন নেই।</p>';
}

function renderFunds() {
  if (!requireAuth()) return;
  document.getElementById('fundsList').innerHTML = getFundBalances().map(f => `
    <div class="card">
      <div class="card-title">
        <span>${f.name}</span>
        <strong style="color:var(--primary-light)">${fmt(f.balance)}</strong>
      </div>
      <p style="font-size:0.82rem;color:var(--muted);margin-bottom:8px;">${f.note || ''}</p>
      <div class="row-2" style="margin-bottom:8px;">
        <input type="number" id="init_${f.id}" value="${f.initial_balance}" step="any">
        <button class="btn btn-sm" onclick="updateFundInit('${f.id}')">প্রাথমিক ব্যালেন্স সেভ</button>
      </div>
      <button class="btn btn-danger btn-sm" onclick="deleteFund('${f.id}')">ফান্ড বাদ দিন</button>
    </div>
  `).join('');
}

function updateFundInit(id) {
  const st = getState();
  const f = st.funds.find(x => x.id === id);
  if (f) {
    f.initial_balance = Number(document.getElementById('init_' + id).value) || 0;
    saveState(st);
    renderFunds();
  }
}

function addFund(e) {
  e.preventDefault();
  const row = {
    id: uid(),
    name: document.getElementById('newFundName').value.trim(),
    initial_balance: Number(document.getElementById('newFundInit').value) || 0,
    note: document.getElementById('newFundNote').value.trim(),
    is_deleted: false
  };
  const st = getState();
  st.funds.push(row);
  saveState(st);
  e.target.reset();
  renderFunds();
}

function deleteFund(id) {
  const used = activeTxs().some(t => t.fund_id === id || t.from_fund_id === id || t.to_fund_id === id);
  if (used) return alert('এই ফান্ডে লেনদেন আছে। আগে লেনদেনগুলো মুছুন বা অন্য ফান্ডে নিন।');
  if (!confirm('ফান্ডটি বাদ দিতে চান?')) return;
  const st = getState();
  const f = st.funds.find(x => x.id === id);
  if (f) {
    f.is_deleted = true;
    saveState(st);
  }
  renderFunds();
}

function renderLoans() {
  if (!requireAuth()) return;
  const s = getSummary();
  document.getElementById('sumRec').innerText = fmt(s.rec);
  document.getElementById('sumPay').innerText = fmt(s.pay);

  const map = {};
  activeTxs().forEach(t => {
    if (!['claim_add', 'claim_settle', 'debt_add', 'debt_settle'].includes(t.type)) return;
    const p = t.person_name || 'অজানা';
    if (!map[p]) map[p] = { name: p, rec: 0, pay: 0, list: [] };
    const a = Number(t.amount) || 0;
    if (t.type === 'claim_add') map[p].rec += a;
    if (t.type === 'claim_settle') map[p].rec -= a;
    if (t.type === 'debt_add') map[p].pay += a;
    if (t.type === 'debt_settle') map[p].pay -= a;
    map[p].list.push(t);
  });

  const rows = Object.values(map);
  document.getElementById('peopleLedger').innerHTML = rows.length ? rows.map(r => `
    <div class="card">
      <div class="card-title">
        <span>${r.name}</span>
        <span style="font-size:0.84rem;">
          ${r.rec > 0 ? `<span class="income">পাবো: ${fmt(r.rec)}</span> ` : ''}
          ${r.pay > 0 ? `<span class="expense">দেবো: ${fmt(r.pay)}</span>` : ''}
        </span>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:8px;">
        ${r.rec > 0 ? `<button class="btn btn-success btn-sm" onclick="quickSettle('${r.name}','claim_settle',${r.rec})">পাওনা পেলাম</button>` : ''}
        ${r.pay > 0 ? `<button class="btn btn-danger btn-sm" onclick="quickSettle('${r.name}','debt_settle',${r.pay})">পাওনা দিলাম</button>` : ''}
      </div>
      ${r.list.map(i => `
        <div class="tx-item" style="font-size:0.84rem;">
          <div><strong>${KIND_LABELS[i.claim_kind] || TX_LABELS[i.type]}</strong><br><small style="color:var(--muted)">${i.tx_date} • ${fundName(i.fund_id)}</small></div>
          <div>${fmt(i.amount)} <button class="btn-del" onclick="removeTx('${i.id}')">✕</button></div>
        </div>
      `).join('')}
    </div>
  `).join('') : '<div class="card"><p style="text-align:center;color:var(--muted);">কোনো পাওনা-দেনা নেই।</p></div>';
}

function quickSettle(person, type, amt) {
  const val = prompt(`${person} — কত টাকা?`, amt);
  if (!val || Number(val) <= 0) return;
  const row = {
    id: uid(),
    type,
    amount: Number(val),
    fund_id: activeFunds()[0]?.id,
    person_name: person,
    claim_kind: 'other',
    tx_date: new Date().toISOString().split('T')[0],
    note: 'সেটেলমেন্ট',
    is_deleted: false
  };
  const st = getState();
  st.transactions.unshift(row);
  saveState(st);
  renderLoans();
}

let repMode = 'monthly';
function setRepMode(m, btn) {
  repMode = m;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderReports();
}

function renderReports() {
  if (!requireAuth()) return;
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  const from = document.getElementById('fromDate').value;
  const to = document.getElementById('toDate').value;

  const list = activeTxs().filter(t => {
    if (repMode === 'daily') return t.tx_date === today;
    if (repMode === 'weekly') return (now - new Date(t.tx_date)) / 86400000 <= 7;
    if (repMode === 'monthly') {
      const d = new Date(t.tx_date);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }
    if (repMode === 'yearly') return new Date(t.tx_date).getFullYear() === now.getFullYear();
    if (repMode === 'custom') {
      if (from && t.tx_date < from) return false;
      if (to && t.tx_date > to) return false;
      return true;
    }
    return true;
  });

  let inc = 0, exp = 0;
  const cats = {};
  list.forEach(t => {
    const a = Number(t.amount) || 0;
    if (t.type === 'income') inc += a;
    if (t.type === 'expense') {
      exp += a;
      const c = t.category_name || 'অন্যান্য';
      cats[c] = (cats[c] || 0) + a;
    }
  });

  document.getElementById('repInc').innerText = fmt(inc);
  document.getElementById('repExp').innerText = fmt(exp);

  const entries = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  document.getElementById('repCats').innerHTML = entries.length ? entries.map(([c, a]) => {
    const pct = exp ? Math.round((a / exp) * 100) : 0;
    return `<div class="cat-row"><div class="cat-header"><span>${c}</span><strong>${fmt(a)} (${pct}%)</strong></div><div class="progress-bg"><div class="progress-fill" style="width:${pct}%"></div></div></div>`;
  }).join('') : '<p style="text-align:center;color:var(--muted);">এই সময়ে কোনো খরচ নেই।</p>';
}

function renderSettings() {
  if (!requireAuth()) return;
  fillSelects();
  const acc = getCurrentAccount();
  const st = getState();

  const emailEl = document.getElementById('currentEmail');
  if (emailEl) emailEl.innerText = `${acc.label} (Local Only)`;

  const backupInfo = document.getElementById('lastBackupInfo');
  if (backupInfo) {
    backupInfo.innerText = st.last_backup_at
      ? 'সর্বশেষ ব্যাকআপ: ' + new Date(st.last_backup_at).toLocaleString('bn-BD')
      : 'এখনো কোনো ম্যানুয়াল ব্যাকআপ নেওয়া হয়নি';
  }

  document.getElementById('expCats').innerHTML = activeCats('expense').map(c => `<span class="chip">${c.name} <button onclick="deleteCat('${c.id}')">×</button></span>`).join('');
  document.getElementById('incCats').innerHTML = activeCats('income').map(c => `<span class="chip">${c.name} <button onclick="deleteCat('${c.id}')">×</button></span>`).join('');
  document.getElementById('tplList').innerHTML = activeTemplates().map(t => `<span class="chip">${t.label} (${fmt(t.amount)}) <button onclick="deleteTpl('${t.id}')">×</button></span>`).join('');
  document.getElementById('tplCat').innerHTML = activeCats('expense').map(c => `<option value="${c.name}">${c.name}</option>`).join('');
  document.getElementById('savedAccounts').innerHTML = getSavedAccounts().map(a => `<span class="chip">${a.label}</span>`).join('');
}

function createOrSwitchProfile() {
  const name = prompt('নতুন প্রোফাইলের নাম দিন (যেমন: ব্যক্তিগত / হোস্টেল):');
  if (!name) return;
  switchLocalAccount(name);
  renderSettings();
}

function triggerManualBackup() {
  exportManualBackup();
  renderSettings();
  alert('ব্যাকআপ JSON ফাইল ডাউনলোড হয়েছে।');
}

async function handleRestoreBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await importManualBackupFile(file);
    alert('ব্যাকআপ সফলভাবে রিস্টোর হয়েছে।');
    renderSettings();
  } catch (e) {
    alert(e.message);
  } finally {
    event.target.value = '';
  }
}

function addCat(kind) {
  const el = document.getElementById(kind === 'expense' ? 'newExpCat' : 'newIncCat');
  const name = el.value.trim();
  if (!name) return;
  const row = { id: uid(), kind, name, is_deleted: false };
  const st = getState();
  st.categories.push(row);
  saveState(st);
  el.value = '';
  renderSettings();
}

function deleteCat(id) {
  const st = getState();
  const c = st.categories.find(x => x.id === id);
  if (c) { c.is_deleted = true; saveState(st); }
  renderSettings();
}

function addTpl(e) {
  e.preventDefault();
  const row = {
    id: uid(),
    label: document.getElementById('tplLabel').value.trim(),
    amount: Number(document.getElementById('tplAmount').value),
    fund_id: document.getElementById('tplFund').value,
    category_name: document.getElementById('tplCat').value,
    is_deleted: false
  };
  const st = getState();
  st.templates.push(row);
  saveState(st);
  e.target.reset();
  renderSettings();
}

function deleteTpl(id) {
  const st = getState();
  const t = st.templates.find(x => x.id === id);
  if (t) { t.is_deleted = true; saveState(st); }
  renderSettings();
}

function confirmDeleteAccountData() {
  if (!confirm('সতর্কতা! এই প্রোফাইলের সব লোকাল ডেটা মুছে যাবে। আপনি কি নিশ্চিত?')) return;
  clearLocalAccountData();
  alert('লোকাল ডেটা ডিলিট সম্পন্ন হয়েছে।');
  location.reload();
}
