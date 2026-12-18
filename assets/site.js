(() => {
'use strict';
const DATA = JSON.parse(document.getElementById('siteData').textContent);
const ICONS = JSON.parse(document.getElementById('siteIcons').textContent);
const rental = DATA.rental, repairData = DATA.repair, pts = DATA.points;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const icon = (n, c = '') => (ICONS[n] || '').replace('<svg', `<svg class="i ${c}" aria-hidden="true" focusable="false"`);
const money = n => n.toLocaleString('ru-RU') + '\u00A0₽';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const canHover = matchMedia('(hover: hover) and (pointer: fine)');

try {

/* Labels */
const PERIODS = ['Будни', 'Выходной', 'Пт–Вс', 'Неделя', 'Сезон'];
const PERIOD_OPTS = ['Сутки (будни)', 'Сутки (выходной)', 'Пт–Вс', 'Неделя', 'Сезон'];
const UNITS = ['за сутки в будни', 'за сутки в выходной', 'за пятницу–воскресенье', 'за неделю', 'за сезон'];
const RENT_ICONS = DATA.rentIcons;
const FULL_KIT = 0;
const SVC_GROUPS = DATA.groups;
const DEPOSIT = DATA.deposit; // same order as rental
const PERIOD_SHORT = ['Будни', 'Выходной', 'Пт–Вс', 'Неделя', 'Сезон'];
const GEAR = DATA.gear;
const POPULAR = DATA.popular;
// Yandex map: exact point when coordinates are set, otherwise address search
const mapQuery = p => p.lat && p.lon ? `ll=${p.lon},${p.lat}&z=16&pt=${p.lon},${p.lat},pm2rdl` : `text=${encodeURIComponent(DATA.city + ', ' + p.address)}&z=16`;

/* ---------- Animated numbers ---------- */
function tween(el, to, fmt = money, prefix = '') {
  const from = el._v ?? to;
  el._v = to;
  if (reduce.matches || from === to) { el.textContent = prefix + fmt(to); return; }
  const t0 = performance.now(), dur = 520;
  cancelAnimationFrame(el._raf);
  const step = t => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = prefix + fmt(Math.round(from + (to - from) * e));
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/* ---------- Segmented controls with sliding pill ---------- */
function initSeg(seg, onPick) {
  const pill = document.createElement('span');
  pill.className = 'seg-pill';
  pill.setAttribute('aria-hidden', 'true');
  seg.prepend(pill);
  const place = () => {
    const b = seg.querySelector('[aria-pressed="true"]');
    if (!b) return;
    pill.style.width = b.offsetWidth + 'px';
    pill.style.height = b.offsetHeight + 'px';
    pill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  };
  seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !seg.contains(b)) return;
    seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    place();
    if (seg.scrollWidth > seg.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce.matches ? 'auto' : 'smooth' });
    onPick(b);
  });
  seg._place = place;
  seg._set = sel => { const b = seg.querySelector(sel); if (b) { seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); place(); } };
  requestAnimationFrame(place);
  new ResizeObserver(place).observe(seg);
  return seg;
}

/* ---------- State ---------- */
let period = 0;     // shared rental period
let m = 0;          // calculator mode: 0 rent, 1 repair
let touched = false; // user changed the basket
let people = 1;      // how many people rent: new rental positions start with this quantity
const pristine = [true, true]; // basket still holds only the starter row
const baskets = [[{ item: 0, qty: 1 }], [{ item: 0, qty: 1 }]];

/* ---------- Rental bento ---------- */
const periodSeg = $('#periodSeg');
periodSeg.innerHTML = PERIODS.map((p, i) => `<button type="button" data-p="${i}" aria-pressed="${i === 0}">${p}</button>`).join('');
$('#period').innerHTML = PERIOD_OPTS.map(p => `<option>${p}</option>`).join('');

