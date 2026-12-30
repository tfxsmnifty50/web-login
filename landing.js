const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const root = document.documentElement;

/* Start public pages at the top. Section links work normally after the page is open. */
history.scrollRestoration = 'manual';
window.addEventListener('DOMContentLoaded', () => {
  if (location.hash && location.hash !== '#home') history.replaceState(null, '', location.pathname + location.search);
  window.scrollTo(0, 0);
});

/* Dark / light theme */
$('#themeBtn').onclick = () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
};

/* Mobile menu */
const menu = $('#menu'), menuBtn = $('#menuBtn');
const setMenu = (open) => { menu.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); };
menuBtn.onclick = () => setMenu(!menu.classList.contains('open'));
menu.onclick = () => setMenu(false);

/* Search */
const items = [
  ['Best Value • 15 Trading Days (₹1,299)', '56% OFF — Maximum savings', 'plans'],
  ['Basic • 4 Trading Days (₹499)', '50% OFF', 'plans'],
  ['Standard • 8 Trading Days (₹949)', '52% OFF', 'plans'],
  ['Entry & Exit Signals', 'Blue Line: long entry; Red Line: short entry', 'playbook'],
  ['Stop Loss & Take Profit Rules', 'Red/Blue lines on 1m/5m timeframes', 'playbook'],
  ['Why Choose TONY FX SM?', 'Precision zones, retest discipline, self-reliant trading', 'why'],
  ['Benefits (1:4 R:R)', 'Trends, brokerage costs, strategy integration', 'benefits'],
];
const dialog = $('#search'), q = $('#q'), results = $('#results');
function search() {
  const term = q.value.trim().toLowerCase();
  const found = items.filter(([t, d]) => (t + ' ' + d).toLowerCase().includes(term));
  results.innerHTML = found.map(([t, d, id]) => `<li><a href="#${id}"><b>${t}</b><small>${d}</small></a></li>`).join('')
    || '<li>No matching sections found.</li>';
}
$('#searchBtn').onclick = () => { q.value = ''; search(); dialog.showModal(); q.focus(); };
q.oninput = search;
q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); results.querySelector('a')?.click(); } };
results.onclick = (e) => { if (e.target.closest('a')) dialog.close(); };

/* Setup tabs */
const tabs = $$('[role=tab]');
function showTab(i) {
  tabs.forEach((t, n) => {
    t.setAttribute('aria-selected', n === i);
    $('#panel' + n).hidden = n !== i;
  });
}
tabs.forEach((t, i) => (t.onclick = () => showTab(i)));

/* Trade setup calculator */
const setups = {
  long: {
    ladder: [['TARGET · next Red Line above', 'red'], ['ENTRY · Blue Line retest', 'blue'], ['STOP LOSS · nearest Red Line below', 'red']],
    info: [['Trigger Signal', 'Blue Line Retest (1M / 5M)'], ['Option Selection', 'ATM Call (CE) or Above'],
           ['Stop Loss Rule', 'Nearest Red Line Below Entry'], ['Take Profit Target', 'Next Red Line Above Entry']],
  },
  short: {
    ladder: [['STOP LOSS · nearest Blue Line above', 'blue'], ['ENTRY · Red Line retest', 'red'], ['TARGET · next Blue Line below', 'blue']],
    info: [['Trigger Signal', 'Red Line Retest (1M / 5M)'], ['Option Selection', 'ATM Put (PE) or Above'],
           ['Stop Loss Rule', 'Nearest Blue Line Above Entry'], ['Take Profit Target', 'Next Blue Line Below Entry']],
  },
};
function render(dir) {
  const s = setups[dir];
  s.ladder.forEach(([text, color], i) => { const el = $('#l' + i); el.textContent = text; el.style.setProperty('--c', `var(--${color})`); });
  $('#simOut').innerHTML = s.info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $$('.switch button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.dir === dir));
}
$$('.switch button').forEach((b) => (b.onclick = () => render(b.dataset.dir)));
render('long');

/* Scroll reveal, counters, active menu link */
if ('IntersectionObserver' in window) {
  root.classList.add('js');
  const reveal = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
  }), { threshold: 0.1 });
  $$('.reveal').forEach((el) => reveal.observe(el));

  const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) $$('nav a').forEach((a) => a.classList.toggle('on', a.hash === '#' + e.target.id));
  }), { rootMargin: '-40% 0px -55% 0px' });
  $$('main section[id]').forEach((s) => spy.observe(s));
}
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  $$('[data-count]').forEach((el) => {
    const end = +el.dataset.count, start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / 1200, 1);
      el.textContent = Math.round(end * p) + el.dataset.suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

