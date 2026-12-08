/* Shahs' Collection — customer site behaviour */
(() => {
  'use strict';

  const CFG = window.SHAHS_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ic = (n, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${n}"></use></svg>`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => `${CFG.currency} ${Number(n) === 0 ? '0000' : Number(n).toLocaleString('en-PK')}`;
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  const waLink = text => `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(text)}`;

  /* Sizes sold for every attar. Each attar has its own price per size (set in the staff site). */
  const SIZES = ['3', '6', '12'], DEFAULT_SIZE = '6';
  const isSized = p => !!(p && p.prices);
  const priceFor = (p, size) => isSized(p) ? Number((p.prices || {})[size] || 0) : Number(p.price || 0);
  const sizeLabel = z => z ? `${z} ml` : '';
  const normalize = p => { if (p.category === 'attars' && !p.prices) { const b = Number(p.price || 0); p.prices = { 3: b, 6: b, 12: b }; } return p; };

  const state = { products: [], byId: {}, sel: {} };

  /* ------------------------------------------------------------ Theme */
  const root = document.documentElement;
  function setTheme(t) {
    root.dataset.theme = t;
    try { localStorage.setItem('shahs_theme', t); } catch (e) {}
    $$('.theme-toggle').forEach(b => b.setAttribute('aria-pressed', t === 'dark'));
  }
  $$('.theme-toggle').forEach(b => {
    b.setAttribute('aria-pressed', root.dataset.theme === 'dark');
    b.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
  });

  /* ------------------------------------------------------- Mobile nav */
  const burger = $('.burger'), nav = $('#nav');
  if (burger && nav) {
    burger.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open);
      burger.innerHTML = ic(open ? 'close' : 'menu');
    });
    $$('a', nav).forEach(a => a.addEventListener('click', () => { nav.classList.remove('open'); burger.setAttribute('aria-expanded', false); burger.innerHTML = ic('menu'); }));
  }

  /* --------------------------------------------------- Scroll progress */
  const prog = $('.progress');
  if (prog) {
    const upd = () => {
      const h = document.documentElement.scrollHeight - innerHeight;
      prog.style.setProperty('--p', h > 0 ? Math.min(1, scrollY / h) : 0);
    };
    addEventListener('scroll', upd, { passive: true }); upd();
  }

  /* ------------------------------------------------------------ Toast */
  let toastEl, toastT;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2400);
  }

  /* ---------------------------------------------------------- Overlays */
  let lastFocus = null;
  function openOverlay(el) {
    lastFocus = document.activeElement;
    el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const f = $('[data-autofocus]', el) || $('button, a, input', el); f && f.focus({ preventScroll: true }); }, 80);
  }
  function closeOverlay(el) {
    el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
    if (!$$('.overlay.open').length) document.body.style.overflow = '';
    lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true });
  }
  function makeOverlay(cls, label, inner) {
    const el = document.createElement('div');
    el.className = `overlay ${cls}`; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="scrim" data-close></div><div class="panel" role="dialog" aria-modal="true" aria-label="${esc(label)}">${inner}</div>`;
    el.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeOverlay(el); });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeOverlay(el);
      if (e.key === 'Tab') { // keep focus inside
        const f = $$('button:not([disabled]), a[href], input, textarea, select', el).filter(x => x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    document.body.append(el);
    return el;
  }

  /* -------------------------------------------------------------- Cart */
  const CART_KEY = 'shahs_cart_v1';
  const Cart = {
    items: [],
    key(i) { return i.id + '|' + (i.size || ''); },
    load() { try { this.items = JSON.parse(localStorage.getItem(CART_KEY) || '[]').filter(i => i && i.id && i.qty > 0); } catch (e) { this.items = []; } },
    save() { try { localStorage.setItem(CART_KEY, JSON.stringify(this.items)); } catch (e) {} this.sync(); },
    fix() { // after products load: give older cart lines a size, drop duplicates
      const out = [];
      this.items.forEach(i => { const p = state.byId[i.id]; if (p) i.size = isSized(p) ? (i.size || DEFAULT_SIZE) : ''; const e = out.find(x => this.key(x) === this.key(i)); if (e) e.qty += i.qty; else out.push(i); });
      this.items = out;
    },
    lines() { return this.items.map(i => { const p = state.byId[i.id]; return p ? { ...i, p, unit: priceFor(p, i.size), key: this.key(i) } : null; }).filter(Boolean); },
    count() { return this.lines().reduce((s, l) => s + l.qty, 0); },
    total() { return this.lines().reduce((s, l) => s + l.qty * l.unit, 0); },
    add(id, size, qty = 1) { const k = id + '|' + (size || ''); const l = this.items.find(i => this.key(i) === k); if (l) l.qty = Math.min(99, l.qty + qty); else this.items.push({ id, size: size || '', qty }); this.save(); },
    set(key, qty) { const l = this.items.find(i => this.key(i) === key); if (!l) return; l.qty = Math.max(0, Math.min(99, qty)); this.items = this.items.filter(i => i.qty > 0); this.save(); },
    clear() { this.items = []; this.save(); },
    sync() {
      const n = this.count();
      $$('.cart-badge').forEach(b => { b.textContent = n; b.classList.toggle('on', n > 0); b.classList.remove('bump'); void b.offsetWidth; if (n > 0) b.classList.add('bump'); });
      if (drawer && drawer.classList.contains('open')) renderDrawer();
    }
  };

  /* ----------------------------------------------------------- Drawer */
  let drawer, view = 'cart', doneOrder = null;
  const PROFILE_KEY = 'shahs_customer_v1';
  const loadProfile = () => { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch (e) { return {}; } };

  function buildDrawer() {
    drawer = makeOverlay('drawer', 'Your cart', `
      <div class="panel-head"><h2 id="dTitle">Your cart</h2><button class="icon-btn" data-close aria-label="Close cart">${ic('close')}</button></div>
      <div class="panel-body" id="dBody"></div>
      <div class="panel-foot" id="dFoot"></div>`);
  }
  function openCart(v = 'cart') { if (!drawer) buildDrawer(); view = v; renderDrawer(); openOverlay(drawer); }

  function renderDrawer() {
    const body = $('#dBody'), foot = $('#dFoot'), title = $('#dTitle');
    const lines = Cart.lines();
    if (view === 'done') { renderDone(body, foot, title); return; }
    if (!lines.length) view = 'cart';

    if (view === 'cart') {
      title.textContent = 'Your cart';
      if (!lines.length) {
        body.innerHTML = `<div class="done"><p style="font-family:var(--font-display);font-size:1.8rem;color:var(--accent)">Your cart is empty</p><p>Choose an attar and add it to your cart.</p></div>`;
        foot.innerHTML = `<a class="btn btn-primary btn-block" href="${pageRoot()}services.html#attars">Browse attars</a>`;
        return;
      }
      body.innerHTML = lines.map(l => `
        <div class="line" data-key="${esc(l.key)}">
          <div class="th"><img src="${esc(l.p.image)}" alt="" width="70" height="93"></div>
          <div class="meta">
            <h3>${esc(l.p.name)}</h3>
            ${l.size ? `<span class="lsz">${esc(sizeLabel(l.size))}</span>` : ''}
            <div class="lp">${money(l.unit)} each</div>
            <div class="row">
              <div class="qty"><button data-q="-1" aria-label="Decrease quantity">${ic('minus')}</button><output>${l.qty}</output><button data-q="1" aria-label="Increase quantity">${ic('plus')}</button></div>
              <button class="rm" data-rm aria-label="Remove ${esc(l.p.name)}">${ic('trash')}</button>
            </div>
          </div>
        </div>`).join('');
      foot.innerHTML = `
        <div class="total-row"><span>Total</span><span class="price">${money(Cart.total())}</span></div>
        <p class="note">Payment is cash on delivery only. We confirm every order with you before it is sent.</p>
        <button class="btn btn-primary btn-block" id="goCheckout">Checkout</button>`;
      $$('.line', body).forEach(row => {
        const key = row.dataset.key;
        $$('[data-q]', row).forEach(b => b.addEventListener('click', () => { const l = Cart.items.find(i => Cart.key(i) === key); Cart.set(key, l.qty + Number(b.dataset.q)); }));
        $('[data-rm]', row).addEventListener('click', () => Cart.set(key, 0));
      });
      $('#goCheckout').addEventListener('click', () => { view = 'checkout'; renderDrawer(); });
      return;
    }

    if (view === 'checkout') {
      title.textContent = 'Checkout';
      const pr = { ...loadProfile() }, lc = Loc.get();
      if (lc) { if (lc.city) pr.city = lc.city; if (lc.address) pr.address = lc.address; }
      body.innerHTML = `
        <button class="back" id="backCart">${ic('back')} Back to cart</button>
        <form id="coForm" novalidate>
          <div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" autocomplete="name" value="${esc(pr.name)}" required><div class="err">Please enter your name.</div></div>
          <div class="field"><label for="f-phone">Phone number</label><input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="03XX XXXXXXX" value="${esc(pr.phone)}" required><div class="err">Enter a valid phone number.</div></div>
          <div class="field"><label for="f-city">City</label><input id="f-city" name="city" autocomplete="address-level2" value="${esc(pr.city)}" required><div class="err">Please enter your city.</div></div>
          <div class="field"><label for="f-address">Full address</label><button type="button" class="loc-link" id="coLoc">${ic('pin')} ${lc ? 'Change delivery location' : 'Use my current location'}</button><textarea id="f-address" name="address" rows="3" autocomplete="street-address" required>${esc(pr.address)}</textarea><div class="err">Please enter your delivery address.</div></div>
          <div class="field"><label for="f-notes">Note (optional)</label><input id="f-notes" name="notes" placeholder="Anything we should know?"></div>
        </form>
        <div class="pay-card"><span class="radio"></span><div><b style="font-weight:500">Cash on delivery</b><small>Pay when your order arrives</small></div></div>
        <div class="mini-sum">${lines.map(l => `<div><span>${esc(l.p.name)}${l.size ? ' (' + esc(sizeLabel(l.size)) + ')' : ''} &times; ${l.qty}</span><span>${money(l.qty * l.unit)}</span></div>`).join('')}<div style="border-top:1px solid var(--line);margin-top:.4rem;padding-top:.5rem;font-weight:500"><span>Total</span><span>${money(Cart.total())}</span></div></div>`;
      foot.innerHTML = `
        <p class="note" style="margin-top:0">Choose how you want to send your order:</p>
        <div class="stack">
          <button class="btn btn-wa btn-block" id="coWa">${ic('whatsapp', 'ico-fill')} Order on WhatsApp</button>
          <button class="btn btn-primary btn-block" id="coCod">Place order directly (Cash on delivery)</button>
        </div>`;
      $('#backCart').addEventListener('click', () => { view = 'cart'; renderDrawer(); });
      $('#coForm').addEventListener('input', e => { const fl = e.target.closest('.field'); fl && fl.classList.remove('bad'); });
      $('#coLoc').addEventListener('click', () => openLocation({ onSaved: () => { if (drawer.classList.contains('open') && view === 'checkout') renderDrawer(); } }));
      $('#coWa').addEventListener('click', () => submitOrder('whatsapp'));
      $('#coCod').addEventListener('click', () => submitOrder('website'));
    }
  }

  function readForm() {
    const f = $('#coForm'); let ok = true; const v = {};
    $$('.field', f).forEach(fl => fl.classList.remove('bad'));
    const rules = { name: x => x.length >= 2, phone: x => x.replace(/\D/g, '').length >= 10, city: x => x.length >= 2, address: x => x.length >= 6, notes: () => true };
    ['name', 'phone', 'city', 'address', 'notes'].forEach(k => {
      const el = f.elements[k]; v[k] = el.value.trim();
      if (!rules[k](v[k])) { ok = false; el.closest('.field').classList.add('bad'); }
    });
    if (!ok) { const bad = $('.field.bad input, .field.bad textarea', f); bad && bad.focus(); return null; }
    return v;
  }
  const orderId = () => 'SC-' + Date.now().toString(36).toUpperCase().slice(-5) + Math.random().toString(36).slice(2, 4).toUpperCase();

  function orderMessage(o) {
    const lines = o.items.map((i, n) => `${n + 1}. ${i.name}${i.size ? ' (' + i.size + ')' : ''} x ${i.qty} - ${money(i.price * i.qty)}`).join('\n');
    const map = o.location && o.location.mapsUrl ? `\nMap: ${o.location.mapsUrl}` : '';
    return `*New order - ${CFG.brand}*\nOrder ID: ${o.id}\n\nName: ${o.customer.name}\nPhone: ${o.customer.phone}\nCity: ${o.customer.city}\nAddress: ${o.customer.address}${map}\n\n*Items*\n${lines}\n\n*Total: ${money(o.total)}*\nPayment: Cash on delivery${o.customer.notes ? `\nNote: ${o.customer.notes}` : ''}`;
  }

  async function submitOrder(channel) {
    const cust = readForm(); if (!cust) return;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: cust.name, phone: cust.phone, city: cust.city, address: cust.address })); } catch (e) {}
    const lines = Cart.lines();
    const order = {
      id: orderId(), createdAt: new Date().toISOString(), status: 'new', channel, payment: 'Cash on delivery',
      customer: cust, items: lines.map(l => ({ id: l.id, name: l.p.name, size: l.size ? sizeLabel(l.size) : '', price: l.unit, qty: l.qty })), total: Cart.total()
    };
    const lc = Loc.get();
    if (lc && lc.lat != null) order.location = { source: lc.source || 'gps', lat: lc.lat, lng: lc.lng, mapsUrl: lc.mapsUrl };
    const btns = $$('#dFoot button'); btns.forEach(b => b.disabled = true);
    const saving = window.DB.placeOrder(order);           // start saving first
    if (channel === 'whatsapp') window.open(waLink(orderMessage(order)), '_blank', 'noopener');   // open in the same click
    try { await saving; } catch (e) { console.error('Order could not be saved', e); if (channel === 'website') { toast('Could not place the order. Please try again or use WhatsApp.'); btns.forEach(b => b.disabled = false); return; } }
    Cart.items = []; try { localStorage.setItem(CART_KEY, '[]'); } catch (e) {}
    doneOrder = order; view = 'done'; Cart.sync(); renderDrawer();
  }

  function renderDone(body, foot, title) {
    const o = doneOrder; title.textContent = 'Thank you';
    body.innerHTML = `<div class="done">
      <svg class="tick" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="25"/><path d="M19 31l8 8 15-17"/></svg>
      <h3>${o.channel === 'whatsapp' ? 'Order sent' : 'Order placed'}</h3>
      <p>${o.channel === 'whatsapp' ? 'Your order details are ready in WhatsApp. Press send there to finish.' : `We will contact you on ${esc(o.customer.phone)} to confirm your order. Pay in cash when it arrives.`}</p>
      <span class="oid">${esc(o.id)}</span></div>`;
    foot.innerHTML = `<div class="stack">
      ${o.channel === 'website' ? `<a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="${waLink(orderMessage(o))}">${ic('whatsapp', 'ico-fill')} Also send details on WhatsApp</a>` : ''}
      <button class="btn btn-primary btn-block" data-close>Continue shopping</button></div>`;
  }
  const pageRoot = () => './';

  /* ---------------------------------------------------- Product modal */
  let pmodal;
  function sizePicker(p, sel, large) {
    if (!isSized(p)) return '';
    return `<div class="sizes${large ? ' lg' : ''}" role="radiogroup" aria-label="Choose size">${SIZES.map(z => `<button type="button" class="sz" role="radio" aria-checked="${z === sel}" data-size="${z}">${large ? `<b>${z} ml</b><span>${money(priceFor(p, z))}</span>` : `${z} ml`}</button>`).join('')}</div>`;
  }
  function openProduct(id) {
    const p = state.byId[id]; if (!p) return;
    if (!pmodal) pmodal = makeOverlay('modal', 'Product details', '<button class="x" data-close aria-label="Close">' + ic('close') + '</button><div class="pv" id="pv"></div>');
    let qty = 1, size = isSized(p) ? (state.sel[p.id] || DEFAULT_SIZE) : '';
    $('#pv', pmodal).innerHTML = `
      <div class="pv-media" style="--tint:${esc(p.tint || '#dea10d')}"><img src="${esc(p.imageLarge || p.image)}" alt="${esc(p.name)} attar bottle"></div>
      <div class="pv-info">
        <div class="tags">${(p.tags || []).map(t => `<span>${esc(cap(t))}</span>`).join('')}<span>${esc(cap(p.category.replace(/s$/, '')))}</span></div>
        <h2>${esc(p.name)}</h2>
        <p class="d">${esc(p.desc)}</p>
        ${sizePicker(p, size, true)}
        <div class="price" id="pvPrice" style="font-size:2rem">${money(priceFor(p, size))}</div>
        <div class="pv-buy">
          <div class="qty"><button data-m aria-label="Decrease quantity">${ic('minus')}</button><output id="pvq">1</output><button data-p aria-label="Increase quantity">${ic('plus')}</button></div>
          <button class="btn btn-primary" id="pvAdd" ${p.inStock === false ? 'disabled' : ''}>${ic('cart')} ${p.inStock === false ? 'Out of stock' : 'Add to cart'}</button>
        </div>
        <button class="btn btn-wa" id="pvWa">${ic('whatsapp', 'ico-fill')} Order on WhatsApp</button>
      </div>`;
    $('#pv', pmodal).closest('.panel').scrollTop = 0;
    const q = $('#pvq', pmodal), pr = $('#pvPrice', pmodal);
    $$('.sz', pmodal).forEach(b => b.addEventListener('click', () => {
      size = b.dataset.size; state.sel[p.id] = size;
      $$('.sz', pmodal).forEach(x => x.setAttribute('aria-checked', x === b)); pr.textContent = money(priceFor(p, size)); syncCard(p.id);
    }));
    $('[data-m]', pmodal).onclick = () => { qty = Math.max(1, qty - 1); q.textContent = qty; };
    $('[data-p]', pmodal).onclick = () => { qty = Math.min(99, qty + 1); q.textContent = qty; };
    $('#pvAdd', pmodal).onclick = () => { Cart.add(p.id, size, qty); closeOverlay(pmodal); toast(`${p.name}${size ? ' (' + sizeLabel(size) + ')' : ''} added to your cart`); };
    $('#pvWa', pmodal).onclick = () => window.open(waLink(`Hello ${CFG.brand}, I would like to order:\n${p.name}${size ? ' (' + sizeLabel(size) + ')' : ''} x ${qty} - ${money(priceFor(p, size) * qty)}\nPayment: Cash on delivery`), '_blank', 'noopener');
    openOverlay(pmodal);
  }

  /* ----------------------------------------------------- Product cards */
  function cardHTML(p, i) {
    const tag = (p.tags && p.tags[0]) ? `<span class="ptag">${esc(cap(p.tags[0]))}</span>` : '';
    const sel = state.sel[p.id] || DEFAULT_SIZE;
    return `<article class="pcard" data-id="${esc(p.id)}" data-reveal style="--i:${i % 4}">
      <button class="pmedia" data-view aria-label="View ${esc(p.name)}" style="--tint:${esc(p.tint || '#dea10d')}">
        ${p.inStock === false ? '<span class="sold">Out of stock</span>' : ''}
        <img src="${esc(p.image)}" alt="${esc(p.name)} attar bottle" loading="lazy" width="600" height="800">${tag}
      </button>
      <div class="pbody">
        <h3>${esc(p.name)}</h3>
        <p class="pdesc">${esc(p.desc)}</p>
        ${sizePicker(p, sel, false)}
        <div class="pfoot">
          <span class="price" data-price>${money(priceFor(p, isSized(p) ? sel : ''))}</span>
          <button class="add" data-add aria-label="Add ${esc(p.name)} to cart" ${p.inStock === false ? 'disabled' : ''}>${ic('plus')}<span>Add</span></button>
        </div>
      </div>
    </article>`;
  }
  function syncCard(id) {
    const p = state.byId[id], sel = state.sel[id] || DEFAULT_SIZE;
    $$(`.pcard[data-id="${CSS.escape(id)}"]`).forEach(c => { $$('.sz', c).forEach(b => b.setAttribute('aria-checked', b.dataset.size === sel)); const pr = $('[data-price]', c); if (pr) pr.textContent = money(priceFor(p, isSized(p) ? sel : '')); });
  }
  function renderGrid(el, list) {
    el.innerHTML = list.map(cardHTML).join('');
    observeReveal(el);
  }
  document.addEventListener('click', e => {
    const card = e.target.closest('.pcard'); if (!card) return;
    const id = card.dataset.id, p = state.byId[id];
    if (e.target.closest('.sz')) { state.sel[id] = e.target.closest('.sz').dataset.size; syncCard(id); return; }
    if (e.target.closest('[data-add]')) {
      const size = isSized(p) ? (state.sel[id] || DEFAULT_SIZE) : '';
      Cart.add(id, size, 1);
      const b = e.target.closest('[data-add]'); b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 900);
      toast(`${p.name}${size ? ' (' + sizeLabel(size) + ')' : ''} added to your cart`);
    } else if (e.target.closest('[data-view]')) openProduct(id);
  });
  $$('[data-open-cart]').forEach(b => b.addEventListener('click', () => openCart('cart')));

  /* ------------------------------------------------------------ Reveal */
  let io;
  function observeReveal(scope = document) {
    const els = $$('[data-reveal]:not(.in)', scope);
    if (!('IntersectionObserver' in window) || reduced) { els.forEach(e => e.classList.add('in')); return; }
    io = io || new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(e => io.observe(e));
  }

  /* ------------------------------------------------------------- Hero */
  function initHero() {
    const stage = $('#stage'); if (!stage) return;
    const list = state.products.filter(p => p.category === 'attars');
    if (!list.length) return;
    const slides = $('#slides'), nameEl = $('#stageName'), descEl = $('#stageDesc'), viewEl = $('#stageView'), swap = $$('.stage-text-swap');
    let idx = 0, timer, hovering = false;
    slides.innerHTML = list.map((p, i) => `<img class="slide${i === 0 ? ' on' : ''}" src="${esc(p.imageLarge || p.image)}" alt="${i === 0 ? esc(p.name) + ' attar bottle' : ''}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>`).join('');
    const imgs = $$('.slide', slides);
    function show(n, instant) {
      const prev = imgs[idx]; idx = (n + list.length) % list.length; const p = list[idx];
      if (prev !== imgs[idx]) { prev.classList.remove('on'); prev.classList.add('out'); setTimeout(() => prev.classList.remove('out'), 1000); }
      imgs[idx].classList.add('on');
      stage.style.setProperty('--tint', p.tint || '#dea10d');
      const apply = () => { nameEl.textContent = p.name; descEl.textContent = p.desc; viewEl.dataset.id = p.id; viewEl.setAttribute('aria-label', 'View ' + p.name); };
      if (instant || reduced) apply(); else { swap.forEach(s => s.classList.add('swap')); setTimeout(() => { apply(); swap.forEach(s => s.classList.remove('swap')); }, 300); }
    }
    const play = () => { clearInterval(timer); if (!reduced) timer = setInterval(() => { if (!hovering && !document.hidden) show(idx + 1); }, 4800); };
    $('#stagePrev').addEventListener('click', () => { show(idx - 1); play(); });
    $('#stageNext').addEventListener('click', () => { show(idx + 1); play(); });
    viewEl.addEventListener('click', e => { e.preventDefault(); openProduct(viewEl.dataset.id); });
    const wrap = $('.stage-wrap'); wrap.addEventListener('mouseenter', () => hovering = true); wrap.addEventListener('mouseleave', () => hovering = false);
    show(0, true); play();

    // pointer parallax (desktop only)
    const hero = $('.hero');
    if (!reduced && matchMedia('(hover: hover)').matches) {
      hero.addEventListener('pointermove', e => {
        const r = hero.getBoundingClientRect();
        stage.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5) * 2);
        stage.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5) * 2);
      });
      hero.addEventListener('pointerleave', () => { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); });
    }
    initDust(hero);
  }

  function initDust(hero) {
    const cv = $('#dust'); if (!cv || reduced) return;
    const ctx = cv.getContext('2d'); let w, h, parts = [], raf;
    const resize = () => { const r = hero.getBoundingClientRect(); const d = Math.min(devicePixelRatio || 1, 2); w = cv.width = r.width * d; h = cv.height = r.height * d; cv._d = d; };
    const mk = () => ({ x: Math.random() * w, y: Math.random() * h, r: (Math.random() * 1.6 + .5) * cv._d, vy: -(Math.random() * .22 + .06) * cv._d, vx: (Math.random() - .5) * .1 * cv._d, a: Math.random(), da: (Math.random() * .012 + .004) * (Math.random() < .5 ? 1 : -1) });
    resize(); parts = Array.from({ length: innerWidth < 700 ? 26 : 56 }, mk);
    addEventListener('resize', () => { resize(); });
    let visible = true; new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) loop(); }).observe(hero);
    function loop() {
      if (!visible) return;
      ctx.clearRect(0, 0, w, h);
      parts.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.a += p.da; if (p.a > 1 || p.a < .08) p.da *= -1;
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
        ctx.beginPath(); ctx.fillStyle = `rgba(217,194,127,${Math.max(0, Math.min(1, p.a)) * .75})`; ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      });
      raf = requestAnimationFrame(loop);
    }
    loop();
  }

  /* --------------------------------------------------- Home shelf grid */
  function initHome() {
    const el = $('#homeGrid'); if (!el) return;
    renderGrid(el, state.products.filter(p => p.category === 'attars').slice(0, 8));
  }

  /* -------------------------------------------------- Services shelves */
  function initServices() {
    const sec = $('#attarGrid'); if (!sec) return;
    const all = state.products.filter(p => p.category === 'attars');
    let tag = 'all', q = '';
    const countEl = $('#attarCount'), empty = $('#attarEmpty');
    function paint() {
      const list = all.filter(p => (tag === 'all' || (p.tags || []).includes(tag)) && (!q || (p.name + ' ' + p.desc).toLowerCase().includes(q)));
      renderGrid(sec, list); empty.hidden = list.length > 0;
      countEl.textContent = list.length === all.length ? `${all.length} attars` : `${list.length} of ${all.length} attars`;
    }
    $$('.chip').forEach(c => c.addEventListener('click', () => { tag = c.dataset.tag; $$('.chip').forEach(x => x.setAttribute('aria-pressed', x === c)); paint(); }));
    $('#attarSearch').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); paint(); });
    paint();

    // perfumes + watches: show products when they exist, otherwise the "coming soon" panel stays
    ['perfumes', 'watches'].forEach(cat => {
      const list = state.products.filter(p => p.category === cat);
      const grid = $(`#${cat}Grid`), soon = $(`#${cat}Soon`);
      if (list.length && grid) { renderGrid(grid, list); grid.hidden = false; soon && (soon.hidden = true); }
    });

    // scroll spy
    const links = $$('.subnav a'); const targets = links.map(a => $(a.getAttribute('href')));
    if ('IntersectionObserver' in window) {
      const spy = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id)); }), { rootMargin: '-35% 0px -55% 0px' });
      targets.forEach(t => t && spy.observe(t));
    }
  }
  function initSoon() {
    const panels = $$('.soon');
    panels.forEach(s => $$('.soon-art path,.soon-art circle,.soon-art rect,.soon-art line', s).forEach((n, i) => { n.setAttribute('pathLength', '1'); n.style.setProperty('--d', i); }));
    if (!('IntersectionObserver' in window) || reduced) { panels.forEach(s => s.classList.add('in')); return; }
    const o = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); o.unobserve(e.target); } }), { threshold: .3 });
    panels.forEach(s => o.observe(s));
  }

  /* ------------------------------------------------------------ Contact */
  function initContact() {
    const f = $('#contactForm'); if (!f) return;
    f.addEventListener('submit', e => {
      e.preventDefault(); let ok = true;
      const name = f.elements.name, msg = f.elements.message;
      [name, msg].forEach(el => { const bad = el.value.trim().length < 2; el.closest('.field').classList.toggle('bad', bad); if (bad) ok = false; });
      if (!ok) return;
      window.open(waLink(`Hello ${CFG.brand},\nMy name is ${name.value.trim()}.\n\n${msg.value.trim()}`), '_blank', 'noopener');
      toast('Opening WhatsApp with your message');
    });
  }

  /* ------------------------------------------------- Delivery location */
  const LOC_KEY = 'shahs_location_v1', LOC_SKIP = 'shahs_loc_skip';
  const Loc = {
    get() { try { return JSON.parse(localStorage.getItem(LOC_KEY) || 'null'); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(LOC_KEY, JSON.stringify(v)); } catch (e) {} renderLocBar(); }
  };
  function renderLocBar() {
    const l = Loc.get();
    $$('[data-loc-text]').forEach(t => { t.textContent = l && (l.city || l.address) ? `Delivering to ${l.city || l.address.split(',')[0]}` : 'Add your delivery location'; });
    $$('.locbtn em').forEach(e => { e.textContent = l ? 'Change' : 'Add'; });
  }
  $$('[data-loc-open]').forEach(b => b.addEventListener('click', () => { const n = $('#nav'); n && n.classList.remove('open'); openLocation({}); }));

  async function reverseGeocode(lat, lng) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lng}`, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!r.ok) return null; const j = await r.json(), a = j.address || {};
      const city = a.city || a.town || a.village || a.municipality || a.state_district || a.county || '';
      const street = [a.house_number, a.road || a.pedestrian, a.neighbourhood || a.suburb || a.quarter].filter(Boolean).join(', ');
      return { city, address: street || j.display_name || '' };
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  let locModal;
  function openLocation(opts = {}) {
    const saved = Loc.get();
    if (!locModal) {
      locModal = makeOverlay('modal narrow loc', 'Delivery location', `<button class="x" data-close aria-label="Close">${ic('close')}</button><div class="loc" id="locBody"></div>`);
      const skip = () => { try { sessionStorage.setItem(LOC_SKIP, '1'); } catch (e) {} };
      locModal.addEventListener('click', e => { if (e.target.closest('[data-close]')) skip(); });
      locModal.addEventListener('keydown', e => { if (e.key === 'Escape') skip(); });
    }
    let pending = saved && saved.lat != null ? { lat: saved.lat, lng: saved.lng, source: saved.source } : null;
    $('#locBody', locModal).innerHTML = `
      <div class="loc-art"><span></span>${ic('pin')}</div>
      <h2>Where should we deliver?</h2>
      <p class="loc-sub">Share your location, or type your address. We use it only to deliver your order.</p>
      <button class="btn btn-primary btn-block" type="button" id="locGps">${ic('locate')} Use my current location</button>
      <div class="loc-or"><span>or type your address</span></div>
      <form id="locForm" novalidate>
        <div class="field"><label for="l-city">City</label><input id="l-city" name="city" autocomplete="address-level2" value="${esc(saved && saved.city)}"><div class="err">Please enter your city.</div></div>
        <div class="field"><label for="l-addr">Full address</label><textarea id="l-addr" name="address" rows="3" autocomplete="street-address" placeholder="House or flat number, street, area">${esc(saved && saved.address)}</textarea><div class="err">Please enter your address.</div></div>
        <div class="loc-status" id="locStatus" role="status" aria-live="polite"></div>
        <button class="btn btn-gold btn-block" type="submit">Save and continue</button>
      </form>
      <button class="loc-skip" type="button" data-close>Not now</button>`;
    const body = $('#locBody', locModal), st = $('#locStatus', body), f = $('#locForm', body), gps = $('#locGps', body);
    const say = (m, bad) => { st.textContent = m; st.classList.toggle('bad', !!bad); };
    gps.addEventListener('click', () => {
      if (!navigator.geolocation) { say('Your browser cannot share location. Please type your address.', true); return; }
      gps.disabled = true; gps.innerHTML = `<span class="spin"></span> Finding your location`; say('');
      navigator.geolocation.getCurrentPosition(async pos => {
        const lat = +pos.coords.latitude.toFixed(6), lng = +pos.coords.longitude.toFixed(6);
        pending = { lat, lng, source: 'gps' }; say('Location found. Checking the address...');
        const g = await reverseGeocode(lat, lng);
        if (g) { if (g.city) f.elements.city.value = g.city; if (g.address) f.elements.address.value = g.address; }
        say(g && g.address ? 'Location found. Please check the address and add your house or street number.' : 'Location pinned. Please type your city and address below.');
        gps.disabled = false; gps.innerHTML = `${ic('check')} Location pinned`;
        f.elements.address.focus();
      }, err => {
        gps.disabled = false; gps.innerHTML = `${ic('locate')} Use my current location`;
        say(err.code === 1 ? 'Location permission is blocked. You can type your address below.' : 'We could not get your location. Please type your address below.', true);
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    });
    f.addEventListener('input', e => { const fl = e.target.closest('.field'); fl && fl.classList.remove('bad'); });
    f.addEventListener('submit', e => {
      e.preventDefault(); let ok = true;
      [['city', 2], ['address', 4]].forEach(([k, n]) => { const bad = f.elements[k].value.trim().length < n; f.elements[k].closest('.field').classList.toggle('bad', bad); if (bad) ok = false; });
      if (!ok) return;
      const v = { city: f.elements.city.value.trim(), address: f.elements.address.value.trim(), source: pending ? pending.source : 'manual', savedAt: new Date().toISOString() };
      if (pending && pending.lat != null) { v.lat = pending.lat; v.lng = pending.lng; v.mapsUrl = `https://www.google.com/maps?q=${pending.lat},${pending.lng}`; }
      Loc.set(v); closeOverlay(locModal); toast('Delivery location saved');
      opts.onSaved && opts.onSaved(v);
    });
    openOverlay(locModal);
  }
  function askLocationOnOpen() {
    let skipped = false; try { skipped = sessionStorage.getItem(LOC_SKIP) === '1'; } catch (e) {}
    if (Loc.get() || skipped || location.hash === '#cart') return;
    setTimeout(() => { if (!$$('.overlay.open').length) openLocation({}); }, 900);
  }

  /* ---------------------------------------------------- Install (PWA) */
  let deferred = null, howto;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  addEventListener('appinstalled', () => { deferred = null; $$('[data-install]').forEach(b => b.hidden = true); toast('App installed'); });
  if (standalone()) $$('[data-install]').forEach(b => b.hidden = true);
  $$('[data-install]').forEach(b => b.addEventListener('click', async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (!howto) howto = makeOverlay('modal howto', 'Install the app', `<button class="x" data-close aria-label="Close">${ic('close')}</button><div class="panel-body" style="padding:2rem 1.6rem"><h3 style="font-size:2rem">Install Shahs' Collection</h3><p id="howtoText"></p><ol id="howtoSteps"></ol><button class="btn btn-primary" style="margin-top:1.4rem" data-close>Got it</button></div>`);
    $('#howtoText', howto).textContent = 'Add the store to your home screen to open it like an app.';
    $('#howtoSteps', howto).innerHTML = ios
      ? '<li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose &ldquo;Add to Home Screen&rdquo;, then tap Add.</li>'
      : '<li>Open your browser menu (the three dots).</li><li>Choose &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</li><li>Confirm, and the app appears on your device.</li>';
    openOverlay(howto);
  }));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  /* ------------------------------------------------------------ Boot */
  async function boot() {
    Cart.load();
    try { state.products = await window.DB.getProducts(); } catch (e) { state.products = []; console.error(e); }
    state.products.forEach(normalize);
    state.byId = Object.fromEntries(state.products.map(p => [p.id, p]));
    Cart.fix(); Cart.save();
    renderLocBar();
    initHero(); initHome(); initServices(); initSoon(); initContact(); observeReveal();
    if (location.hash === '#cart') openCart('cart');
    askLocationOnOpen();
  }
  boot();
})();