function buildBento() {
  const tiles = rental.map((r, i) => {
    const feature = i === FULL_KIT;
    return `<article class="tile reveal${feature ? ' feature' : ''}" style="--d:${i % 4}">
      ${feature ? '<span class="sign" aria-hidden="true"></span>' : ''}
      <div class="tile-ic">${icon(RENT_ICONS[i])}</div>
      <h3>${esc(r[0])}</h3>
      ${feature && DATA.featureDesc ? `<p class="desc">${esc(DATA.featureDesc)}</p>` : ''}
      <div class="price num" data-rent="${i}">${money(r[1])}</div>
      <div class="unit" data-unit>${UNITS[0]}</div>
      <button type="button" class="add" data-add-rent="${i}" aria-label="Добавить «${esc(r[0])}» в расчёт">${icon('plus')}</button>
    </article>`;
  });
  const pass = DATA.pass;
  if (pass && pass.enabled) tiles.push(`<article class="tile pass reveal">
      <div class="pass-copy"><h3>${esc(pass.title)}</h3><p>${esc(pass.text)}</p></div>
      <div class="pass-side"><div class="price num">${money(+pass.price)}</div><a class="btn btn-y" href="#points">Найти точку ${icon('arrow-up-right', 'i-arrow')}</a></div>
    </article>`);
  $('#bento').innerHTML = tiles.join('');
}
function renderRentPrices() {
  $$('[data-rent]').forEach(el => tween(el, rental[+el.dataset.rent][period + 1]));
  $$('[data-unit]').forEach(el => el.textContent = UNITS[period]);
}
/* ---------- Gear ---------- */
let gearSel = 0;
function buildGearTabs() {
  $('#gearTabs').innerHTML = GEAR.map((g, i) => {
    const min = Math.min(...g.rows.map(([k]) => rental[k][1]));
    return `<button type="button" class="gear-tab" role="tab" id="gtab-${i}" data-gear="${i}" aria-controls="gearPanel" aria-selected="${i === gearSel}" tabindex="${i === gearSel ? 0 : -1}">${icon(g.ic)}<span>${esc(g.name)}</span><small>от ${money(min)}</small></button>`;
  }).join('');
}
function renderGear(animate) {
  const g = GEAR[gearSel], panel = $('#gearPanel');
  const min = Math.min(...g.rows.map(([k]) => rental[k][1]));
  panel.setAttribute('aria-labelledby', 'gtab-' + gearSel);
  panel.innerHTML = `<div class="gear-inner"><div class="gear-copy">
      <h3>${esc(g.name)}</h3><p>${esc(g.text)}</p>
      <div class="gear-tags">${g.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
      ${g.rows.map(([k, label]) => `<div class="gear-row">
        <div class="gear-row-head"><div><b>${esc(label)}</b><span>залог ${money(DEPOSIT[k])}</span></div>
          <button type="button" class="add" data-add-rent="${k}" aria-label="Добавить «${esc(rental[k][0])}» в расчёт">${icon('plus')}</button></div>
        <div class="gprices">${PERIOD_SHORT.map((p, j) => `<div class="${j === period ? 'cur' : ''}"><span>${p}</span><b>${money(rental[k][j + 1])}</b></div>`).join('')}</div>
      </div>`).join('')}
      <div class="gear-acts">
        <button type="button" class="btn btn-y" data-add-rent="${g.rows[g.rows.length - 1][0]}">${icon('plus')} В расчёт</button>
        ${g.fit !== null && g.fit !== undefined ? `<button type="button" class="btn btn-ghost" data-fit="${g.fit}">${icon('ruler')} Подобрать ростовку</button>` : `<a class="btn btn-ghost" href="#points">${icon('map-pin')} Найти точку</a>`}
      </div>
    </div>
    <div class="gear-art" aria-hidden="true"><div class="gear-sign">${icon(g.ic)}</div><div><em class="num">от ${money(min)}</em><small>за сутки в будни</small></div></div></div>`;
  if (animate && !reduce.matches) { panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap'); }
}
function selectGear(i, focus) {
  gearSel = (i + GEAR.length) % GEAR.length;
  $$('.gear-tab').forEach((t, k) => { t.setAttribute('aria-selected', String(k === gearSel)); t.tabIndex = k === gearSel ? 0 : -1; });
  const tab = $('#gtab-' + gearSel);
  if (focus) tab.focus();
  const strip = $('#gearTabs');
  if (strip.scrollWidth > strip.clientWidth) tab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce.matches ? 'auto' : 'smooth' });
  renderGear(true);
}
$('#gearTabs')?.addEventListener('click', e => { const t = e.target.closest('.gear-tab'); if (t) selectGear(+t.dataset.gear); });
$('#gearTabs')?.addEventListener('keydown', e => {
  const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (k) { e.preventDefault(); selectGear(gearSel + k, true); }
  else if (e.key === 'Home') { e.preventDefault(); selectGear(0, true); }
  else if (e.key === 'End') { e.preventDefault(); selectGear(GEAR.length - 1, true); }
});
$('#gearPanel')?.addEventListener('click', e => {
  const f = e.target.closest('[data-fit]');
  if (!f) return;
  const v = +f.dataset.fit;
  if (!$('#fit')) return;
  sport = v;
  $('#sportSeg')._set(`[data-sport="${v}"]`);
  fit();
  $('#fit').scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
});

function setPeriod(p, from) {
  period = p;
  if (from !== 'seg') periodSeg._set(`[data-p="${p}"]`);
  if (from !== 'select') $('#period').selectedIndex = p;
  renderRentPrices();
  $$('#gearPanel .gprices').forEach(g => [...g.children].forEach((c, j) => c.classList.toggle('cur', j === p)));
  calc();
}

