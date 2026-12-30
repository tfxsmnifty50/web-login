import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  signOut, deleteUser, reauthenticateWithCredential, EmailAuthProvider } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, Timestamp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-storage.js';
import config from './firebase-config.js';

const app = initializeApp(config);
const auth = getAuth(app), db = getFirestore(app), storage = getStorage(app);
const $ = (id) => document.getElementById(id);
const say = (text) => ($('msg').textContent = text);
function closeDialog(dialog) {
  if (dialog?.open) dialog.close();
}
function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  document.querySelectorAll('dialog[open]').forEach((openDialog) => {
    if (openDialog !== dialog) closeDialog(openDialog);
  });
  dialog.showModal();
}
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
const formatLevelsDate = (date) => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
}).format(new Date(`${date}T12:00:00+05:30`));
const addDay = (s) => new Date(Date.parse(s + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const trading = (s, holidays) => ![0, 6].includes(new Date(s + 'T00:00:00Z').getUTCDay()) && !holidays.includes(s);
let holidays = [], users = [], signingUp = false, pendingName = '', pendingPlan = null, isAdmin = false;

/* The n-th trading day, counting today if the market is open today. */
function lastDay(n) {
  let day = ymd(new Date());
  for (;;) {
    if (trading(day, holidays) && --n === 0) return day;
    day = addDay(day);
  }
}

/* Count additional trading days after an existing plan expiry. */
function extendedLastDay(n, currentExpiresOn) {
  let day = addDay(currentExpiresOn);
  for (;;) {
    if (trading(day, holidays) && --n === 0) return day;
    day = addDay(day);
  }
}
function daysLeft(end) {
  let n = 0;
  for (let day = ymd(new Date()); day <= end; day = addDay(day)) if (trading(day, holidays)) n++;
  return n;
}

async function run(task, done = '') {
  say('Please wait…');
  try { await task(); say(done); }
  catch (e) {
    const known = {
      'auth/invalid-credential': 'Wrong email or password.',
      'auth/email-already-in-use': 'This email already has an account.',
      'auth/too-many-requests': 'Too many tries. Please wait and try again.',
      'auth/network-request-failed': 'No internet connection.',
    };
    say(known[e.code] || 'Something went wrong: ' + (e.code || e.message));
  }
}

/* Login and sign up */
function setAuthMode(createAccount) {
  signingUp = createAccount;
  $('nameRow').hidden = !signingUp;
  $('submit').textContent = signingUp ? 'Create account' : 'Log in';
  $('mode').textContent = signingUp ? 'Have an account? Log in' : 'New here? Create an account';
  $('authTitle').textContent = signingUp ? 'Create account' : 'Member login';
  $('name').required = signingUp;
  if (!signingUp) $('name').value = '';
}
setAuthMode(false);
$('mode').onclick = () => {
  setAuthMode(!signingUp);
};
$('authForm').onsubmit = (e) => {
  e.preventDefault();
  pendingName = $('name').value.trim();
  run(() => (signingUp ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, $('email').value, $('password').value));
};
$('forgot').onclick = () => {
  if (!$('email').value) return say('Type your email first.');
  run(() => sendPasswordResetEmail(auth, $('email').value), 'If this email has an account, a reset link has been sent.');
};
$('logout').onclick = () => signOut(auth);
$('remove').onclick = () => {
  const password = prompt('This permanently deletes your account and any remaining plan days. Type your password to confirm.');
  if (!password) return;
  run(async () => {
    const user = auth.currentUser;
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    await deleteDoc(doc(db, 'users', user.uid));
    await deleteUser(user);
  }, 'Account deleted.');
};

onAuthStateChanged(auth, (user) => {
  isAdmin = false;
  for (const id of ['auth', 'memberHome', 'admin']) {
    $(id).hidden = true;
    if ($(id).open) $(id).close();
  }
  $('memberLogin').textContent = 'Login';
  $('memberLogin').setAttribute('aria-label', 'Member login');
  $('vipLevels').hidden = true;
  $('logout').hidden = !user;
  $('upgradeToggle').hidden = true;
  $('upgradePanel').hidden = true;
  if (!user) {
    $('auth').hidden = false;
    if ($('msg').textContent !== 'Account deleted.') say('');
    return;
  }
  run(() => load(user));
});

async function load(user) {
  const ref = doc(db, 'users', user.uid);
  let snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { email: user.email, name: pendingName });
    snap = await getDoc(ref);
  }
  holidays = (await getDoc(doc(db, 'config', 'app'))).data()?.holidays || [];
  if ((await getDoc(doc(db, 'admins', user.uid))).exists()) return loadAdmin();

  const me = snap.data();
  const left = me.expiresOn ? daysLeft(me.expiresOn) : 0;
  const active = !!me.expiresAt && me.expiresAt.toMillis() > Date.now();
  const memberName = me.name || me.email;
  const memberGreeting = `Hi, ${memberName}`;
  $('hello').textContent = `Welcome, ${memberName}`;
  $('memberLogin').textContent = memberGreeting;
  $('memberLogin').title = 'Open account';
  $('memberLogin').setAttribute('aria-label', `Open account for ${memberName}`);
  $('vipLevels').hidden = false;
  $('planName').textContent = active ? `${me.plan}-day plan` : 'No active plan';
  $('daysLeft').textContent = active ? `${left} trading day${left === 1 ? '' : 's'} left` : '';
  $('until').textContent = active ? `Valid until ${me.expiresOn}` : 'Your account has no active plan right now.';
  $('levelsCard').hidden = !active;
  if (active) {
    const levels = (await getDoc(doc(db, 'levels', 'latest'))).data();
    const today = ymd(new Date());
    if (!levels) {
      $('levelsTitle').textContent = 'Nifty 50 levels';
      $('levelsDate').textContent = 'Not published yet.';
    } else if (levels.date === today) {
      $('levelsTitle').textContent = 'Today\'s levels';
      $('levelsDate').textContent = `Nifty 50 levels updated for ${formatLevelsDate(levels.date)}`;
    } else if (levels.date > today) {
      $('levelsTitle').textContent = 'Latest levels';
      $('levelsDate').textContent = `New Nifty 50 levels updated for ${formatLevelsDate(levels.date)}`;
    } else {
      $('levelsTitle').textContent = 'Previous levels';
      $('levelsDate').textContent = `Nifty 50 levels from ${formatLevelsDate(levels.date)}. No new levels published yet.`;
    }
    const publishedLevels = levels?.levels || [...(levels?.red || []), ...(levels?.blue || [])];
    $('levelsHeading').hidden = !publishedLevels.length;
    $('levels').hidden = !publishedLevels.length;
    $('levels').textContent = publishedLevels.join('\n');
    $('levelsImage').hidden = !levels?.imageUrl;
    $('levelsImage').src = levels?.imageUrl || '';
    $('note').textContent = levels?.note || '';
  }
  setPlanMessages(me, active, left);
  $('upgradeToggle').hidden = false;
  $('memberHome').hidden = false;
  if ($('auth').open) $('auth').close();
  if (pendingPlan) {
    const plan = pendingPlan;
    pendingPlan = null;
    openPayment(plan.plan, plan.message);
  }
}