/* ---------- Service explorer ---------- */
let svcGroup = 0, svcQuery = '', svcPack = null;
function buildChips() {
  $('#svcChips').innerHTML = `<button type="button" class="chip" data-g="-1" aria-pressed="false">Все<small>${repairData.length}</small></button>` +
    SVC_GROUPS.map((g, i) => `<button type="button" class="chip" data-g="${i}" aria-pressed="${i === svcGroup}">${esc(g.name)}<small>${g.idx.length}</small></button>`).join('');
}
function hl(text, q) {
  const i = q ? text.toLowerCase().replace(/ё/g, 'е').indexOf(q) : -1;
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function renderSvc() {
  const q = svcQuery.trim().toLowerCase().replace(/ё/g, 'е');
  const norm = s => s.toLowerCase().replace(/ё/g, 'е');
  const only = svcPack && !q ? new Set(svcPack.idx) : null;
  let html = only ? `<div class="pack-filter"><span>Услуги для задачи «${esc(svcPack.title)}»</span><button type="button" id="packReset">Весь прайс</button></div>` : '', found = 0;
  SVC_GROUPS.forEach((g, gi) => {
    if (!only && svcGroup >= 0 && svcGroup !== gi && !q) return;
    const rows = g.idx.filter(i => only ? only.has(i) : (!q || norm(repairData[i][0]).includes(q) || norm(g.name).includes(q)));
    if (!rows.length) return;
    found += rows.length;
    html += `<div class="grp"><h4>${esc(g.name)}${g.tag ? ` <em>${esc(g.tag)}</em>` : ''}</h4>` + rows.map(i => {
      const r = repairData[i], name = r[0];
      const shown = hl(name, q);
      return `<div class="row"><span>${shown}</span><b>${r[2] ? 'от ' : ''}${money(r[1])}</b><button type="button" class="add" data-add-svc="${i}" aria-label="Добавить «${esc(name)}» в расчёт">${icon('plus')}</button></div>`;
    }).join('') + '</div>';
  });
  $('#svcList').innerHTML = found ? html : `<div class="empty"><b>Ничего не нашли</b>Попробуйте «заточка», «парафин» или «крепления».</div>`;
}
function buildPopular() {
  $('#popular').innerHTML = POPULAR.map((p, k) => `<button type="button" class="pop reveal" style="--d:${k}" data-add-svc="${p.i}" aria-label="${esc(p.label)}, ${esc(p.sub)}: ${money(repairData[p.i][1])}. Добавить в расчёт">
      <span class="ic">${icon(p.ic)}</span><span style="text-align:left"><b>${esc(p.label)}</b><span>${esc(p.sub)}</span></span><em class="num">${money(repairData[p.i][1])}</em></button>`).join('');
}

/* ---------- Calculator ---------- */
const modeSeg = $('#modeSeg');
function setMode(v) {
  m = v;
  modeSeg._set(`[data-mode="${v}"]`);
  $('#periodbox').hidden = !!v;
  $('#peoplebox').hidden = !!v;
  $('#itemsLbl').textContent = v ? 'Работы' : 'Снаряжение и аксессуары';
  syncPoints();
  renderBasket();
}
function renderBasket() {
  const data = m ? repairData : rental;
  const box = $('#choices');
  if (!baskets[m].length) {
    box.innerHTML = `<div class="calc-empty">Пока пусто. Добавьте позицию ниже или нажмите «+» у тарифа выше.</div>`;
  } else {
    box.innerHTML = baskets[m].map((row, i) => `<div class="choice">
      <div class="select"><label class="sr-only" for="choice-${i}">Позиция ${i + 1}</label><select id="choice-${i}" data-i="${i}">${data.map((x, j) => `<option value="${j}"${j === row.item ? ' selected' : ''}>${esc(m ? x[0] + (x[2] ? ' (от)' : '') : x[0])}</option>`).join('')}</select>${icon('caret-down')}</div>
      <div class="choice-bottom">
        <div class="stepper"><button type="button" data-act="dec" data-i="${i}" aria-label="Уменьшить количество">${icon('minus')}</button><output id="qty-${i}" aria-live="polite">${row.qty}</output><button type="button" data-act="inc" data-i="${i}" aria-label="Увеличить количество">${icon('plus')}</button></div>
        <div class="acts"><b id="subtotal-${i}"></b><button type="button" class="del" data-act="del" data-i="${i}" aria-label="Удалить позицию ${i + 1}">${icon('x')}</button></div>
      </div></div>`).join('');
  }
  calc();
}
function calc() {
  let sum = 0, from = false;
  const data = m ? repairData : rental;
  baskets[m].forEach((row, i) => {
    const x = data[row.item], n = x[m ? 1 : 1 + period] * row.qty, f = !!m && !!x[2];
    sum += n; from = from || f;
    const q = $('#qty-' + i), s = $('#subtotal-' + i);
    if (q) q.textContent = row.qty;
    if (s) s.textContent = (f ? 'от ' : '') + money(n);
  });
  const est = estimate();
  $('#sumLines').innerHTML = est.lines.map(l => `<div><span>${esc(l.name)} × ${l.qty}</span><b>${l.from ? 'от ' : ''}${money(l.sum)}</b></div>`).join('')
    + (est.discount ? `<div class="pr"><span>${esc(est.promo)}</span><b>−${money(est.discount)}</b></div>` : '')
    || '<div class="none"><span>Пока пусто</span></div>';
  $('#depLine').hidden = !est.deposit;
  $('#depSum').textContent = money(est.deposit);
  sum = est.total;
  const tb = $('#total');
  tween(tb, sum, money, from ? 'от ' : '');
  const box = $('#totalBox');
  box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
  $('#calcNote').textContent = m ? 'Предварительный расчёт. Комплекс и отдельные работы могут дублироваться; итог согласует мастер.' : 'Предварительный расчёт. Наличие размеров подтвердит точка.';
  // promo hint (rental only)
  let hint = '';
  if (!m && DATA.promoHints) {
    const kits = baskets[0].filter(r => r.item === FULL_KIT).reduce((a, r) => a + r.qty, 0);
    if (kits >= 3 && period <= 2) hint = kits >= 4 ? 'Подходит под акцию «3 + 1»: четвёртый полный комплект бесплатно.' : 'Добавьте четвёртый полный комплект: по акции «3 + 1» он бесплатный.';
    else if (kits >= 2) hint = 'Подходит под акцию «Катайся вдвоём»: каждому аксессуар в подарок на тот же срок.';
    if (hint && !pointPromo()) hint = 'В выбранной точке акции не действуют.';
    else if (hint && DATA.promoWhere) hint += ' ' + DATA.promoWhere;
  }
  const ph = $('#promoHint');
  if (ph.dataset.t !== hint) { ph.dataset.t = hint; ph.innerHTML = hint ? `<div class="promo-hint">${icon('gift')}<span>${hint}</span></div>` : ''; }
  const count = [0, 1].reduce((sum, m) => sum + (pristine[m] ? 0 : baskets[m].reduce((a, r) => a + r.qty, 0)), 0);
  $('#mbCount').textContent = touched && count ? count : '';
  syncAdds();
  if (!count) $('#toast').classList.remove('show');
}
/* a minus next to every plus and a counter on it, for positions already in the estimate */
function qtyOf(mode, item) { return pristine[mode] ? 0 : baskets[mode].filter(r => r.item === item).reduce((a, r) => a + r.qty, 0); }
function syncAdds() {
  $$('button.add[data-add-rent],button.add[data-add-svc]').forEach(b => {
    const mode = b.dataset.addSvc !== undefined ? 1 : 0, item = +(mode ? b.dataset.addSvc : b.dataset.addRent), n = qtyOf(mode, item);
    let sub = b.previousElementSibling;
    if (!sub || !sub.classList.contains('sub')) sub = null;
    if (n && !sub) {
      sub = document.createElement('button');
      sub.type = 'button'; sub.className = 'add sub'; sub.dataset.subMode = mode; sub.dataset.subItem = item;
      sub.setAttribute('aria-label', 'Убрать из расчёта'); sub.innerHTML = icon('minus');
      b.before(sub);
    } else if (!n && sub) sub.remove();
    if (n) { if (b.dataset.n !== String(n)) b.dataset.n = n; } else if (b.dataset.n) b.removeAttribute('data-n');
    b.parentElement.classList.toggle('has-sub', !!n);
  });
}
function removeFrom(mode, item) {
  if (pristine[mode]) return;
  const b = baskets[mode], i = b.findIndex(r => r.item === item);
  if (i < 0) return;
  if (--b[i].qty < 1) b.splice(i, 1);
  if (m === mode) renderBasket(); else calc();
}
new MutationObserver(() => syncAdds()).observe(document.body, { childList: true, subtree: true });
/* The same arithmetic as estimate() in app/leads.php: the server recounts a request by itself. */
function pointPromo() { const o = $('#leadPoint')?.selectedOptions[0]; return !o || !o.value || o.dataset.promo === '1'; }
function estimate() {
  const data = m ? repairData : rental, lines = [];
  let sum = 0, deposit = 0, from = false, kits = 0;
  baskets[m].forEach(r => {
    const x = data[r.item], n = x[m ? 1 : 1 + period] * r.qty, f = !!m && !!x[2];
    lines.push({ name: x[0], qty: r.qty, sum: n, from: f });
    sum += n; from = from || f;
    if (!m) { deposit += (DEPOSIT[r.item] || 0) * r.qty; if (r.item === FULL_KIT) kits += r.qty; }
  });
  let discount = 0, promo = '';
  if (!m && DATA.promoHints && pointPromo() && kits >= 4 && period <= 2) {
    const free = Math.floor(kits / 4);
    discount = free * rental[FULL_KIT][1 + period];
    promo = 'Акция «3 + 1»: ' + (free > 1 ? free + ' комплекта бесплатно' : 'четвёртый комплект бесплатно');
  }
  return { lines, sum, discount, total: sum - discount, deposit, from, promo };
}
function setPeople(n) {
  n = Math.max(1, Math.min(99, n));
  if (n === people) return;
  // positions taken «one per person» follow the number of people
  baskets[0].forEach(r => { if (r.qty === people) r.qty = n; });
  people = n; touched = true; pristine[0] = false;
  $('#people').textContent = n;
  if (m === 0) renderBasket();
}
$('#peopleDec').addEventListener('click', () => setPeople(people - 1));
$('#peopleInc').addEventListener('click', () => setPeople(people + 1));

/* ---------- Request form ---------- */
function syncPoints() {
  const sel = $('#leadPoint'); if (!sel) return;
  [...sel.options].forEach(o => { if (o.value) { o.hidden = o.disabled = !!m && o.dataset.svc !== '1'; } });
  if (sel.selectedOptions[0]?.disabled) sel.value = '';
  $('#pointLbl').textContent = m ? 'Куда принесёте' : 'Где заберёте';
}
const leadForm = $('#leadForm');
if (leadForm) {
  const showErr = errs => $$('[data-err]', leadForm).forEach(e => { e.textContent = errs[e.dataset.err] || ''; });
  const msg = (text, ok) => { const b = $('#leadMsg'); b.textContent = text; b.className = 'lead-msg' + (text ? ok ? ' ok' : ' err' : ''); };
  $('#leadPoint').addEventListener('change', () => calc());
  leadForm.addEventListener('input', () => msg(''));
  leadForm.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#leadSend'), errs = {};
    if (!baskets[m].length) { msg('Добавьте в расчёт хотя бы одну позицию.'); return; }
    if (!$('#leadPoint').value) errs.point = m ? 'Выберите мастерскую.' : 'Выберите точку.';
    if (!$('#leadName').value.trim()) errs.name = 'Напишите, как к вам обращаться.';
    if ($('#leadPhone').value.replace(/\D/g, '').length < 10) errs.phone = 'Укажите телефон с кодом, например +7 911 000-00-00.';
    if (!$('#leadConsent').checked) errs.consent = 'Нужно согласие на обработку данных.';
    showErr(errs);
    if (Object.keys(errs).length) { msg('Проверьте поля заявки.'); leadForm.querySelector('.ferr:not(:empty)')?.closest('.field,form')?.querySelector('input,select')?.focus(); return; }
    // a static demo copy has no server behind it
    if ('static' in document.documentElement.dataset) { msg('Это демонстрационная версия: заявка заполнена верно, но никуда не отправляется.', true); return; }
    btn.disabled = true; msg('Отправляем…', true);
    try {
      const r = await fetch('./?do=lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        mode: m, period, people, point: $('#leadPoint').value, items: baskets[m].map(r => [r.item, r.qty]),
        name: $('#leadName').value, phone: $('#leadPhone').value, comment: $('#leadComment').value, consent: true, site: $('#leadSite').value }) });
      const j = await r.json();
      if (j.ok) {
        msg(`Заявка № ${j.id || ''} принята, точка «${j.point || ''}». Сотрудник свяжется с вами, чтобы подтвердить наличие. Телефон точки: ${j.phone || ''}`, true);
        btn.hidden = true;
      } else { showErr(j.errors || {}); msg(j.error || 'Не получилось отправить. Позвоните в точку.'); btn.disabled = false; }
    } catch { msg('Нет связи с сайтом. Попробуйте ещё раз или позвоните в точку.'); btn.disabled = false; }
  });
  // a changed estimate can be sent again
  new MutationObserver(() => { const b = $('#leadSend'); if (b.hidden) { b.hidden = false; b.disabled = false; msg(''); } }).observe($('#sumLines'), { childList: true, subtree: true, characterData: true });
}

function addTo(mode, item) {
  touched = true;
  if (pristine[mode]) { baskets[mode] = [{ item, qty: 1 }]; pristine[mode] = false; }
  else {
    const b = baskets[mode], ex = b.find(r => r.item === item);
    if (ex) ex.qty = Math.min(99, ex.qty + 1); else b.push({ item, qty: mode ? 1 : people });
  }
  if (m !== mode) setMode(mode); else renderBasket();
  const name = mode ? repairData[item][0] : rental[item][0];
  toast(`В расчёте: ${name}`);
}

$('#choices').addEventListener('change', e => {
  const s = e.target.closest('select[data-i]');
  if (s) { pristine[m] = false; touched = true; baskets[m][+s.dataset.i].item = +s.value; calc(); }
});
$('#choices').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  touched = true; pristine[m] = false;
  const i = +b.dataset.i, row = baskets[m][i];
  if (b.dataset.act === 'del') { baskets[m].splice(i, 1); renderBasket(); return; }
  row.qty = Math.max(1, Math.min(99, row.qty + (b.dataset.act === 'inc' ? 1 : -1)));
  calc();
});
$('#addItem').addEventListener('click', () => {
  touched = true; pristine[m] = false;
  baskets[m].push({ item: 0, qty: m ? 1 : people });
  renderBasket();
  const last = $('#choices').lastElementChild;
  if (last) last.querySelector('select')?.focus({ preventScroll: true });
});
$('#period').addEventListener('change', e => setPeriod(e.target.selectedIndex, 'select'));
$('#copyCalc').addEventListener('click', async () => {
  const data = m ? repairData : rental;
  if (!baskets[m].length) { toast('Сначала добавьте позицию', false); return; }
  const lines = [`DOSOK.NET · ${m ? 'Ремонт' : 'Прокат, ' + PERIOD_OPTS[period].toLowerCase()}`];
  const est = estimate();
  est.lines.forEach(l => lines.push(`${l.name} × ${l.qty}: ${l.from ? 'от ' : ''}${money(l.sum)}`));
  if (est.discount) lines.push(`${est.promo}: −${money(est.discount)}`);
  lines.push('Итого: ' + (est.from ? 'от ' : '') + money(est.total));
  if (est.deposit) lines.push('Залог: ' + money(est.deposit));
  const text = lines.join('\n');
  try { await navigator.clipboard.writeText(text); toast('Расчёт скопирован', false); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); try { document.execCommand('copy'); toast('Расчёт скопирован', false); } catch { toast('Не удалось скопировать', false); } t.remove(); }
});