function setPlanMessages(me, active, left) {
  const plans = [
    { id: 'subscribe4', days: 4, price: '₹499', name: 'Basic · 4 Trading Days' },
    { id: 'subscribe8', days: 8, price: '₹949', name: 'Standard · 8 Trading Days' },
    { id: 'subscribe15', days: 15, price: '₹1,299', name: 'Best Value · 15 Trading Days' },
  ];
  const currentDays = Number(me.plan) || 0;

  for (const plan of plans) {
    let action;
    let message;
    if (!active || !currentDays) {
      action = `I want to join the ${plan.name} Plan`;
      message = `${action}\n\nSelected plan: ${plan.name}\nPrice: ${plan.price}`;
    } else if (plan.days > currentDays) {
      action = 'I want to upgrade my plan';
      message = `${action}\n\nCurrent plan: ${currentDays} Trading Days\nRemaining: ${left} trading day${left === 1 ? '' : 's'}\nValid until: ${me.expiresOn}\n\nUpgrade to: ${plan.name}\nPrice: ${plan.price}`;
    } else if (plan.days === currentDays) {
      action = 'I want to extend my plan';
      message = `${action}\n\nCurrent plan: ${currentDays} Trading Days\nRemaining: ${left} trading day${left === 1 ? '' : 's'}\nValid until: ${me.expiresOn}\n\nExtend with: ${plan.name}\nPrice: ${plan.price}`;
    } else {
      action = 'I want to change my plan';
      message = `${action}\n\nCurrent plan: ${currentDays} Trading Days\nRemaining: ${left} trading day${left === 1 ? '' : 's'}\nValid until: ${me.expiresOn}\n\nNew plan: ${plan.name}\nPrice: ${plan.price}`;
    }
    for (const id of [plan.id, `${plan.id}Upgrade`, `${plan.id}Cta`]) {
      const link = $(id);
      if (!link) continue;
      link.href = '#';
      link.onclick = (event) => {
        event.preventDefault();
        openPayment(plan, message);
      };
    }
  }

}