document.addEventListener('click', e => {
  const x = e.target.closest('[data-sub-item]');
  if (x) { removeFrom(+x.dataset.subMode, +x.dataset.subItem); return; }
  const r = e.target.closest('[data-add-rent]');
  if (r) { addTo(0, +r.dataset.addRent); bounce(r); return; }
  const s = e.target.closest('[data-add-svc]');
  if (s) { addTo(1, +s.dataset.addSvc); bounce(s); }
});
function bounce(el) { if (reduce.matches) return; el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.9)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' }); }

/* ---------- Toast ---------- */
let toastT;
function toast(text, withLink = true) {
  const t = $('#toast');
  $('#toastText').textContent = text;
  $('#toastLink').hidden = !withLink;
  t.classList.add('show');
  clearTimeout(toastT);
  // on a computer the pill with the link to the estimate stays until the visitor reaches the calculator
  if (withLink && !calcSeen && matchMedia('(min-width:768px)').matches) return;
  toastT = setTimeout(() => t.classList.remove('show'), 2800);
}
let calcSeen = false;
new IntersectionObserver(([e]) => { calcSeen = e.isIntersecting; if (calcSeen && !$('#toastLink').hidden) $('#toast').classList.remove('show'); }, { threshold: .25 }).observe($('#calc'));
$('#toastLink').addEventListener('click', () => $('#toast').classList.remove('show'));

/* ---------- Back to top: shows once the first screen is behind ---------- */
new IntersectionObserver(([e]) => $('#toTop').classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0)).observe($('#tasks') || $('#top'));

/* ---------- Fit helper ---------- */
let sport = 0, lvl = 0;
// Orientation ranges relative to height, cm: [from, to]
const FIT = [
  [[-20, -15], [-17, -10], [-15, -5]],   // snowboard
  [[-15, -10], [-10, -5], [-5, 5]]       // skis
];
function setRangeFill(inp) { inp.style.setProperty('--p', ((inp.value - inp.min) / (inp.max - inp.min) * 100) + '%'); }
function fit() {
  if (!$('#fit')) return;
  const h = +$('#height').value, w = +$('#weight').value;
  $('#hOut').innerHTML = `${h}<small>см</small>`;
  $('#wOut').innerHTML = `${w}<small>кг</small>`;
  const res = $('#fitRes');
  $('#capGear').textContent = sport ? 'лыжи' : 'доска';
  if (h < 80 || h > 230 || w < 15 || w > 200) { res.innerHTML = '<p class="fit-warn">Проверьте рост и вес.</p>'; return; }
  const [a, b] = FIT[sport][lvl], lo = h + a, hi = h + b;
  const max = 240;
  $('#barYou').style.height = (h / max * 100) + '%';
  const gear = $('#barGear');
  gear.style.height = (hi / max * 100) + '%';
  gear.style.setProperty('--lo', (lo / hi * 100).toFixed(1));
  gear.style.setProperty('--band', ((hi - lo) / hi * 100).toFixed(1));
  const type = lvl === 0 ? 'Мягкий сноуборд или учебные лыжи для спокойного катания.' : 'Универсальный комплект с жёсткостью под ваш стиль.';
  res.innerHTML = `<div class="what">Ориентир по длине ${sport ? 'лыж' : 'доски'}</div>
    <div class="big num">${lo}–${hi}<small>см</small></div>
    <p>Рост ${h} см, вес ${w} кг. ${type}</p>
    <p style="color:var(--muted);font-size:13.5px">Ростовку и допустимый вес нужно сверить с таблицей конкретной модели у специалиста.</p>`;
}
['height', 'weight'].forEach(id => { const el = $('#' + id); if (!el) return; setRangeFill(el); el.addEventListener('input', () => { setRangeFill(el); fit(); }); });

/* ---------- Points ---------- */
let svcOnly = false, openOnly = false, selected = 0;
const mskNow = () => {
  const p = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = t => +p.find(x => x.type === t).value;
  return g('hour') * 60 + g('minute');
};
const hhmm = t => t.includes(':') ? t : t + ':00';
function status(p) {
  const now = mskNow(), open = now >= p.open && now < p.close;
  return { open, text: open ? `Открыто до ${hhmm(p.closeText)}` : `Закрыто, откроется в ${hhmm(p.openText)}` };
}
const tel = s => s.replace(/[^+0-9]/g, '');
function renderPoints() {
  const list = pts.map((p, i) => ({ p, i })).filter(({ p }) => (!svcOnly || p.service) && (!openOnly || status(p).open));
  if (!list.length) {
    const first = pts.filter(p => !svcOnly || p.service).sort((a, b) => a.open - b.open)[0];
    $('#plist').innerHTML = `<div class="panel empty"><b>Сейчас все точки закрыты</b>${first ? `Обычно открываемся в ${hhmm(first.openText)} по московскому времени.` : ''}</div>`;
    return;
  }
  if (!list.some(x => x.i === selected)) selected = list[0].i;
  $('#plist').innerHTML = list.map(({ p, i }, k) => {
    const st = status(p), x = (svcOnly && p.extService) || p.extRent, ext = x ? ' ' + x : '';
    return `<article class="pt${i === selected ? ' selected' : ''}" data-idx="${i}" style="--i:${k}" tabindex="0" aria-label="${esc(p.name)}, ${esc(p.address)}. Показать на карте">
      <div class="pt-top"><div><h3>${esc(p.name)}</h3><div class="addr">${esc(p.address)}</div></div><span class="badge ${st.open ? 'open' : 'closed'}">${st.text}</span></div>
      <div class="pt-meta"><span>${icon('clock')} с ${esc(p.openText)} до ${esc(p.closeText)}</span><a href="tel:${tel(p.phone)}">${icon('phone')} ${esc(p.phone)}${esc(ext)}</a></div>
      <div class="pt-tags"><span>Прокат</span>${p.service ? '<span>Сервис</span>' : ''}${p.tags.map(t => `<span>${esc(t)}</span>`).join('')}${p.promo ? '<span class="y">Акции</span>' : ''}</div>
      <div class="pt-acts"><button type="button" data-show="${i}">${icon('map-pin')} На карте</button><a href="https://yandex.ru/maps/?${esc(mapQuery(p))}" target="_blank" rel="noopener">${icon('navigation-arrow')} Маршрут</a></div>
    </article>`;
  }).join('');
}
let mapReady = false;
// inside a sandboxed frame (published link) other sites can't be embedded: show a card with a maps link instead
const embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
if (embedded) { $('.mapbox').classList.add('no-map'); $('#mapAlt').hidden = false; }
function show(i, scroll) {
  selected = i;
  $$('.pt').forEach(p => p.classList.toggle('selected', +p.dataset.idx === i));
  const p = pts[i];
  if (!p) return;
  $('#mapName').innerHTML = `<b>${esc(p.name)}</b> · ${esc(p.address)}`;
  $('#mapAltName').innerHTML = `<b>${esc(p.name)}</b>${esc(p.address)}`;
  $('#mapAltLink').href = 'https://yandex.ru/maps/?' + mapQuery(p);
  if (mapReady && !embedded) $('#map').src = 'https://yandex.ru/map-widget/v1/?' + mapQuery(p);
  if (scroll && innerWidth < 1024) $('.mapbox').scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'center' });
}
$('#plist').addEventListener('click', e => {
  if (e.target.closest('a')) return;
  const b = e.target.closest('[data-show]');
  const card = e.target.closest('.pt');
  if (card) show(+card.dataset.idx, !!b);
});
$('#plist').addEventListener('keydown', e => {
  const card = e.target.closest('.pt');
  if (card && e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(+card.dataset.idx, true); }
});
$('#openNow').addEventListener('change', e => { openOnly = e.target.checked; renderPoints(); show(selected); });
setInterval(() => {
  if (openOnly) { renderPoints(); return; }
  $$('.pt').forEach(card => {
    const st = status(pts[+card.dataset.idx]), b = card.querySelector('.badge');
    b.className = 'badge ' + (st.open ? 'open' : 'closed'); b.textContent = st.text;
  });
}, 60000);
new IntersectionObserver((en, o) => { if (en[0].isIntersecting) { mapReady = true; show(selected); o.disconnect(); } }, { rootMargin: '600px' }).observe($('#points'));