const publicPlans = [
  { id: 'subscribe4', days: 4, price: '₹499', name: 'Basic · 4 Trading Days' },
  { id: 'subscribe8', days: 8, price: '₹949', name: 'Standard · 8 Trading Days' },
  { id: 'subscribe15', days: 15, price: '₹1,299', name: 'Best Value · 15 Trading Days' },
];

$('memberLogin').onclick = () => {
  if (auth.currentUser) {
    const dialog = isAdmin ? $('admin') : $('memberHome');
    openDialog(dialog);
  }
  else {
    setAuthMode(false);
    openDialog($('auth'));
  }
};
$('vipLevels').onclick = () => {
  if (auth.currentUser) openDialog($('memberHome'));
};

for (const plan of publicPlans) {
  for (const id of [plan.id, `${plan.id}Cta`, `${plan.id}Upgrade`]) {
    const link = $(id);
    if (!link) continue;
    link.onclick = (event) => {
      event.preventDefault();
      openPayment(plan, `I want to join the ${plan.name} Plan\n\nSelected plan: ${plan.name}\nPrice: ${plan.price}`);
    };
  }
}

function openPayment(plan, whatsappMessage) {
  $('paymentPlanName').textContent = plan.name;
  $('paymentAmount').textContent = plan.price;
  showQrTab('amount');
  const amount = plan.price.replace(/[₹,]/g, '').trim();
  const note = `${plan.days}-day TFXSM plan`;
  const upiUrl = `upi://pay?pa=tonyfxsm01@upi&pn=TFXSM%20Levels&am=${encodeURIComponent(amount + '.00')}&cu=INR&tn=${encodeURIComponent(note)}`;
  $('openUpi').href = upiUrl;
  $('amountQr').replaceChildren();
  if (window.QRCode) {
    new QRCode($('amountQr'), {
      text: upiUrl,
      width: 214,
      height: 214,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H,
    });
    $('amountQrInstruction').textContent = `Scan to pay ₹${amount} exactly`;
  } else {
    $('amountQrInstruction').textContent = 'Amount QR could not load. Use the Original QR and enter the amount manually.';
  }
  $('paymentDone').onclick = () => {
    const confirmation = `${whatsappMessage}\n\nI have completed the UPI payment. I am sending the screenshot for verification.`;
    window.open(`https://api.whatsapp.com/send?phone=918075524213&text=${encodeURIComponent(confirmation)}`, '_blank', 'noopener');
  };
  $('upgradePanel').hidden = true;
  $('upgradeToggle').setAttribute('aria-expanded', 'false');
  openDialog($('paymentDialog'));
}