/* ---------- Header, nav, sheet ---------- */
const header = $('#header');
new IntersectionObserver(([e]) => header.classList.toggle('scrolled', !e.isIntersecting), { rootMargin: `-${80}px 0px 0px 0px` }).observe($('.hero'));
const navLinks = $$('.nav a');
const secObs = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting) navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
  });
}, { rootMargin: '-45% 0px -50% 0px' });
['rent', 'gear', 'service', 'calc', 'promo', 'points'].forEach(id => { const s = $('#' + id); if (s) secObs.observe(s); });
new IntersectionObserver(([e]) => { if (e.isIntersecting) navLinks.forEach(a => a.classList.remove('active')); }, { rootMargin: '-45% 0px -50% 0px' }).observe($('.hero'));

const sheet = $('#sheet'), burger = $('#burger');
function openSheet(v) {
  sheet.classList.toggle('open', v);
  burger.setAttribute('aria-expanded', String(v));
  document.body.style.overflow = v ? 'hidden' : '';
  if (v) $('#sheetClose').focus(); else burger.focus({ preventScroll: true });
}
burger.addEventListener('click', () => openSheet(true));
$('#sheetClose').addEventListener('click', () => openSheet(false));
sheet.addEventListener('click', e => { if (e.target.closest('a')) openSheet(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('open')) openSheet(false); });

/* The header slides away while scrolling down and comes back on any scroll up */
let lastY = scrollY, navTick = false;
const root = document.documentElement;
addEventListener('scroll', () => {
  if (navTick) return;
  navTick = true;
  requestAnimationFrame(() => {
    navTick = false;
    const y = Math.max(0, scrollY), d = y - lastY;
    if (Math.abs(d) < 8) return;
    lastY = y;
    root.classList.toggle('nav-hidden', d > 0 && y > header.offsetHeight + 40 && !sheet.classList.contains('open') && !header.contains(document.activeElement));
  });
}, { passive: true });
header.addEventListener('focusin', () => root.classList.remove('nav-hidden'));
// a jump by a menu link: decide before the jump, so the section lands right under the top edge or under the header
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'), t = a && a.hash.length > 1 && document.getElementById(a.hash.slice(1));
  if (!t) return;
  const down = t.getBoundingClientRect().top > header.offsetHeight + 60;
  root.classList.toggle('nav-hidden', down);
  if (down) a.blur();
  lastY = scrollY;
});