$('amountQrTab').onclick = () => showQrTab('amount');
$('originalQrTab').onclick = () => showQrTab('original');
function showQrTab(type) {
  const amountActive = type === 'amount';
  $('amountQrPanel').hidden = !amountActive;
  $('originalQrPanel').hidden = amountActive;
  $('amountQrTab').classList.toggle('active', amountActive);
  $('originalQrTab').classList.toggle('active', !amountActive);
  $('amountQrTab').setAttribute('aria-selected', String(amountActive));
  $('originalQrTab').setAttribute('aria-selected', String(!amountActive));
}

$('paymentClose').onclick = () => closeDialog($('paymentDialog'));
$('paymentDialog').onclick = (event) => {
  if (event.target === $('paymentDialog')) closeDialog($('paymentDialog'));
};
$('logout').onclick = () => signOut(auth);
document.querySelectorAll('[data-close-app]').forEach((button) => {
  button.onclick = () => closeDialog(button.closest('dialog'));
});
document.querySelector('[data-close-auth]').onclick = () => {
  closeDialog($('auth'));
  setAuthMode(false);
};
$('copyUpi').onclick = async () => {
  try {
    await navigator.clipboard.writeText('tonyfxsm01@upi');
    $('copyUpi').textContent = 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('paymentUpi'));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    say('UPI ID selected. Copy it manually.');
  }
  setTimeout(() => { $('copyUpi').textContent = 'Copy'; }, 1600);
};

/* Admin panel */
async function loadAdmin() {
  isAdmin = true;
  $('aDate').value = ymd(new Date());
  $('holidays').value = holidays.join(', ');
  users = (await getDocs(collection(db, 'users'))).docs.map((d) => ({ id: d.id, ...d.data() }));
  drawUsers();
  $('memberLogin').textContent = 'Admin';
  $('memberLogin').title = 'Open admin panel';
  $('memberLogin').setAttribute('aria-label', 'Open admin panel');
  $('vipLevels').hidden = true;
  $('admin').hidden = false;
  if ($('auth').open) $('auth').close();
}
const list = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);
$('holidayDate').onchange = () => {
  const date = $('holidayDate').value;
  if (!date) return;
  const dates = list($('holidays').value);
  if (dates.includes(date)) return say('That holiday date is already in the list.');
  $('holidays').value = [...dates, date].join(', ');
  $('holidayDate').value = '';
  say('Date added. Save holidays to apply.');
};
const parseLevels = (text) => text.split(/[,\r\n]+/).map((value) => value.trim()).filter(Boolean).map((value) => {
  const match = value.trim().match(/^(?:\*\*)?\s*(Level\s+\d+\s*:)?\s*(-?\d+(?:\.\d+)?)\s*(?:\*\*)?\s*$/i);
  if (!match) return null;
  const label = match[1] ? match[1].replace(/\s*:\s*$/, ': ') : '';
  return `${label}${match[2]}`;
});

$('aImage').onchange = () => {
  const file = $('aImage').files[0];
  $('imagePreview').hidden = !file;
  if (!file) {
    $('imagePreview').removeAttribute('src');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    $('imagePreview').src = reader.result;
    $('imagePreview').hidden = false;
  };
  reader.readAsDataURL(file);
};