/* ---------- Reveal + counters ---------- */
const revObs = new IntersectionObserver(entries => entries.forEach(en => {
  if (!en.isIntersecting) return;
  const el = en.target;
  el.classList.add('in');
  revObs.unobserve(el);
  const done = () => { el.classList.remove('reveal', 'in'); clearTimeout(el._rt); };
  el.addEventListener('transitionend', e => { if (e.target === el && e.propertyName === 'transform') done(); });
  el._rt = setTimeout(done, 2200);
}), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
const observeReveals = () => $$('.reveal:not(.in)').forEach(el => revObs.observe(el));
const cntObs = new IntersectionObserver(entries => entries.forEach(en => {
  if (!en.isIntersecting) return;
  const el = en.target, to = +el.dataset.count;
  el._v = 0; tween(el, to, n => n.toLocaleString('ru-RU'));
  cntObs.unobserve(el);
}), { threshold: .6 });
$$('[data-count]').forEach(el => { if (!reduce.matches) cntObs.observe(el); });

/* ---------- Top bar ---------- */
$('#topbarClose')?.addEventListener('click', () => {
  document.documentElement.classList.remove('has-bar');
  try { localStorage.setItem('dosok-bar', 'closed'); } catch {}
});

/* ---------- Init ---------- */
buildBento();
if ($('#gear')) { buildGearTabs(); renderGear(false); }
buildChips();
if ($('#popular')) buildPopular();
renderSvc();
initSeg(periodSeg, b => setPeriod(+b.dataset.p, 'seg'));
initSeg(modeSeg, b => setMode(+b.dataset.mode));
if ($('#fit')) {
  initSeg($('#sportSeg'), b => { sport = +b.dataset.sport; fit(); });
  initSeg($('#lvlSeg'), b => { lvl = +b.dataset.lvl; fit(); });
}
initSeg($('#ptSeg'), b => { svcOnly = b.dataset.svc === '1'; renderPoints(); show(selected); });
$('#svcChips').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  svcGroup = +c.dataset.g; svcPack = null; markPack();
  if (svcQuery) { svcQuery = ''; $('#svcSearch').value = ''; }
  $$('.chip').forEach(x => x.setAttribute('aria-pressed', String(x === c)));
  renderSvc();
});
/* cards «by task»: open the full price list filtered to the services of the chosen task */
function markPack() { $$('#packs [data-pack]').forEach(b => b.setAttribute('aria-pressed', String(!!svcPack && DATA.packs[+b.dataset.pack] === svcPack))); }
function showAllSvc() {
  svcPack = null; svcGroup = -1; markPack();
  $$('.chip').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.g === '-1')));
  renderSvc();
}
$('#packs')?.addEventListener('click', e => {
  const b = e.target.closest('[data-pack]'); if (!b) return;
  svcPack = DATA.packs[+b.dataset.pack];
  if (svcQuery) { svcQuery = ''; $('#svcSearch').value = ''; }
  $$('.chip').forEach(x => x.setAttribute('aria-pressed', 'false'));
  markPack();
  const full = $('#svcFull');
  full.open = true;
  renderSvc();
  full.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
});
$('#svcList').addEventListener('click', e => { if (e.target.closest('#packReset')) showAllSvc(); });
$('#svcSearch').addEventListener('input', e => {
  svcQuery = e.target.value;
  if (svcQuery && svcPack) { svcPack = null; markPack(); }
  if (svcQuery) { svcGroup = -1; $$('.chip').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.g === '-1'))); }
  renderSvc();
});
renderRentPrices();
setMode(0);
fit();
renderPoints();
if (pts[0]) $('#mapName').innerHTML = `<b>${esc(pts[0].name)}</b> · ${esc(pts[0].address)}`;
observeReveals();
} catch (err) {
  document.documentElement.classList.remove('js');
  console.error(err);
}

/* Optional effects run after the content is ready; a failure here never hides the page. */
try {
/* ---------- Pointer effects (desktop only) ---------- */
if (canHover.matches && !reduce.matches) {
  document.addEventListener('pointermove', e => {
    const t = e.target.closest('.tile');
    if (t) { const r = t.getBoundingClientRect(); t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px'); }
  }, { passive: true });
  $$('.tilt').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      card.style.transform = `rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg) translateY(-4px)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });
}

/* ---------- Snow ---------- */
(function snow() {
  const cv = $('#snow'), ctx = cv.getContext('2d'), btn = $('#snowToggle');
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let on = store.get('dosok-snow') !== 'off' && !reduce.matches;
  let visible = true, flakes = [], w = 0, h = 0, raf = 0, last = 0;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  function size() {
    const r = cv.getBoundingClientRect();
    w = r.width; h = r.height;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(160, w * h / 9000));
    flakes = Array.from({ length: n }, () => mk(true));
  }
  function mk(any) {
    const z = Math.random();
    return { x: Math.random() * w, y: any ? Math.random() * h : -10, r: .6 + z * 2.4, vy: 18 + z * 46, vx: -6 + Math.random() * 12, a: .35 + z * .55, ph: Math.random() * 6.28 };
  }
  function frame(t) {
    const dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      f.ph += dt; f.y += f.vy * dt; f.x += (f.vx + Math.sin(f.ph) * 10) * dt;
      if (f.y > h + 6 || f.x < -10 || f.x > w + 10) Object.assign(f, mk(false), { x: Math.random() * w });
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  function run() {
    cancelAnimationFrame(raf); last = 0;
    if (on && visible && !document.hidden) raf = requestAnimationFrame(frame);
    else if (!on) ctx.clearRect(0, 0, w, h);
  }
  function setOn(v) { on = v; btn.setAttribute('aria-pressed', String(v)); store.set('dosok-snow', v ? 'on' : 'off'); run(); }
  btn.addEventListener('click', () => setOn(!on));
  btn.setAttribute('aria-pressed', String(on));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(cv);
  document.addEventListener('visibilitychange', run);
  new ResizeObserver(() => { size(); run(); }).observe(cv);
})();

} catch (err) { console.error(err); }
})();