$('levelsForm').onsubmit = (e) => {
  e.preventDefault();
  const levels = parseLevels($('aLevels').value);
  const image = $('aImage').files[0];
  if (!levels.length && !image) return say('Add levels, an image, or both.');
  if (levels.some((level) => !level)) return say('Use one level per line, like Level 1: 25674.75.');
  if (image && (!image.type.startsWith('image/') || image.size > 5 * 1024 * 1024)) {
    return say('Choose an image smaller than 5 MB.');
  }
  run(async () => {
    let imageUrl = '';
    if (image) {
      const safeName = image.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const imageRef = ref(storage, `levels/${$('aDate').value}-${Date.now()}-${safeName}`);
      await uploadBytes(imageRef, image);
      imageUrl = await getDownloadURL(imageRef);
    }
    await setDoc(doc(db, 'levels', 'latest'), {
      date: $('aDate').value,
      levels,
      note: $('aNote').value.trim(),
      ...(imageUrl ? { imageUrl } : {}),
    });
  }, 'Levels published.');
};
$('holidayForm').onsubmit = (e) => {
  e.preventDefault();
  const dates = list($('holidays').value);
  if (!dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) return say('Use dates like 2027-01-26.');
  run(async () => { await setDoc(doc(db, 'config', 'app'), { holidays: dates }); holidays = dates; drawUsers(); }, 'Holidays saved.');
};

function drawUsers() {
  const term = $('find').value.toLowerCase();
  $('users').replaceChildren(...users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(term)).map((u) => {
    const li = document.createElement('li'), info = document.createElement('span'), row = document.createElement('div');
    const active = u.expiresAt && u.expiresAt.toMillis() > Date.now();
    info.textContent = `${u.name || '(no name)'} · ${u.email} — ${active ? `${daysLeft(u.expiresOn)} days left` : 'no plan'}`;
    const select = document.createElement('select');
    select.setAttribute('aria-label', active ? `Add paid plan days for ${u.email}` : `Start plan for ${u.email}`);
    for (const [value, label] of [
      [4, active ? 'Add 4 days · Basic' : 'Start 4 days · Basic'],
      [8, active ? 'Add 8 days · Standard' : 'Start 8 days · Standard'],
      [15, active ? 'Add 15 days · Best Value' : 'Start 15 days · Best Value'],
      [0, 'Remove plan'],
    ]) select.add(new Option(label, value));
    const preview = document.createElement('small');
    preview.className = 'admin-plan-preview';
    const updatePreview = () => {
      const n = Number(select.value);
      if (!n) {
        preview.textContent = 'Remove this user’s active plan.';
      } else if (active) {
        const remaining = daysLeft(u.expiresOn);
        preview.textContent = `Existing remaining: ${remaining} trading day${remaining === 1 ? '' : 's'} + ${n} new days = ${remaining + n} trading days total`;
      } else {
        preview.textContent = `Start a new ${n}-day plan from today.`;
      }
    };
    select.onchange = updatePreview;
    updatePreview();
    const button = document.createElement('button');
    button.textContent = active ? 'Verify payment & add' : 'Verify payment & start';
    button.onclick = () => {
      const n = Number(select.value);
      const hasActivePlan = u.expiresAt && u.expiresAt.toMillis() > Date.now();
      if (!confirm(`${n
        ? hasActivePlan
          ? `Verify payment and add ${n} trading days to ${u.email}'s existing ${daysLeft(u.expiresOn)} remaining trading days`
          : `Start a new ${n}-day plan from today for ${u.email}`
        : 'Remove the plan'}?`)) return;
      const expiresOn = n ? (hasActivePlan ? extendedLastDay(n, u.expiresOn) : lastDay(n)) : '';
      const change = { plan: n, expiresOn, expiresAt: n ? Timestamp.fromDate(new Date(`${expiresOn}T23:59:59+05:30`)) : null };
      run(async () => { await updateDoc(doc(db, 'users', u.id), change); Object.assign(u, change); drawUsers(); }, 'Plan updated.');
    };
    row.append(select, button);
    li.append(info, preview, row);
    return li;
  }));
}
$('find').oninput = drawUsers;

$('upgradeToggle').onclick = () => {
  const panel = $('upgradePanel');
  panel.hidden = !panel.hidden;
  $('upgradeToggle').setAttribute('aria-expanded', String(!panel.hidden));
};
$('upgradeClose').onclick = () => {
  $('upgradePanel').hidden = true;
  $('upgradeToggle').setAttribute('aria-expanded', 'false');
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
