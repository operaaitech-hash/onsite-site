/* ON SITE phone app preview. Customer side and trade side, rendered from the shared store. */
(function () {
  const q = new URLSearchParams(location.search);
  const EMBED = q.has('embed');
  const BARE = !EMBED && matchMedia('(max-width:520px)').matches;
  document.body.classList.toggle('embed', EMBED);
  document.body.classList.toggle('bare', BARE);

  const I = OS_ICON;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => ONSITE.get();
  const ME = () => S().me;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  const START = Date.now();
  const SRC = (q.get('src') || '').replace(/[^a-z0-9-]/gi, '').slice(0, 30) || null;

  let mode = q.get('mode') === 'trade' ? 'trade' : q.get('mode') === 'customer' ? 'customer' : (store('os-mode') || 'customer');
  const ui = { homeFilter: 'all', sel: null, jobsSeg: 'active', feedView: 'list', feedRadius: 10, feedScope: 'mine', workSeg: 'applied' };
  const seenApps = new Set(), seenJobs = new Set(), toasted = new Set();
  function markSeen() {
    S().jobs.forEach((j) => { seenJobs.add(j.id); j.applications.forEach((a) => seenApps.add(j.id + '|' + a.traderId)); });
  }
  markSeen();
  S().notes.forEach((n) => toasted.add(n.id));

  /* ---------- shell ---------- */
  const root = $('#app');
  root.innerHTML = '<div class="stack" id="stack"></div><nav class="tabs" id="tabs"></nav><div class="dim" id="dim"></div><div class="bsheet" id="bsheet"></div><div class="toast" id="toast"></div><div class="confetti" id="confetti"></div>' +
    '<div class="splash" id="splash"><div class="in">' + OS_LOCKUP_INK(190) + '<small>Find your trade. Build your team.</small></div></div>';
  const $stack = $('#stack'), $tabs = $('#tabs');
  setTimeout(() => $('#splash').classList.add('go'), EMBED ? 700 : 1300);

  const clockEl = $('#clock');
  const tickClock = () => { const d = new Date(); clockEl.textContent = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  tickClock(); setInterval(tickClock, 15000);

  /* ---------- atoms ---------- */
  const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
  const myPosterId = () => (mode === 'customer' ? ME().customerId : ME().tradeCustomerId);
  const meCustomer = () => ONSITE.customer(myPosterId());
  const sideFor = (j) => (j.customerId === myPosterId() ? 'c' : 't');
  const meTrader = () => ONSITE.trader(ME().traderId);
  const mePos = () => { const a = ONSITE.AREAS[meCustomer().area]; return [a[0], a[1]]; };
  const first = (name) => name.split(' ')[0];
  const shortName = (name) => { const p = name.split(' '); return p.length > 1 && !/Ltd|Lettings|Property|Builders|Electrical|Kitchens/.test(name) ? p[0] + ' ' + p[1][0] + '.' : name; };
  function av(name, tone, cls, online) { return '<div class="av ' + (cls || '') + '" style="--tone:' + (tone || '#2B2E33') + '">' + esc(ONSITE.initials(name)) + (online ? '<i class="on"></i>' : '') + '</div>'; }
  const tic = (trade, cls) => '<div class="tic ' + (cls || '') + '">' + I(ONSITE.trade(trade).icon, cls === 's' ? 17 : 20) + '</div>';
  const stars = (r, n) => '<span class="stars">' + I('star', 14) + (r ? r.toFixed(1) : 'New') + (n != null ? '<span class="muted" style="font-weight:500">(' + n + ')</span>' : '') + '</span>';
  const verified = '<span class="vf">' + I('shield', 14) + 'Verified</span>';
  const tick = (t) => t.tick === 'qualified' ? '<span class="tk q" title="Qualifications checked">' + I('shield', 13) + 'Qualified</span>' : '<span class="tk x" title="Experience checked">' + I('shield', 13) + 'Experienced</span>';
  const ppos = (t) => ONSITE.publicPos(t);
  const fee = (n) => ONSITE.money(Math.round(n * ONSITE.FEE_RATE));
  const payState = (p) => ({ held: ['held', 'Paid, held by ON SITE'], released: ['rel', 'Released, payout on its way'], paid: ['paid', 'Paid out'], refunded: ['ref', 'Refunded'] })[p.state] || ['held', p.state];
  const teamIds = () => S().crew || [];
  const inTeam = (id) => teamIds().includes(id);
  const together = (tid) => S().jobs.filter((j) => j.customerId === ME().tradeCustomerId && j.hiredId === tid);
  const founding = (t, num) => t && t.founding ? '<span class="fm">' + OS_MARK(14) + 'Founding member' + (num ? ' #' + t.foundingNo : '') + '</span>' : '';
  const custRating = (c) => c && c.ratings ? '<span class="stars">' + I('star', 13) + c.rating.toFixed(1) + '<span class="muted" style="font-weight:500">(' + c.ratings + ' trade' + (c.ratings > 1 ? 's' : '') + ')</span></span>' + (c.paidOnTime ? '<span class="vf">' + I('check', 13) + 'Pays on time</span>' : '') : '';
  const tomorrow8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
  const share = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
  const bell = (to) => { const n = S().notes.filter((x) => x.to === to && !x.read).length; return '<button class="ib" data-act="notes">' + I('bell', 20) + (n ? '<span class="badge">' + n + '</span>' : '') + '</button>'; };
  const whenLabel = (j) => (j.scheduledFor && j.status !== 'open' && j.status !== 'done') ? ONSITE.dayLabel(j.scheduledFor) + ' at ' + ONSITE.clock(j.scheduledFor) : j.start ? 'Starts ' + ONSITE.dayLabel(j.start).replace(/^(Today|Tomorrow)$/, (m) => m.toLowerCase()) : j.when;

  /* ---------- maps ---------- */
  function makeMap(el, center, zoom, opts) {
    const m = L.map(el, Object.assign({ zoomControl: false, attributionControl: true, zoomSnap: 0.25 }, opts || {})).setView(center, zoom);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18, className: 'tiles-base', attribution: 'Esri, HERE, Garmin, &copy; OpenStreetMap' }).addTo(m);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18, className: 'tiles-ref' }).addTo(m);
    m.attributionControl.setPrefix(false);
    const kill = m.remove.bind(m); m.remove = () => { m._gone = true; return kill(); };
    setTimeout(() => { if (!m._gone) m.invalidateSize(); }, 600); setTimeout(() => { if (!m._gone) m.invalidateSize(); }, 1300);
    return m;
  }
  const tIcon = (t, sel) => L.divIcon({ className: '', html: '<div class="tpin-wrap" style="--d:' + ((parseInt(t.id.slice(1), 10) % 9) * 0.33) + 's"><div class="tpin' + (sel ? ' sel' : '') + '">' + I(ONSITE.trade(t.trade).icon, 17) + '</div></div>', iconSize: [34, 34], iconAnchor: [17, 17] });
  const jIcon = (j, isNew) => L.divIcon({ className: '', html: '<div class="jpin' + (isNew ? ' new' : '') + '">' + I(ONSITE.trade(j.trade).icon, 16) + '</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
  const meIcon = () => L.divIcon({ className: '', html: '<div class="mepin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

  /* ---------- router ---------- */
  const stack = [];
  const top = () => stack[stack.length - 1];
  function build(name, params, opts) {
    const def = SCREENS[name];
    const el = document.createElement('section');
    el.className = 'scr' + (def.modal ? ' modal' : '');
    if (opts && opts.cls) el.classList.add(...opts.cls);
    if (opts && opts.before) $stack.insertBefore(el, opts.before); else $stack.appendChild(el);
    el.innerHTML = def.render(params || {});
    const entry = { name, params: params || {}, el, def, ctx: {} };
    def.mount && def.mount(el, entry.params, entry.ctx);
    return entry;
  }
  function destroy(e) { e.def.unmount && e.def.unmount(e.el, e.params, e.ctx); e.el.remove(); }
  function push(name, params) {
    const prev = top();
    const e = build(name, params, { cls: ['enter'] });
    e.el.getBoundingClientRect();
    requestAnimationFrame(() => { e.el.classList.remove('enter'); if (prev && !e.def.modal) prev.el.classList.add('under'); });
    stack.push(e);
    syncTabs();
  }
  function pop() {
    if (stack.length < 2) return;
    const cur = stack.pop();
    cur.el.classList.add('leave');
    top().el.classList.remove('under');
    refresh(top());
    setTimeout(() => destroy(cur), 520);
    syncTabs();
  }
  function setRoot(name, params, fade) {
    while (stack.length) destroy(stack.pop());
    const e = build(name, params, { cls: fade ? ['fade', 'enter'] : [] });
    if (fade) requestAnimationFrame(() => requestAnimationFrame(() => e.el.classList.remove('enter')));
    stack.push(e);
    syncTabs();
  }
  function refresh(e) {
    if (!e || e.def.static) return;
    if (e.def.refresh) return e.def.refresh(e.el, e.params, e.ctx);
    const sc = $('.scroll', e.el), y = sc ? sc.scrollTop : 0;
    e.el.innerHTML = e.def.render(e.params);
    e.def.mount && e.def.mount(e.el, e.params, e.ctx);
    const sc2 = $('.scroll', e.el); if (sc2) sc2.scrollTop = y;
  }

  /* ---------- tabs ---------- */
  const TABS = {
    customer: [['home', 'map', 'Explore'], ['jobs', 'briefcase', 'My jobs'], ['+post', 'plus', ''], ['inbox', 'chat', 'Messages'], ['cacct', 'user', 'Account']],
    trade: [['feed', 'search', 'Find work'], ['work', 'briefcase', 'My work'], ['+post', 'plus', ''], ['inbox', 'chat', 'Messages'], ['tacct', 'user', 'Account']],
  };
  function syncTabs() {
    const rootName = stack[0] && stack[0].name;
    $tabs.innerHTML = TABS[mode].map(([id, icon, label]) => id === '+post'
      ? '<button data-act="post" aria-label="Post a job"><span class="post">' + I('plus', 22) + '</span></button>'
      : '<button data-tab="' + id + '" class="' + (rootName === id ? 'on' : '') + '">' + I(icon, 22) + label + (tabDot(id) ? '<i class="dot"></i>' : '') + '</button>').join('');
    $tabs.classList.toggle('hide', stack.length > 1);
  }
  function tabDot(id) {
    const s = S(), me = ME();
    if (mode === 'trade' && id === 'work' && s.jobs.some((j) => j.customerId === me.tradeCustomerId && j.status === 'open' && j.applications.some((a) => !seenApps.has(j.id + '|' + a.traderId)))) return true;
    if (mode === 'customer' && id === 'jobs') return s.jobs.some((j) => j.customerId === me.customerId && j.status === 'open' && j.applications.some((a) => !seenApps.has(j.id + '|' + a.traderId)));
    if (mode === 'trade' && id === 'feed') return s.jobs.some((j) => !seenJobs.has(j.id) && j.status === 'open');
    return false;
  }

  /* ---------- sheets, toasts, confetti ---------- */
  const $dim = $('#dim'), $bs = $('#bsheet');
  function openSheet(html, mount) { $bs.innerHTML = html; $dim.classList.add('show'); $bs.classList.add('show'); mount && mount($bs); }
  function closeSheet() { $dim.classList.remove('show'); $bs.classList.remove('show'); }
  $dim.addEventListener('click', closeSheet);
  let toastTimer;
  function toast(text, link) {
    const t = $('#toast');
    t.innerHTML = OS_MARK(34) + '<div class="grow"><b><span>ON SITE</span><span>now</span></b><p>' + esc(text) + '</p></div>';
    t.onclick = () => { t.classList.remove('show'); if (link) go(link); };
    t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4200);
  }
  function confetti() {
    const c = $('#confetti'); c.innerHTML = '';
    for (let i = 0; i < 36; i++) {
      const p = document.createElement('i');
      p.style.left = (10 + Math.random() * 80) + '%';
      p.style.background = ['#FFDE00', '#F5F5EF', '#FFDE00', '#8E8A80'][i % 4];
      p.style.setProperty('--x', ((Math.random() - 0.5) * 220) + 'px');
      p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      p.style.animationDelay = (Math.random() * 0.25) + 's';
      c.appendChild(p);
    }
    setTimeout(() => { c.innerHTML = ''; }, 2400);
  }
  function go(link) {
    if (link && link.post) return push('community', { open: link.post });
    if (!link || !link.job) return;
    const j = ONSITE.job(link.job); if (!j) return;
    if (link.chat) return push('chat', { jobId: j.id, traderId: link.chat });
    push(sideFor(j) === 'c' ? 'cjob' : 'tjob', { id: j.id });
  }
  function countUp(el) {
    $$('[data-count]', el).forEach((n) => {
      const to = +n.dataset.count, pre = n.dataset.pre || '', t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 3); n.textContent = pre + Math.round(to * e).toLocaleString('en-GB'); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  /* ---------- shared pieces ---------- */
  function custStatus(j) {
    const t = j.hiredId && ONSITE.trader(j.hiredId);
    if (j.status === 'open') { const n = j.applications.length; return ['open', n ? n + ' application' + (n > 1 ? 's' : '') : 'Waiting for trades to apply']; }
    if (j.status === 'hired') return ['live', 'Booked with ' + first(t.name) + ', ' + ONSITE.dayLabel(j.scheduledFor) + ' ' + ONSITE.clock(j.scheduledFor)];
    if (j.status === 'onway') return ['live', first(t.name) + ' is on the way'];
    if (j.status === 'started') return ['live', 'Work in progress'];
    if (j.status === 'done') return ['done', j.review ? 'Completed, you gave ' + j.review.stars + ' stars' : j.pay && j.pay.state === 'held' ? 'Finished, release the payment' : 'Finished, leave a review'];
    if (j.status === 'cancelled') return ['done', 'Cancelled' + (j.pay && j.pay.refundAmount ? ', ' + ONSITE.money(j.pay.refundAmount) + ' refunded' : '')];
    if (j.status === 'expired') return ['done', 'Expired with no booking'];
    return ['done', j.status];
  }
  function custJobRow(j) {
    const [cls, text] = custStatus(j);
    const fresh = j.applications.some((a) => !seenApps.has(j.id + '|' + a.traderId));
    return '<button class="job" data-go="cjob" data-id="' + j.id + '">' + tic(j.trade) + '<div class="grow"><h3>' + esc(j.title) + '</h3><div class="status ' + cls + '"><i></i>' + esc(text) + (fresh ? ' <span style="color:var(--hi)">New</span>' : '') + '</div><div class="meta" style="margin-top:6px"><span>' + esc(ONSITE.trade(j.trade).name) + '</span><span>' + ONSITE.ago(j.postedAt) + '</span></div></div>' + I('next', 18, 'muted') + '</button>';
  }
  function tradeJobRow(j) {
    const me = meTrader();
    const d = ONSITE.miles(me.pos, j.pos);
    const mine = j.applications.find((a) => a.traderId === me.id);
    const isNew = !seenJobs.has(j.id);
    const c = ONSITE.customer(j.customerId);
    return '<button class="job' + (isNew ? ' newjob' : '') + '" data-go="tjob" data-id="' + j.id + '">' + tic(j.trade) + '<div class="grow"><h3>' + esc(j.title) + '</h3>' +
      '<div class="meta"><span>' + I('pin', 13) + esc(j.area) + ', ' + ONSITE.milesLabel(d) + '</span><span>' + ONSITE.ago(j.postedAt) + '</span>' + (c.kind === 'Trade' ? '<span>' + I('briefcase', 13) + 'Trade job</span>' : '') + '</div>' +
      '<div class="row" style="margin-top:9px;gap:10px"><b style="font-weight:600;font-size:14px">' + esc(ONSITE.priceLabel(j)) + '</b><span class="muted sm grow ell">' + esc(whenLabel(j)) + '</span>' +
      (mine ? '<span class="sm" style="color:var(--hi);font-weight:600">' + (j.hiredId === me.id ? 'Hired' : 'Applied') + '</span>' : '<span class="muted xs">' + j.applications.length + ' applied</span>') + '</div></div></button>';
  }
  function traderRow(t, from) {
    const d = ONSITE.miles(from, ppos(t));
    return '<button class="item" data-go="tprofile" data-id="' + t.id + '">' + av(t.name, t.tone, '', t.online) +
      '<div class="grow"><div class="row" style="gap:8px"><b class="ell" style="font-weight:600">' + esc(t.name) + '</b></div><div class="muted sm ell">' + esc(ONSITE.trade(t.trade).name) + ', ' + esc(t.business) + '</div>' +
      '<div class="meta" style="margin-top:4px">' + stars(t.rating, t.reviews) + '<span>' + ONSITE.milesLabel(d) + '</span><span class="av-ok">' + esc(ONSITE.availLabel(t)) + '</span></div></div></button>';
  }
  function appCard(j, a) {
    const t = ONSITE.trader(a.traderId), key = j.id + '|' + a.traderId, fresh = !seenApps.has(key);
    seenApps.add(key);
    const d = ONSITE.miles(mePos(), t.pos);
    return '<div class="app' + (fresh ? ' arrive' : '') + '">' +
      '<div class="row">' + av(t.name, t.tone, '', t.online) + '<div class="grow"><b style="font-weight:600">' + esc(t.name) + '</b><div class="muted sm ell">' + esc(t.business) + '</div><div class="meta" style="margin-top:4px">' + stars(t.rating, t.reviews) + '<span>' + ONSITE.milesLabel(d) + '</span></div></div>' +
      '<div class="q">' + ONSITE.money(a.quote) + '<small>' + (j.dayRate ? 'a day' : 'quoted') + '</small></div></div>' +
      '<p>' + esc(a.message) + '</p>' +
      '<div class="meta" style="margin:-4px 0 14px">' + verified + (t.accred ? '<span>' + esc(t.accred) + '</span>' : '') + '<span>' + t.jobsDone + ' jobs</span>' + founding(t) + '</div>' +
      '<div class="acts"><button class="star-btn ' + (a.status === 'shortlisted' ? 'on' : '') + '" data-act="shortlist" data-job="' + j.id + '" data-t="' + t.id + '" aria-label="Shortlist">' + I('star', 18) + '</button>' +
      '<button class="btn dk sm" data-go="tprofile" data-id="' + t.id + '" data-job="' + j.id + '">Profile</button>' +
      '<button class="btn dk sm" data-go="chat" data-job="' + j.id + '" data-t="' + t.id + '">Message</button>' +
      '<button class="btn hi sm" data-act="hire" data-job="' + j.id + '" data-t="' + t.id + '">Hire</button></div></div>';
  }
  const REVIEW_BANK = [
    ['Claire W.', 5, 'Turned up when he said he would, kept us updated and left the place spotless.'],
    ['Mike R.', 5, 'Fair price, quality work and no upselling. Booked again for next month.'],
    ['Anita P.', 4, 'Good job overall. Needed a second visit for a part but sorted it quickly.'],
    ['Joe H.', 5, 'Really knows his stuff. Explained everything and gave us options.'],
  ];
  function reviewsFor(t) {
    const real = S().jobs.filter((j) => j.hiredId === t.id && j.review && !j.review.hidden).sort((a, b) => b.review.at - a.review.at)
      .map((j) => [shortName(ONSITE.customer(j.customerId).name), j.review.stars, j.review.text, ONSITE.ago(j.review.at), j.review.reply]);
    const extra = t.reviews ? REVIEW_BANK.slice(0, Math.max(0, 3 - real.length)).map((r, i) => r.concat([(i + 2) + ' weeks ago'])) : [];
    return real.concat(extra);
  }
  function tracker(j) {
    const order = ['hired', 'onway', 'started', 'done'], idx = order.indexOf(j.status);
    return '<div class="track">' + ['Booked', 'On the way', 'Working', 'Done'].map((l, i) => '<div class="' + (i <= idx ? 'done' : '') + '"><b></b><span>' + l + '</span></div>').join('') + '</div>';
  }

  /* ---------- screens ---------- */
  const SCREENS = {};

  /* Customer: explore map */
  SCREENS.home = {
    render() {
      const me = meCustomer();
      const tradesOnline = ONSITE.TRADES.filter((tr) => S().traders.some((t) => t.trade === tr.id && t.online && t.status === 'verified'));
      return '<div class="mapwrap"><div class="lmap"></div></div>' +
        '<div class="hometop"><div class="hello">' + OS_BADGE(42) + '<div class="grow"><div class="muted sm">' + greet() + '</div><h1>' + esc(first(me.name)) + '</h1></div><span class="bellslot">' + bell('customer') + '</span></div>' +
        '<button class="urgentbar" data-act="urgent"><i></i><span class="grow">Emergency? <b>Get someone now</b></span>' + I('next', 15) + '</button>' +
        '<button class="searchbar" data-act="post">' + I('search', 20) + 'What do you need doing?</button>' +
        '<div class="chips">' + [['all', 'hammer', 'All trades']].concat(tradesOnline.map((t) => [t.id, t.icon, t.name])).map(([id, ic, n]) => '<button class="chip ' + (ui.homeFilter === id ? 'on' : '') + '" data-act="hfilter" data-id="' + id + '">' + I(ic, 16) + esc(n) + '</button>').join('') + '</div></div>' +
        '<div class="peekcard" id="peek"></div>' +
        '<div class="sheet" id="hsheet"><div class="grab"><h2 id="hcount"></h2><div class="muted sm" style="margin-top:3px">Verified, insured and available now near ' + esc(me.area) + '. Locations are approximate.</div></div>' +
        '<div class="scroll"><div class="pad"><button class="btn hi block" data-act="post" style="margin:12px 0 4px">' + I('plus', 20) + 'Post a job, it\'s free</button><div class="list" id="hlist"></div></div></div></div>';
    },
    mount(el, p, ctx) {
      ctx.map = makeMap($('.lmap', el), [mePos()[0] - 0.012, mePos()[1]], 13.25);
      L.marker(mePos(), { icon: meIcon(), interactive: false }).addTo(ctx.map);
      ctx.markers = new Map();
      ctx.map.on('click', () => { if (ui.sel && ctx.sheetTo) ctx.sheetTo('peek'); ui.sel = null; $('#peek', el).classList.remove('show'); paintMarkers(el, ctx); });
      sheetDrag(el, ctx);
      this.refresh(el, p, ctx, true);
      ctx.drift = setInterval(() => drift(ctx), 3200);
    },
    unmount(el, p, ctx) { clearInterval(ctx.drift); ctx.map && ctx.map.remove(); },
    refresh(el, p, ctx) {
      const list = visibleTraders();
      $('#hcount', el).textContent = list.length + (list.length === 1 ? ' trade' : ' trades') + ' available near you';
      $('#hlist', el).innerHTML = list.slice(0, 30).map((t) => traderRow(t, mePos())).join('') || '<div class="empty">No one online for this trade right now. Post the job and we\'ll send it to them.</div>';
      $('.bellslot', el).innerHTML = bell('customer');
      $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.id === ui.homeFilter));
      paintMarkers(el, ctx);
    },
  };
  function visibleTraders() {
    const from = mePos();
    return S().traders.filter((t) => t.status === 'verified' && t.online && (ui.homeFilter === 'all' || t.trade === ui.homeFilter))
      .sort((a, b) => ONSITE.miles(from, a.pos) - ONSITE.miles(from, b.pos));
  }
  function paintMarkers(el, ctx) {
    const vis = new Set(visibleTraders().map((t) => t.id));
    ctx.markers.forEach((m, id) => { if (!vis.has(id)) { m.remove(); ctx.markers.delete(id); } });
    vis.forEach((id) => {
      const t = ONSITE.trader(id);
      let m = ctx.markers.get(id);
      if (!m) {
        m = L.marker(ppos(t), { icon: tIcon(t, ui.sel === id) }).addTo(ctx.map);
        m.on('click', (e) => { L.DomEvent.stopPropagation(e); ui.sel = id; showPeek(el, t); paintMarkers(el, ctx); });
        m._sel = ui.sel === id; ctx.markers.set(id, m);
      } else if (m._sel !== (ui.sel === id)) { m.setIcon(tIcon(t, ui.sel === id)); m._sel = ui.sel === id; }
    });
  }
  function drift(ctx) {
    if (document.hidden) return;
    ctx.markers.forEach((m, id) => {
      if (Math.random() < 0.55 || id === ui.sel) return;
      const t = ONSITE.trader(id), from = m.getLatLng(), base = ppos(t);
      const to = L.latLng(base[0] + (Math.random() - 0.5) * ONSITE.CELL[0] * 0.5, base[1] + (Math.random() - 0.5) * ONSITE.CELL[1] * 0.5);
      const t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / 2800), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; m.setLatLng([from.lat + (to.lat - from.lat) * e, from.lng + (to.lng - from.lng) * e]); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  function showPeek(el, t) {
    const pk = $('#peek', el), e = stack[0];
    if (e && e.ctx.sheetTo) e.ctx.sheetTo('low');
    pk.style.bottom = ((BARE ? 62 : 92) + 12) + 'px';
    pk.innerHTML = '<div class="row">' + av(t.name, t.tone, '', true) + '<div class="grow"><b style="font-weight:600">' + esc(t.name) + '</b><div class="muted sm ell">' + esc(ONSITE.trade(t.trade).name) + ', ' + esc(t.business) + '</div><div class="meta" style="margin-top:4px">' + stars(t.rating, t.reviews) + '<span>' + ONSITE.milesLabel(ONSITE.miles(mePos(), ppos(t))) + '</span>' + tick(t) + '</div></div></div>' +
      '<div class="privnote">' + I('lock', 13) + 'Shown within about ' + (t.privacy || 0.2) + ' miles. Exact location is never shared.</div>' +
      '<div class="row" style="margin-top:14px;gap:8px"><button class="btn dk sm" style="flex:1" data-go="tprofile" data-id="' + t.id + '">View profile</button><button class="btn hi sm" style="flex:1" data-act="post" data-trade="' + t.trade + '" data-invite="' + t.id + '">Ask for a quote</button></div>';
    pk.classList.add('show');
  }
  function sheetDrag(el, ctx) {
    const sh = $('#hsheet', el), grab = $('.grab', sh);
    const peekY = () => sh.offsetHeight - (BARE ? 214 : 236);
    ctx.sheetTo = (m) => set(m === 'low' ? sh.offsetHeight - (BARE ? 62 : 92) : peekY(), true);
    const set = (y, anim) => { sh._y = y; sh.style.transition = anim ? '' : 'none'; sh.style.transform = 'translateY(' + y + 'px)'; };
    requestAnimationFrame(() => set(peekY(), false));
    setTimeout(() => set(peekY(), true), 650);
    let y0 = null, s0 = 0, moved = 0;
    grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; s0 = sh._y || 0; moved = 0; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointermove', (e) => { if (y0 == null) return; const dy = e.clientY - y0; moved = Math.max(moved, Math.abs(dy)); set(Math.max(0, Math.min(peekY() + 60, s0 + dy)), false); });
    grab.addEventListener('pointerup', (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0; y0 = null;
      if (moved < 6) set((sh._y || 0) > 10 ? 0 : peekY(), true);
      else set(dy < 0 ? 0 : peekY(), true);
      $('#peek', el).classList.remove('show');
    });
  }

  /* Customer: my jobs */
  SCREENS.jobs = {
    render() {
      const mine = S().jobs.filter((j) => j.customerId === ME().customerId);
      const act = mine.filter((j) => (j.status !== 'done' || !j.review) && j.status !== 'cancelled'), past = mine.filter((j) => (j.status === 'done' && j.review) || j.status === 'cancelled');
      const list = ui.jobsSeg === 'active' ? act : past;
      return '<div class="top"><div class="grow"><h1>My jobs</h1></div>' + bell('customer') + '<button class="ib" data-act="post" style="background:var(--hi);color:var(--hi-ink)">' + I('plus', 20) + '</button></div>' +
        '<div class="pad" style="margin-bottom:6px"><div class="seg"><button class="' + (ui.jobsSeg === 'active' ? 'on' : '') + '" data-act="jseg" data-id="active">Active (' + act.length + ')</button><button class="' + (ui.jobsSeg === 'past' ? 'on' : '') + '" data-act="jseg" data-id="past">Completed (' + past.length + ')</button></div></div>' +
        '<div class="scroll"><div class="pad list">' + (list.map(custJobRow).join('') || '<div class="empty">Nothing here yet.</div>') + '</div>' +
        '<div class="pad"><div class="card" style="margin-top:16px;display:flex;gap:14px;align-items:center">' + OS_MARK(40) + '<div class="grow"><b style="font-weight:600">Free to post. Pay safely when you book.</b><div class="muted sm">You pay through ON SITE when you book. We hold the money until you\'re happy the job is done.</div></div></div></div></div>';
    },
  };

  /* Customer: job detail */
  SCREENS.cjob = {
    render(p) {
      const j = ONSITE.job(p.id); if (!j) return '';
      const [cls, text] = custStatus(j);
      let body = '';
      if (j.status === 'expired') {
        body = '<div class="card" style="margin-top:16px"><b style="font-weight:600">No one was booked</b><p class="muted sm" style="margin-top:4px">Jobs come down after ' + ONSITE.settings().jobExpiryDays + ' days so trades only see work that\'s still wanted. Repost it and it goes back out to everyone nearby.</p><button class="btn hi block" style="margin-top:14px" data-act="repost" data-job="' + j.id + '">' + I('refresh', 18) + 'Repost this job</button></div>';
      } else if (j.status === 'cancelled') {
        body = '<div class="card" style="margin-top:16px"><b style="font-weight:600">Booking cancelled</b><p class="muted sm" style="margin-top:4px">' + (j.cancel && j.cancel.by === 'customer' ? 'You cancelled' : 'The trade cancelled') + ' ' + ONSITE.ago(j.cancel ? j.cancel.at : Date.now()).toLowerCase() + (j.cancel && j.cancel.reason ? '. Reason: ' + esc(j.cancel.reason) : '') + '.</p></div>' + payCard(j, 'c') +
          '<button class="btn hi block" style="margin-top:14px" data-act="repost" data-job="' + j.id + '">Post it again</button>';
      } else if (j.status === 'open') {
        const apps = j.applications.slice().sort((a, b) => (b.status === 'shortlisted') - (a.status === 'shortlisted') || a.at - b.at);
        const near = S().traders.filter((t) => t.trade === j.trade && t.status === 'verified' && ONSITE.miles(t.pos, j.pos) < 12).length;
        const shareText = (j.dayRate ? ONSITE.trade(j.trade).name + ' needed, ' + j.area + ', ' + whenLabel(j).toLowerCase() + ', ' + ONSITE.money(j.dayRate) + ' a day.' : j.title + ' in ' + j.area + '.') + ' Apply free on ON SITE: onsitetrades.app/j/' + j.ref;
        body = (j.repeat ? '<div class="note" style="margin-top:14px">' + I('refresh', 17) + '<span>Reposts every Monday at 7am. Your team sees it first.</span></div>' : '') +
          '<a class="sharebar" href="' + share(shareText) + '" target="_blank" rel="noopener" data-act="sharejob">' + I('send', 18) + '<div class="grow"><b>Share to your WhatsApp groups</b><span>More eyes, faster replies. Free to apply.</span></div>' + I('next', 16) + '</a>' +
          '<div class="h2">Applications<small>' + (apps.length ? apps.length + ' so far' : '') + '</small></div>' +
          (apps.length ? apps.map((a) => appCard(j, a)).join('') : '') +
          (apps.length < 3 ? '<div class="radar" style="height:' + (apps.length ? 150 : 200) + 'px"><i></i><i></i><i></i><div class="core">' + I(ONSITE.trade(j.trade).icon, 28) + '</div></div><p class="muted sm" style="text-align:center;margin-top:-4px">Sent to ' + near + ' verified ' + esc(ONSITE.trade(j.trade).name.toLowerCase()) + (near === 1 ? '' : 's') + ' near ' + esc(j.area) + '. Most jobs get their first application within the hour.</p>' : '');
      } else {
        const t = ONSITE.trader(j.hiredId);
        body = tracker(j) +
          '<div class="card" style="margin-top:14px"><div class="row">' + av(t.name, t.tone) + '<div class="grow"><b style="font-weight:600">' + esc(t.name) + '</b><div class="muted sm">' + esc(t.business) + '</div><div class="meta" style="margin-top:4px">' + stars(t.rating, t.reviews) + verified + '</div></div><div class="q" style="font-family:var(--display);font-weight:600;font-size:22px;text-align:right">' + ONSITE.money(j.agreed) + '<div class="muted" style="font:500 11px var(--body)">agreed</div></div></div>' +
          (j.status !== 'done' && j.scheduledFor ? '<div class="row" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line)">' + I('clock', 18, 'muted') + '<span class="grow">' + ONSITE.dayLabel(j.scheduledFor) + ' at ' + ONSITE.clock(j.scheduledFor) + '</span></div>' : '') +
          '<div class="row" style="margin-top:14px;gap:8px"><button class="btn dk sm" style="flex:1" data-go="chat" data-job="' + j.id + '" data-t="' + t.id + '">' + I('chat', 17) + 'Message</button><button class="btn dk sm" style="flex:1" data-act="call" data-t="' + t.id + '">' + I('phone', 17) + 'Call</button></div></div>';
        body += payCard(j, 'c');
        if (j.pay && j.pay.state === 'held') body += '<button class="btn ' + (j.status === 'done' ? 'hi' : 'line') + ' block" style="margin-top:12px" data-act="release" data-job="' + j.id + '">' + (j.status === 'done' ? 'Job done? Release ' + ONSITE.money(j.pay.total) : 'Mark it finished and release ' + ONSITE.money(j.pay.total)) + '</button>';
        else if (j.status !== 'done') body += '<button class="btn line block" style="margin-top:12px" data-act="cdone" data-job="' + j.id + '">Mark the job as finished</button>';
        if (['hired', 'onway'].includes(j.status)) body += '<button class="btn block" style="margin-top:6px;color:var(--muted)" data-act="cancelask" data-job="' + j.id + '">Cancel booking</button>';
        body += '<button class="btn block" style="margin-top:2px;color:var(--muted)" data-act="report" data-job="' + j.id + '">' + I('flag', 16) + 'Report a problem</button>';
        if (j.status === 'done' && !j.review && !(j.pay && j.pay.state === 'held')) body += '<div class="card" style="margin-top:14px;text-align:center"><h3 style="font-size:19px">How did ' + esc(first(t.name)) + ' do?</h3><p class="muted sm" style="margin-top:4px">Your review helps other people hire with confidence.</p><div class="rstars" id="rstars">' + [1, 2, 3, 4, 5].map((n) => '<button data-act="rstar" data-n="' + n + '">' + I('star', 34) + '</button>').join('') + '</div><label class="fld" style="margin-top:4px;text-align:left"><textarea id="rtext" placeholder="What went well?" style="min-height:80px"></textarea></label><button class="btn hi block" style="margin-top:12px" data-act="review" data-job="' + j.id + '" disabled id="rsend">Post review</button></div>';
        if (j.review) body += '<div class="card" style="margin-top:14px"><div class="row"><b class="grow" style="font-weight:600">Your review</b><span class="stars">' + '★★★★★'.slice(0, j.review.stars).split('').map(() => I('star', 15)).join('') + '</span></div><p class="t2" style="margin-top:8px;font-size:14px">' + esc(j.review.text) + '</p></div>';
      }
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t">' + esc(j.ref) + '</div><button class="ib ghost">' + I('settings', 19) + '</button></div>' +
        '<div class="scroll"><div class="pad"><div class="row" style="gap:10px;margin:6px 0 12px">' + tic(j.trade, 's') + '<span class="muted sm">' + esc(ONSITE.trade(j.trade).name) + '</span></div>' +
        '<h1 style="font-size:26px">' + esc(j.title) + '</h1><div class="status ' + cls + '" style="margin:10px 0 18px"><i></i>' + esc(text) + '</div>' +
        (j.status === 'open' || j.status === 'expired' || (j.status === 'cancelled' && !j.agreed)
          ? '<div class="kv"><div><span>' + (j.hourly ? 'Pay' : j.dayRate ? 'Day rate' : 'Budget') + '</span><b>' + esc(ONSITE.priceLabel(j)) + '</b></div><div><span>When</span><b>' + esc(whenLabel(j)) + '</b></div><div><span>Where</span><b>' + esc(j.area + ', ' + j.postcode.split(' ')[0]) + '</b></div><div><span>Posted</span><b>' + ONSITE.ago(j.postedAt) + '</b></div></div>'
          : '<div class="kv"><div><span>' + (j.status === 'done' ? 'Finished' : 'Booked for') + '</span><b>' + esc(j.status === 'done' ? ONSITE.dayLabel(j.doneAt || Date.now()) : ONSITE.dayLabel(j.scheduledFor) + ', ' + ONSITE.clock(j.scheduledFor)) + '</b></div><div><span>Agreed</span><b>' + ONSITE.money(j.agreed) + (j.dayRate ? ' a day' : '') + '</b></div><div><span>Where</span><b>' + esc(j.area + ', ' + j.postcode.split(' ')[0]) + '</b></div><div><span>Reference</span><b>' + esc(j.ref) + '</b></div></div>') +
        (j.desc ? '<p class="t2" style="margin-top:14px;font-size:14.5px">' + esc(j.desc) + '</p>' : '') +
        (j.photos && j.photos.length ? '<div class="photos" style="margin-top:14px">' + j.photos.map((s) => '<div class="ph" style="background-image:url(' + s + ')"></div>').join('') + '</div>' : '') +
        (j.status !== 'open' && j.status !== 'done' ? '<div class="note">' + I('lock', 16) + '<span>Your address, ' + esc(j.address || '') + ', ' + esc(j.postcode) + ', is shared only with ' + esc(first(ONSITE.trader(j.hiredId).name)) + '.</span></div>' : '') +
        body + '</div></div>';
    },
    mount() { syncTabs(); },
  };
  /* The payment record on a booking. side 'c' is the person paying, 't' the trade doing the work. */
  function payCard(j, side) {
    const p = j.pay; if (!p) return '';
    const [cls, label] = payState(p);
    const extras = (j.extras || []).reduce((a, x) => a + x.amount, 0);
    const pct = Math.round((p.fee / Math.max(1, p.amount)) * 100);
    const rows = side === 'c'
      ? [['Booking', ONSITE.money(p.amount - extras)]].concat((j.extras || []).map((x) => ['Extra: ' + x.text, ONSITE.money(x.amount)])).concat(p.customerFee ? [['ON SITE fee', ONSITE.money(p.customerFee)]] : []).concat(p.deposit ? [['Deposit paid at booking', ONSITE.money(p.deposit)], ['Balance at sign-off', ONSITE.money(p.total - p.deposit)]] : []).concat([['Paid with', p.method]])
      : [['Booking total', ONSITE.money(p.amount)]].concat(p.tradeFee ? [['ON SITE fee (' + pct + '%)', '-' + ONSITE.money(p.tradeFee)]] : [['ON SITE fee', 'Paid by the customer']]).concat(p.deposit ? [['Deposit', ONSITE.money(p.deposit) + (p.depositReleased ? ', paid to you' : ', released when you start')]] : []).concat([['You receive', ONSITE.money(p.payout)]]);
    if (p.state === 'refunded') rows.push(['Refunded', ONSITE.money(p.refundAmount != null ? p.refundAmount : p.total)]);
    if (p.kept) rows.push([side === 'c' ? 'Kept by the trade (late cancellation)' : 'You keep (late cancellation)', ONSITE.money(p.kept)]);
    if (p.partial) rows.push(['Part refund', ONSITE.money(p.refundAmount)]);
    const msg = p.state === 'held' ? (side === 'c' ? 'Held by ON SITE. Released to ' + esc(first(ONSITE.trader(j.hiredId).name)) + ' when you confirm the work is done.' : 'Held by ON SITE. Paid to you when the job is signed off.') : p.state === 'refunded' ? 'Refunded to the card it was paid with.' : side === 'c' ? 'Receipt saved to your account.' : 'Paid to your bank account.';
    return '<div class="card paycard" style="margin-top:14px"><div class="row"><div class="tic s">' + I('pound', 17) + '</div><div class="grow"><b style="font-weight:600">Payment</b><div class="pstate ' + cls + '"><i></i>' + label + '</div></div><div class="q" style="font-family:var(--display);font-weight:700;font-size:20px">' + ONSITE.money(side === 'c' ? p.total : p.payout) + '</div></div>' +
      '<div class="plines">' + rows.map(([a, b]) => '<div><span>' + esc(a) + '</span><b>' + esc(b) + '</b></div>').join('') + '</div>' +
      '<p class="muted xs" style="margin-top:10px">' + msg + '</p>' +
      '<button class="linkbtn" data-act="receipt" data-job="' + j.id + '">' + I('receipt', 15) + 'View receipt</button></div>';
  }

  /* Trader profile (seen by customers, and by Dan as his public profile) */
  SCREENS.tprofile = {
    render(p) {
      const t = ONSITE.trader(p.id), j = p.job && ONSITE.job(p.job);
      const app = j && j.applications.find((a) => a.traderId === t.id);
      const revs = reviewsFor(t);
      const own = mode === 'trade';
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t"></div><button class="ib ghost">' + I('send', 19) + '</button></div>' +
        '<div class="scroll"><div class="phero">' + (!own ? '<button class="ib savebtn' + ((S().saved || []).includes(t.id) ? ' on' : '') + '" data-act="savetrade" data-t="' + t.id + '" aria-label="Save">' + I('star', 19) + '</button>' : '') + av(t.name, t.tone, 'lg', t.online) + '<h1>' + esc(t.name) + '</h1><div class="muted" style="margin-top:4px">' + esc(ONSITE.trade(t.trade).name) + ', ' + esc(t.business) + '</div>' +
        '<div class="row" style="justify-content:center;gap:14px;margin-top:10px">' + stars(t.rating, t.reviews) + tick(t) + '</div>' +
        '<div class="muted sm" style="margin-top:8px">' + esc(ONSITE.availLabel(t)) + '</div>' +
        (t.founding ? '<div style="margin-top:10px">' + founding(t, true) + '</div>' : '') +
        '<div class="figs"><div><b>' + t.jobsDone + '</b><span>Jobs done</span></div><div><b>' + t.years + ' yrs</b><span>In the trade</span></div><div><b>' + t.responseMins + ' min</b><span>Replies in</span></div></div></div>' +
        '<div class="pad"><div class="h2">Track record</div><div class="kv rel"><div><span>Turned up</span><b>' + (t.jobsDone ? Math.round(100 * t.jobsDone / (t.jobsDone + (t.noShows || 0))) + '% of bookings' : 'No bookings yet') + '</b></div><div><span>Cancelled by them</span><b>' + (t.cancellations || 0) + '</b></div><div><span>Repeat customers</span><b>' + (t.repeatPct || 0) + '%</b></div><div><span>Last job</span><b>' + (function () { const l = S().jobs.filter((x) => x.hiredId === t.id && x.doneAt).sort((a, b) => b.doneAt - a.doneAt)[0]; return l ? ONSITE.ago(l.doneAt) : 'Not yet'; })() + '</b></div></div>' +
        ((t.gallery || []).length ? '<div class="h2">Recent work<small>' + t.gallery.length + ' photos</small></div><div class="photos">' + t.gallery.map((u) => '<div class="ph" style="background-image:url(' + u + ')"></div>').join('') + '</div>' : '') + '</div>' +
        '<div class="pad"><div class="h2">What we checked</div><div class="list">' +
        t.docs.map((d) => '<div class="check">' + I(d.status === 'approved' ? 'shield' : 'clock', 20) + '<div><b>' + esc(d.type === 'Accreditation' ? d.detail : d.type === 'Photo ID' ? 'Identity checked' : 'Insurance checked') + '</b><span>' + esc(d.type === 'Accreditation' ? 'Membership confirmed with the scheme. Earns the blue Qualified tick.' : d.detail) + '</span></div></div>').join('') +
        '<div class="check">' + I('briefcase', 20) + '<div><b>' + esc(t.business_type || 'Sole trader') + '</b><span>' + (t.business_type === 'Limited company' ? 'Checked against Companies House' : 'Trading name and address checked') + '</span></div></div>' +
        (t.tick !== 'qualified' ? '<div class="check">' + I('star', 20) + '<div><b>' + t.years + ' years on the tools</b><span>Experience checked with references and past work. Earns the orange Experienced tick.</span></div></div>' : '') +
        '<div class="check">' + I('lock', 20) + '<div><b>Based near ' + esc(t.area) + '</b><span>Shown on the map within about ' + (t.privacy || 0.2) + ' miles. Travels up to ' + (t.travel || 10) + ' miles. Member since ' + esc(t.since) + '</span></div></div></div>' +
        '<p class="muted xs" style="margin-top:8px">Ticks show what was checked. They don\'t replace a quote or a look at the work.</p>' +
        '<div class="h2">About</div><p class="t2" style="font-size:14.5px">' + esc(t.about) + '</p>' +
        (t.dayRate ? '<p class="muted sm" style="margin-top:10px">Day rate from ' + ONSITE.money(t.dayRate) + '</p>' : '') +
        '<div class="h2">Reviews<small>' + t.reviews + ' total</small></div><div class="list">' +
        (revs.length ? revs.map((r) => '<div class="rev"><div class="row"><b class="grow" style="font-weight:600">' + esc(r[0]) + '</b><span class="stars">' + Array.from({ length: r[1] }, () => I('star', 13)).join('') + '</span></div><p>' + esc(r[2]) + '</p><div class="muted xs" style="margin-top:6px">' + esc(r[3]) + ' · Booked and paid through ON SITE</div>' + (r[4] ? '<div class="reply"><b>' + esc(first(t.name)) + ' replied</b><p>' + esc(r[4].text) + '</p></div>' : '') + '</div>').join('') : '<p class="muted sm" style="padding:10px 0">No reviews yet.</p>') +
        '</div><p class="muted xs" style="margin-top:10px">Only people who booked and paid through ON SITE can leave a review. No-shows and problems can be reported on any booking.</p></div></div>' +
        (own ? (t.id !== ME().traderId ? '<div class="bottombar">' + (inTeam(t.id) ? '<button class="btn dk" disabled>' + I('check', 18) + 'In My Team</button>' : '<button class="btn dk" data-act="teamadd" data-t="' + t.id + '">' + I('team', 18) + 'Add to My Team</button>') + '<button class="btn hi" data-act="crewbook" data-t="' + t.id + '">Book ' + esc(first(t.name)) + '</button></div>' : '') : '<div class="bottombar">' + (app && j.status === 'open'
          ? '<button class="btn dk" data-go="chat" data-job="' + j.id + '" data-t="' + t.id + '">Message</button><button class="btn hi" data-act="hire" data-job="' + j.id + '" data-t="' + t.id + '">Hire for ' + ONSITE.money(app.quote) + '</button>'
          : '<button class="btn hi" data-act="post" data-trade="' + t.trade + '" data-invite="' + t.id + '">Ask ' + esc(first(t.name)) + ' for a quote</button>') + '</div>');
    },
  };

  /* Messages */
  function threadsFor() {
    const s = S(), me = ME(), out = [];
    Object.keys(s.threads).forEach((k) => {
      const [jobId, traderId] = k.split('|'); const j = ONSITE.job(jobId); const msgs = s.threads[k];
      if (!j || !msgs.length) return;
      if (mode === 'customer' && j.customerId !== me.customerId) return;
      if (mode === 'trade' && traderId !== me.traderId && j.customerId !== me.tradeCustomerId) return;
      out.push({ j, t: ONSITE.trader(traderId), last: msgs[msgs.length - 1] });
    });
    return out.sort((a, b) => b.last.at - a.last.at);
  }
  SCREENS.inbox = {
    render() {
      const th = threadsFor();
      return '<div class="top"><div class="grow"><h1>Messages</h1></div>' + bell(mode) + '</div>' +
        '<div class="scroll"><div class="pad list">' + (th.map(({ j, t, last }) => {
          const sd = sideFor(j), other = sd === 'c' ? { name: t.name, tone: t.tone } : { name: ONSITE.customer(j.customerId).name, tone: '#2E2F2A' };
          const txt = last.kind === 'quote' ? 'Quote, ' + ONSITE.money(last.amount) : last.text;
          return '<button class="item" data-go="chat" data-job="' + j.id + '" data-t="' + t.id + '">' + av(other.name, other.tone) + '<div class="grow"><div class="row"><b class="grow ell" style="font-weight:600">' + esc(sd === 'c' ? other.name : shortName(other.name)) + '</b><span class="muted xs">' + ONSITE.ago(last.at) + '</span></div><div class="muted xs ell" style="margin:1px 0 2px">' + esc(j.title) + '</div><div class="t2 sm ell">' + (last.from === sd ? 'You: ' : '') + esc(txt) + '</div></div></button>';
        }).join('') || '<div class="empty">No messages yet. Conversations start when a trade applies to your job.</div>') + '</div></div>';
    },
  };
  SCREENS.chat = {
    render(p) {
      const j = ONSITE.job(p.jobId), t = ONSITE.trader(p.traderId);
      const sd = sideFor(j), other = sd === 'c' ? { name: t.name, tone: t.tone, sub: t.business } : { name: ONSITE.customer(j.customerId).name, tone: '#2E2F2A', sub: j.area };
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t row" style="justify-content:center;gap:10px">' + av(other.name, other.tone, 's') + '<div style="text-align:left;min-width:0"><div class="ell">' + esc(sd === 'c' ? other.name : shortName(other.name)) + '</div><div class="muted xs ell" style="font-weight:500">' + esc(j.title) + '</div></div></div><button class="ib ghost" data-act="call" data-t="' + t.id + '">' + I('phone', 19) + '</button></div>' +
        '<div class="msgs" id="msgs"></div>' +
        '<div class="composer">' + (sd === 't' ? (j.hiredId === t.id && j.status !== 'done' ? '<button class="ib" data-act="change" data-job="' + j.id + '" aria-label="Ask to add extra work or time">' + I('plus', 20) + '</button>' : '<button class="ib" data-act="quote" data-job="' + j.id + '" aria-label="Send a quote">' + I('pound', 20) + '</button>') : '') +
        '<input id="cinput" placeholder="Message" autocomplete="off"><button class="send" data-act="send" data-job="' + j.id + '" data-t="' + t.id + '">' + I('send', 19) + '</button></div>';
    },
    mount(el, p, ctx) {
      ctx.count = 0;
      this.refresh(el, p, ctx);
      $('#cinput', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMsg(el, p); });
    },
    refresh(el, p, ctx) {
      const j = ONSITE.job(p.jobId), msgs = ONSITE.thread(p.jobId, p.traderId), side = sideFor(j);
      const box = $('#msgs', el);
      const typing = S().sims.some((x) => x.kind === 'reply' && x.jobId === p.jobId && x.traderId === p.traderId) && side === 'c';
      box.innerHTML = msgs.map((m, i) => {
        const anim = i >= ctx.count ? '' : ' style="animation:none"';
        if (m.from === 'sys') return '<div class="bub sys"' + anim + '>' + esc(m.text) + '</div>';
        const who = m.from === side ? 'me' : 'them';
        if (m.kind === 'quote') return '<div class="qcard ' + who + '"' + anim + '><div class="muted xs" style="font-weight:600;letter-spacing:.04em">QUOTE</div><div class="amt">' + ONSITE.money(m.amount) + '</div><p>' + esc(m.text) + '</p>' +
          (m.accepted ? '<div class="ok">' + I('check', 16) + 'Accepted</div>' : (who === 'them' && side === 'c' && j.status === 'open' ? '<button class="btn hi sm block" data-act="accept" data-job="' + j.id + '" data-t="' + p.traderId + '" data-i="' + i + '">Accept quote</button>' : '<div class="muted sm">Waiting for a reply</div>')) + '</div>';
        if (m.kind === 'change') return '<div class="qcard ' + who + '"' + anim + '><div class="muted xs" style="font-weight:600;letter-spacing:.04em">CHANGE TO THE JOB</div><div class="amt">+' + ONSITE.money(m.amount) + '</div><p>' + esc(m.text) + '</p>' +
          (m.approved ? '<div class="ok">' + I('check', 16) + 'Approved and added to the payment</div>' : (who === 'them' && side === 'c' ? '<button class="btn hi sm block" data-act="approve" data-job="' + j.id + '" data-t="' + p.traderId + '" data-i="' + i + '">Approve and pay ' + ONSITE.money(m.amount) + '</button>' : '<div class="muted sm">Waiting for approval. Nothing is added until it\'s approved.</div>')) + '</div>';
        return '<div class="bub ' + who + '"' + anim + '>' + esc(m.text) + '<time>' + ONSITE.clock(m.at) + '</time></div>';
      }).join('') + (typing ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
      ctx.count = msgs.length;
      box.scrollTop = box.scrollHeight;
    },
  };
  function sendMsg(el, p) {
    const inp = $('#cinput', el), v = inp.value.trim(); if (!v) return;
    inp.value = '';
    ONSITE.message(p.jobId, p.traderId, sideFor(ONSITE.job(p.jobId)), v);
  }

  /* Customer: account */
  SCREENS.cacct = {
    render() {
      const c = meCustomer();
      return '<div class="top"><div class="grow"><h1>Account</h1></div></div><div class="scroll"><div class="pad">' +
        '<div class="row" style="padding:6px 0 18px">' + av(c.name, '#33302A', 'lg') + '<div><h2 style="font-size:22px">' + esc(c.name) + '</h2><div class="muted sm">' + esc(c.kind + ', ' + c.area + ' ' + c.postcode.split(' ')[0]) + '</div><div class="meta" style="margin-top:6px">' + custRating(c) + '</div></div></div>' +
        '<button class="card row" data-act="mode" data-mode="trade" style="width:100%;text-align:left">' + OS_MARK(40) + '<div class="grow"><b style="font-weight:600">Open the trade app</b><div class="muted sm">See ON SITE as Dan, a local electrician</div></div>' + I('next', 18, 'muted') + '</button>' +
        '<div class="list" style="margin-top:12px">' + [['send', 'Know a good trade? Invite them', 'invite'], ['bell', 'Notifications', 'notes'], ['star', 'Saved trades (' + (S().saved || []).length + ')', 'saved'], ['home', 'My addresses', 'addresses'], ['receipt', 'Payments and receipts', 'mypays'], ['shield', 'How we check trades', 'howcheck'], ['chat', 'Help and support', 'support'], ['doc', 'Terms and privacy', 'terms'], ['hammer', 'Work in the trades? Join ON SITE', 'join']].map(([ic, l, act]) => '<button class="mrow" ' + (act ? 'data-act="' + act + '"' : '') + '>' + I(ic, 20) + '<span class="grow">' + l + '</span>' + I('next', 17) + '</button>').join('') +
        '<button class="mrow" data-act="ideas">' + I('sparkle', 20) + '<span class="grow">Suggest a feature</span>' + I('next', 17) + '</button>' +
        '<button class="mrow" data-act="reset">' + I('refresh', 20) + '<span class="grow">Restart the demo</span></button></div>' +
        '<div class="brandfoot">' + OS_WORDMARK(22) + '<p class="muted xs">Built for the trade. Version 1.0</p></div></div></div>';
    },
  };

  /* Post a job */
  let pf = null;
  SCREENS.post = {
    modal: true, static: true,
    render(p) {
      const T = mode === 'trade';
      pf = { cbasis: 'quote', chRate: 35, chHours: 2, addr: 0, T, step: p.trade ? 1 : 0, trade: p.trade || null, invite: p.invite || null, title: '', desc: '', photos: [], when: null, budget: null, startLabel: null, startDays: 0, duration: null, dayRate: p.trade === 'labourer' ? 140 : 220, basis: 'day', hourRate: 30, hours: 4, teamFirst: !!p.team };
      const startOpts = [['Tomorrow', 1], ['The day after', 2], ['Next Monday', ((8 - new Date().getDay()) % 7) || 7], ['Flexible', 0]];
      return '<div class="nav"><button class="ib" data-act="pback">' + I('back', 20) + '</button><div class="t">Post a job</div><button class="ib" data-act="back">' + I('close', 19) + '</button></div>' +
        '<div class="prog"><i id="pbar"></i></div><div class="steps">' +
        '<div class="step" data-s="0"><h2>' + (T ? 'Who do you need?' : 'What do you need?') + '</h2><p class="muted">' + (T ? 'Short on hands? Post it and let local trades come to you. Free.' : 'Pick the trade. You can post as many jobs as you like, free.') + '</p>' +
        '<label class="tsearch">' + I('search', 18) + '<input id="tsearch" type="search" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" placeholder="' + (T ? 'Search trades, e.g. labourer or roofer' : 'Not sure? Type the problem, e.g. leaking tap') + '"></label><p class="muted sm" id="tsnone" hidden>Nothing matches that. A handyman covers most small jobs, or pick the closest trade and describe it on the next step.</p><div class="tgrid" id="tgrid">' +
        (T ? [ONSITE.trade('labourer')].concat(ONSITE.tradesOn().filter((t) => t.id !== 'labourer')) : ONSITE.tradesOn()).map((t) => '<button data-act="ptrade" data-id="' + t.id + '">' + I(t.icon, 26) + esc(t.name) + '</button>').join('') + '</div></div>' +
        '<div class="step" data-s="1"><h2>Tell them about it</h2><p class="muted" id="ptradeName"></p><div class="tsug" id="tsug" hidden></div>' +
        '<label class="fld"><span>Job title</span><input id="ptitle" maxlength="70" placeholder="e.g. Two sockets need moving"></label>' +
        '<div class="fld"><span>Details</span><div class="voice" id="pvoice"><button class="mic" data-act="voice" aria-label="Describe it out loud">' + I('mic', 22) + '</button><div class="grow"><b id="pvl">Say it instead of typing</b><div class="wave" id="pwave">' + Array.from({ length: 22 }, (_, i) => '<i style="animation-delay:' + (i * 0.06) + 's"></i>').join('') + '</div><span id="pvs">Tap the mic and describe the job</span></div></div>' +
        '<textarea id="pdesc" style="margin-top:8px" placeholder="Or type what\'s the problem, how big is the job, anything they should know?"></textarea></div>' +
        '<div class="fld"><span>Photos <em class="muted" style="font-style:normal;font-weight:500">(optional)</em></span><div class="photos" id="pphotos"><label>' + I('camera', 22) + '<input type="file" accept="image/*" multiple hidden id="pfile"></label></div></div></div>' +
        (T ? '<div class="step" data-s="2"><h2>Start, length and rate</h2><p class="muted">The same details trades see on the map.</p>' +
          '<div class="fld"><span>Start date</span><div class="sgrid" id="pstart">' + startOpts.map(([l, d]) => '<button class="chip" style="background:var(--panel)" data-act="pstart" data-d="' + d + '" data-v="' + l + '">' + l + '</button>').join('') + '</div></div>' +
          '<div class="fld"><span>Duration</span><div class="opts">' + ONSITE.DURATIONS.map((w) => '<button class="opt" data-act="pdur" data-v="' + esc(w) + '">' + esc(w) + '<i></i></button>').join('') + '</div></div>' +
          '<div class="fld"><span>Pay</span><div class="sgrid">' + [['day', 'Day rate'], ['hour', 'By the hour']].map(([v, l]) => '<button class="chip" style="background:var(--panel)" data-act="paybasis" data-v="' + v + '">' + l + '</button>').join('') + '</div></div>' +
          '<label class="fld" id="fday"><span>Day rate</span><div class="money"><input id="prate" inputmode="numeric" value="' + pf.dayRate + '"></div></label>' +
          '<div class="fld" id="fhour" style="display:none"><span>Hourly rate and expected hours</span><div class="sgrid"><div class="money"><input id="phr" inputmode="numeric" value="' + pf.hourRate + '"></div><div class="money hrs"><input id="phh" inputmode="numeric" value="' + pf.hours + '"></div></div><p class="muted xs" style="margin-top:6px">Any extra time is approved in the app before it\'s added.</p></div>' +
          '<div class="fld"><span>Repeat</span><div class="sgrid">' + [['once', 'Just this once'], ['weekly', 'Every week']].map(([v, l]) => '<button class="chip" style="background:var(--panel)" data-act="prepeat" data-v="' + v + '">' + l + '</button>').join('') + '</div></div></div>'
        : '<div class="step" data-s="2"><h2>When and how much?</h2><p class="muted">A rough idea helps trades give you a fair price.</p>' +
        '<div class="fld"><span>When do you need it?</span><div class="opts" id="pwhen">' + ONSITE.WHEN.map((w) => '<button class="opt" data-act="pwhen" data-v="' + esc(w) + '">' + esc(w) + '<i></i></button>').join('') + '</div></div>' +
        '<div class="fld"><span>How do you want to pay?</span><div class="sgrid"><button class="chip" data-act="cbasis" data-v="quote">Get quotes</button><button class="chip" data-act="cbasis" data-v="hour">By the hour</button></div></div>' +
        '<div class="fld" id="cbud"><span>Budget</span><div class="opts" id="pbudget">' + ONSITE.BUDGETS.map((w) => '<button class="opt" data-act="pbudget" data-v="' + esc(w) + '">' + esc(w) + '<i></i></button>').join('') + '</div></div>' +
        '<div class="fld" id="chour" style="display:none"><span>Rate you\'ll pay and expected hours</span><div class="sgrid"><div class="money"><input id="chr" inputmode="numeric" value="35"></div><div class="money hrs"><input id="chh" inputmode="numeric" value="2"></div></div><p class="muted xs" style="margin-top:6px">Trades can offer their own hourly rate. Extra time is only added if you approve it.</p></div>' +
        '<div class="fld"><span>Where</span><div class="opts" id="paddr">' + (meCustomer().addresses || []).map((a, i) => '<button class="opt" data-act="paddr" data-i="' + i + '"><span>' + esc(a.label) + '<small class="muted" style="display:block;font-weight:500;font-size:12px">' + esc(a.line + ', ' + a.postcode) + '</small></span><i></i></button>').join('') + '</div></div></div>') +
        '<div class="step" data-s="3"><h2>Ready to post</h2><p class="muted">Check it over. Trades nearby will see it straight away.</p><div class="sum" id="psum"></div>' +
        (T ? '<button class="ftrow" data-act="pteam" id="pteam"><div class="grow"><b>Send to My Team first</b><span>They get 30 minutes before it goes to everyone nearby</span></div><span class="tog sm"></span></button>' : '') +
        '<div class="note">' + I('shield', 18) + '<span>Only verified, insured trades can apply. Trades see an approximate area. Your exact address is shared only with the trade you book, and you pay through ON SITE when you book.</span></div></div>' +
        '</div><div class="bottombar"><button class="btn hi" id="pnext" data-act="pnext">Continue</button></div>';
    },
    mount(el, p) {
      if (p && p.title) { $('#ptitle', el).value = p.title; pf.title = p.title; pf.desc = p.title; $('#pdesc', el).value = p.title; pf.fromPost = p.fromPost; }
      const ts = $('#tsearch', el); ts && ts.addEventListener('input', () => tradeFilter(el));
      $('#ptitle', el).addEventListener('input', (e) => { pf.title = e.target.value; postSync(el); suggestTrade(el); });
      $('#pdesc', el).addEventListener('input', (e) => { pf.desc = e.target.value; suggestTrade(el); });
      $('#pfile', el).addEventListener('change', (e) => addPhotos(el, e.target.files));
      const pr = $('#prate', el); pr && pr.addEventListener('input', (e) => { pf.dayRate = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0; postSync(el); });
      const ph = $('#phr', el); ph && ph.addEventListener('input', (e) => { pf.hourRate = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0; postSync(el); });
      const chr = $('#chr', el); chr && chr.addEventListener('input', (e) => { pf.chRate = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0; postSync(el); });
      const chh = $('#chh', el); chh && chh.addEventListener('input', (e) => { pf.chHours = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0; postSync(el); });
      const phh = $('#phh', el); phh && phh.addEventListener('input', (e) => { pf.hours = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0; postSync(el); });
      postSync(el, true);
    },
  };
  function postSync(el, initial) {
    $$('.step', el).forEach((s) => { const i = +s.dataset.s; s.classList.toggle('r', i > pf.step); s.classList.toggle('l', i < pf.step); });
    $('#pbar', el).style.width = ((pf.step + 1) / 4 * 100) + '%';
    $$('[data-act=ptrade]', el).forEach((b) => b.classList.toggle('on', b.dataset.id === pf.trade));
    $$('[data-act=pwhen]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === pf.when));
    $$('[data-act=pbudget]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === pf.budget));
    $$('[data-act=prepeat]', el).forEach((b) => { const on = b.dataset.v === (pf.repeat || 'once'); b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    $$('[data-act=pdur]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === pf.duration));
    $$('[data-act=paybasis]', el).forEach((b) => { const on = b.dataset.v === pf.basis; b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    if ($('#fday', el)) { $('#fday', el).style.display = pf.basis === 'hour' ? 'none' : ''; $('#fhour', el).style.display = pf.basis === 'hour' ? '' : 'none'; }
    $$('[data-act=cbasis]', el).forEach((b) => { const on = b.dataset.v === pf.cbasis; b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    $$('[data-act=paddr]', el).forEach((b) => b.classList.toggle('on', +b.dataset.i === pf.addr));
    if ($('#cbud', el)) { $('#cbud', el).style.display = pf.cbasis === 'hour' ? 'none' : ''; $('#chour', el).style.display = pf.cbasis === 'hour' ? '' : 'none'; }
    if ($('#pteam', el)) $('.tog', $('#pteam', el)).classList.toggle('on', !!pf.teamFirst);
    $$('[data-act=pstart]', el).forEach((b) => { const on = b.dataset.v === pf.startLabel; b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    if (pf.trade) { $('#ptradeName', el).textContent = ONSITE.trade(pf.trade).name + (pf.invite ? ', ' + first(ONSITE.trader(pf.invite).name) + ' will be asked first' : ''); $('#ptitle', el).placeholder = PLACEHOLDER[pf.trade] || 'e.g. What needs doing'; }
    const ok = [!!pf.trade, pf.title.trim().length > 3, pf.T ? (!!pf.startLabel && (pf.basis === 'hour' ? pf.hourRate > 0 && pf.hours > 0 : !!pf.duration && pf.dayRate > 0)) : (!!pf.when && (pf.cbasis === 'hour' ? pf.chRate > 0 && pf.chHours > 0 : !!pf.budget)), true][pf.step];
    const nx = $('#pnext', el); nx.disabled = !ok;
    nx.innerHTML = pf.step === 3 ? I('send', 19) + 'Post job' : 'Continue';
    $('.bottombar', el).style.display = pf.step === 0 ? 'none' : '';
    if (pf.step === 3) {
      const c = meCustomer();
      $('#psum', el).innerHTML = (pf.T ? [['Trade', ONSITE.trade(pf.trade).name], ['Job', pf.title], ['Start', pf.startLabel]].concat(pf.basis === 'hour' ? [['Pay', ONSITE.money(pf.hourRate) + ' an hour, about ' + pf.hours + ' hours']] : [['Duration', pf.duration], ['Day rate', ONSITE.money(pf.dayRate)]]).concat([['Repeat', pf.repeat === 'weekly' ? 'Every week' : 'Just this once'], ['Send to', pf.teamFirst ? 'My Team first' : 'Everyone nearby'], ['Where', c.area + ', ' + c.postcode.split(' ')[0] + ' (approximate)']])
        : [['Trade', ONSITE.trade(pf.trade).name], ['Job', pf.title], ['When', pf.when], pf.cbasis === 'hour' ? ['Pay', ONSITE.money(pf.chRate) + ' an hour, about ' + pf.chHours + ' hours'] : ['Budget', pf.budget], ['Where', (function () { const a = (c.addresses || [])[pf.addr]; return a ? a.label + ', ' + a.postcode : c.area + ', ' + c.postcode; })()], ['Photos', pf.photos.length ? pf.photos.length + ' added' : 'None']])
        .map(([k, v]) => '<div class="item"><span class="muted sm" style="width:72px">' + k + '</span><b class="grow" style="font-weight:600;font-size:14.5px">' + esc(v) + '</b></div>').join('');
      $('#psum', el).classList.add('list');
    }
    if (!initial && pf.step === 1) setTimeout(() => $('#ptitle', el).focus({ preventScroll: true }), 450);
  }
  /* Words people use for a problem, pointing at the trade that fixes it. Used by the search on the first step of posting a job. */
  const TRADE_WORDS = {
    electrician: 'electric electrics electrical socket sockets plug switch light lights lighting fuse fusebox consumer unit rewire rewiring wiring power tripping trip cooker oven hob extractor fan ev charger smoke alarm bell chime eicr',
    plumber: 'plumbing leak leaking leaks tap taps pipe pipes burst toilet loo cistern sink basin shower bath radiator radiators water pressure stopcock washing machine dishwasher overflow immersion',
    gas: 'gas boiler heating central heating hot water combi thermostat gas safe cooker hob fire pilot service',
    builder: 'build building extension loft conversion knock through wall structural renovation refurbishment garage conversion porch foundations rsj steel',
    carpenter: 'carpentry joiner joinery wood wooden door doors hang skirting shelves shelving wardrobe wardrobes fitted cupboard stairs staircase banister decking frame architrave',
    roofer: 'roof roofing tiles slates slate gutter gutters guttering fascia soffit flat roof chimney lead flashing skylight velux',
    decorator: 'paint painting painter decorate decorating decorator wallpaper wallpapering gloss emulsion ceiling walls woodwork exterior',
    plasterer: 'plaster plastering skim skimming render rendering artex ceiling crack cracks drylining plasterboard',
    tiler: 'tile tiles tiling grout grouting splashback wet room mosaic porcelain',
    kitchen: 'kitchen worktop worktops units cabinets cupboards fit kitchen new kitchen',
    bathroom: 'bathroom ensuite en suite wet room shower room bath fit bathroom new bathroom',
    landscaper: 'garden gardening gardener landscape landscaping patio paving turf lawn grass hedge hedges driveway decking planting tree trees shed',
    locksmith: 'lock locks locked out key keys door lock snapped key burglary security upvc lock',
    handyman: 'handyman odd jobs small jobs flat pack flatpack assemble furniture hang picture pictures mirror tv mount curtain blinds shelf',
    bricklayer: 'brick bricks brickwork bricklaying wall garden wall repointing pointing blockwork chimney',
    flooring: 'floor floors flooring laminate carpet carpets vinyl lvt wood floor sanding sand floorboards underlay',
    windows: 'window windows door doors glazing double glazing glass pane upvc bifold patio door sash conservatory misted',
    drainage: 'drain drains drainage blocked blockage sewer sewage manhole soakaway smell gully unblock toilet blocked',
    labourer: 'labourer labour labouring extra hands digging carrying clearing site clearance mate',
    scaffolder: 'scaffold scaffolding tower access',
    fencer: 'fence fences fencing gate gates panels posts trellis',
    aircon: 'air conditioning aircon air con ac cooling heat pump ventilation',
  };
  const TRADE_SKIP = ['the', 'and', 'for', 'with', 'not', 'new', 'need', 'needs', 'want', 'fix', 'fixing', 'broken', 'work', 'working', 'works', 'my', 'our', 'in', 'on', 'of', 'to', 'is', 'it', 'at', 'an', 'some', 'keep', 'keeps', 'has', 'have', 'put', 'up', 'out', 'no', 'job'];
  function tradeMatches(q) {
    const words = String(q || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !TRADE_SKIP.includes(w));
    if (!words.length) return null;
    const stem = (w) => w.replace(/(ing|ers|er|es|s)$/, '');
    const scores = {};
    ONSITE.tradesOn().forEach((t) => {
      const hay = (t.name + ' ' + (TRADE_WORDS[t.id] || '')).toLowerCase(), list = hay.split(/\s+/);
      let n = 0;
      words.forEach((w) => { const sw = stem(w); if (sw.length < 4 ? list.some((h) => h === w || h === sw) : list.some((h) => h.indexOf(sw) === 0 || (h.length > 4 && sw.indexOf(stem(h)) === 0))) n += 2; });
      if (n) scores[t.id] = n;
    });
    return scores;
  }
  function tradeFilter(el) {
    const inp = $('#tsearch', el), grid = $('#tgrid', el); if (!inp || !grid) return;
    const scores = tradeMatches(inp.value), btns = $$('[data-act=ptrade]', grid);
    let shown = 0;
    btns.forEach((b) => { const ok = !scores || !!scores[b.dataset.id]; b.hidden = !ok; if (ok) shown++; b.style.order = scores && scores[b.dataset.id] ? String(-scores[b.dataset.id]) : ''; });
    const none = $('#tsnone', el); if (none) none.hidden = shown > 0;
    if (!shown) btns.forEach((b) => { b.hidden = false; b.style.order = b.dataset.id === 'handyman' ? '-1' : ''; });
  }
  /* While someone writes up the job, check it against the trade they picked. If the words clearly point to
     another trade, offer it as a one-tap switch. Nothing changes unless they tap it. */
  const A_TRADE = { gas: 'a gas engineer', decorator: 'a painter and decorator', kitchen: 'a kitchen fitter', bathroom: 'a bathroom fitter', flooring: 'a flooring fitter', windows: 'a windows and doors fitter', drainage: 'a drainage engineer', aircon: 'an air conditioning engineer', electrician: 'an electrician' };
  const aTrade = (id) => A_TRADE[id] || 'a ' + ONSITE.trade(id).name.toLowerCase();
  function suggestTrade(el) {
    const box = $('#tsug', el); if (!box || !pf.trade) return;
    const scores = tradeMatches((pf.title || '') + ' ' + (pf.desc || '')) || {};
    const cur = scores[pf.trade] || 0;
    const best = Object.keys(scores).filter((id) => id !== pf.trade && id !== 'handyman' && scores[id] >= 2 && (cur === 0 || scores[id] >= cur + 4)).sort((a, b) => scores[b] - scores[a]);
    const top = best.filter((id) => scores[id] === scores[best[0]]).slice(0, 2);
    if (!top.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = '<span>Sounds like a job for ' + top.map((id) => '<button data-act="tswitch" data-id="' + id + '">' + esc(aTrade(id)) + '</button>').join(' or ') + '</span><small>Tap to switch, or carry on if you’re happy with ' + esc(aTrade(pf.trade).replace(/^an? /, '')) + '.</small>';
    box.hidden = false;
  }
  const PLACEHOLDER = { electrician: 'e.g. Two sockets need moving', plumber: 'e.g. Leaking tap in the bathroom', gas: 'e.g. Annual boiler service', builder: 'e.g. Knock through to the kitchen', carpenter: 'e.g. Fitted wardrobes in the loft', roofer: 'e.g. Slipped tiles after the storm', decorator: 'e.g. Paint the hallway and landing', landscaper: 'e.g. Lay a new patio', labourer: 'e.g. Labourer needed for three days', locksmith: 'e.g. Locked out, front door' };
  const VOICE = {
    electrician: ['Sockets keep tripping in the kitchen', 'The kitchen sockets trip every time the kettle and the toaster are on together. Started last week. It\'s a 1930s semi, fuse box is in the hallway cupboard.'],
    plumber: ['Leak under the bathroom sink', 'There\'s a slow leak under the bathroom sink, looks like it\'s coming from the trap. Cupboard floor is getting soft. Need it sorted this week if possible.'],
    labourer: ['Labourer needed for a rewire', 'Need a labourer for two days on a rewire in Surbiton. Lifting floorboards, chasing walls and keeping the site clean. Own PPE please, start 8am.'],
    decorator: ['Paint the hallway and landing', 'Hallway, stairs and landing. Walls and ceilings, two coats, and the spindles need doing in white gloss. Carpets are going down after.'],
  };
  function voice(el) {
    const v = $('#pvoice', el); if (!v || v.classList.contains('rec')) { if (v && v._stop) v._stop(); return; }
    v.classList.add('rec'); $('#pvl', el).textContent = 'Listening'; $('#pvs', el).textContent = 'Tap again when you\'re done';
    const ta = $('#pdesc', el), ti = $('#ptitle', el);
    const done = () => { v.classList.remove('rec'); $('#pvl', el).textContent = 'Got it'; $('#pvs', el).textContent = 'Check it over, then carry on'; pf.desc = ta.value; postSync(el); };
    const fake = () => {
      const [title, text] = VOICE[pf.trade] || VOICE.electrician; let i = 0;
      if (!ti.value) { ti.value = title; pf.title = title; }
      const iv = setInterval(() => { i += 2; ta.value = text.slice(0, i); if (i >= text.length) { clearInterval(iv); done(); } }, 28);
      v._stop = () => { clearInterval(iv); ta.value = text; done(); };
    };
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || EMBED) return setTimeout(fake, 700);
    try {
      const rec = new SR(); rec.lang = 'en-GB'; rec.interimResults = true; rec.continuous = true; let got = false, base = ta.value ? ta.value + ' ' : '';
      rec.onresult = (e) => { got = true; let t = ''; for (let k = 0; k < e.results.length; k++) { const s = String(e.results[k][0].transcript || '').replace(/\s+/g, ' ').trim(); if (!s) continue; /* Android Chrome repeats everything said so far in each result, so a result that carries on from the text replaces it. */ const n = (x) => x.toLowerCase().replace(/[.,!?]/g, ''); t = (!t || n(s).indexOf(n(t)) === 0) ? s : t + ' ' + s; } ta.value = base + t; pf.desc = ta.value; suggestTrade(el); };
      rec.onerror = () => { if (!got) fake(); };
      rec.onend = () => { if (got) done(); };
      v._stop = () => rec.stop();
      rec.start();
      setTimeout(() => { if (!got) { try { rec.abort(); } catch (e) {} } }, 3500);
    } catch (e) { fake(); }
  }
  function addPhotos(el, files) {
    [...files].slice(0, 6 - pf.photos.length).forEach((f) => {
      const r = new FileReader();
      r.onload = () => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas'), k = 360 / Math.max(img.width, img.height);
          c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const url = c.toDataURL('image/jpeg', 0.72); pf.photos.push(url);
          const d = document.createElement('div'); d.className = 'ph'; d.style.backgroundImage = 'url(' + url + ')';
          $('#pphotos', el).insertBefore(d, $('#pphotos label', el));
        };
        img.src = r.result;
      };
      r.readAsDataURL(f);
    });
  }
  function postSubmit(el) {
    if (!ONSITE.areaOpen(meCustomer().area) && !pf.waitOk) {
      openSheet('<h2>Not open in ' + esc(meCustomer().area) + ' yet</h2><p class="muted sm" style="margin-top:6px">We open one area at a time so there are enough checked trades to answer every job. Join the waiting list and we\'ll send your job out the day we open near you.</p><button class="btn hi block" style="margin-top:18px" data-act="waitlist">Join the waiting list</button>');
      return;
    }
    const startAt = pf.startDays ? (() => { const d = new Date(); d.setHours(8, 0, 0, 0); d.setDate(d.getDate() + pf.startDays); return d.getTime(); })() : null;
    const j = pf.T
      ? ONSITE.postJob({ customerId: myPosterId(), trade: pf.trade, title: pf.title.trim(), desc: pf.desc.trim(), when: pf.startDays === 1 ? 'As soon as possible' : pf.startDays ? 'This week' : 'I\'m flexible', budget: null, dayRate: pf.basis === 'hour' ? null : pf.dayRate, hourly: pf.basis === 'hour' ? { rate: pf.hourRate, hours: pf.hours } : null, start: startAt, duration: pf.basis === 'hour' ? 'Half a day' : pf.duration, photos: pf.photos, repeat: pf.repeat === 'weekly' ? 'weekly' : null, teamFirst: pf.teamFirst })
      : ONSITE.postJob({ customerId: myPosterId(), trade: pf.trade, title: pf.title.trim(), desc: pf.desc.trim(), when: pf.when, budget: pf.cbasis === 'hour' ? null : pf.budget, hourly: pf.cbasis === 'hour' ? { rate: pf.chRate, hours: pf.chHours } : null, duration: pf.cbasis === 'hour' ? 'Half a day' : null, photos: pf.photos, address: (meCustomer().addresses || [])[pf.addr] });
    if (pf.fromPost) { const x = (S().posts || []).find((y) => y.id === pf.fromPost); if (x) { x.jobId = j.id; ONSITE.save(); } }
    if (pf.invite) { const s = S(); s.sims = s.sims.filter((x) => !(x.jobId === j.id && x.traderId === pf.invite)); s.sims.push({ kind: 'apply', jobId: j.id, traderId: pf.invite, dueAt: Date.now() + 3500 }); ONSITE.save(); }
    seenJobs.add(j.id);
    const near = S().traders.filter((t) => t.trade === j.trade && t.status === 'verified' && ONSITE.miles(t.pos, j.pos) < 12);
    const ov = document.createElement('div'); ov.className = 'sent';
    ov.innerHTML = '<div class="pins">' + near.slice(0, 8).map((t, i) => '<span style="left:' + (14 + ((i * 37) % 72)) + '%;top:' + (16 + ((i * 23) % 40)) + '%;animation-delay:' + (0.5 + i * 0.18) + 's">' + I(ONSITE.trade(t.trade).icon, 14) + '</span>').join('') + '</div>' +
      '<div class="radar"><i></i><i></i><i></i><div class="core">' + I('check', 30) + '</div></div><h2>Your job is live</h2><p>Sent to ' + near.length + ' verified ' + esc(ONSITE.trade(j.trade).name.toLowerCase()) + (near.length === 1 ? '' : 's') + ' near ' + esc(j.area) + '.<br>We\'ll tell you the moment someone applies.</p>';
    el.appendChild(ov);
    setTimeout(() => {
      const modal = stack.pop();
      while (stack.length) destroy(stack.pop());
      if (mode === 'trade') ui.workSeg = 'posted';
      const jobsRoot = build(mode === 'trade' ? 'work' : 'jobs', {}, { before: modal.el, cls: ['under'] }); stack.push(jobsRoot);
      const det = build('cjob', { id: j.id }, { before: modal.el }); stack.push(det);
      modal.el.classList.add('leave'); setTimeout(() => destroy(modal), 520);
      syncTabs();
    }, 2900);
  }

  /* Need someone now */
  const EMERG = [['plumber', 'drop', 'Burst pipe or leak', 'Water coming through'], ['locksmith', 'key', 'Locked out', 'Can\'t get in'], ['electrician', 'bolt', 'No power', 'Power\'s gone off'], ['gas', 'flame', 'No heating or hot water', 'Boiler\'s stopped'], ['drainage', 'pipe', 'Blocked drain or toilet', 'Drain backing up'], ['windows', 'window', 'Broken window or door', 'Can\'t lock up']];
  SCREENS.urgent = {
    static: true,
    render(p) {
      return '<div class="mapwrap"><div class="lmap"></div></div>' +
        '<div class="nav" style="position:relative;z-index:5;background:linear-gradient(to bottom,rgba(11,12,10,.95) 60%,rgba(11,12,10,0))"><button class="ib" data-act="back">' + I('close', 19) + '</button><div class="t">' + esc(p.title) + '</div><span style="width:40px"></span></div>' +
        '<div class="ucard" id="ucard"></div>';
    },
    mount(el, p, ctx) {
      const j = ONSITE.urgent({ trade: p.trade, title: p.title, desc: p.title + '. Needs someone as soon as possible.' });
      p.id = j.id; ctx.t0 = Date.now();
      ctx.map = makeMap($('.lmap', el), [mePos()[0] - 0.006, mePos()[1]], 14);
      L.marker(mePos(), { icon: meIcon(), interactive: false }).addTo(ctx.map);
      ctx.ring = L.circle(mePos(), { radius: 4828, color: '#FFDE00', weight: 1, opacity: 0.35, fillOpacity: 0.03 }).addTo(ctx.map);
      setTimeout(() => ctx.map.flyToBounds(ctx.ring.getBounds(), { duration: 1.6, paddingTopLeft: [10, 90], paddingBottomRight: [10, 260] }), 700);
      ctx.pins = {};
      (j.pinged || []).forEach((id, i) => setTimeout(() => {
        const t = ONSITE.trader(id); if (!ctx.map) return;
        ctx.pins[id] = L.marker(t.pos, { icon: L.divIcon({ className: '', html: '<div class="tpin-wrap ping"><div class="tpin">' + I(ONSITE.trade(t.trade).icon, 17) + '</div></div>', iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(ctx.map);
        ctx.lines = ctx.lines || []; ctx.lines.push(L.polyline([mePos(), t.pos], { color: '#FFDE00', weight: 1, opacity: 0.5, dashArray: '3 6' }).addTo(ctx.map));
      }, 1400 + i * 650));
      this.refresh(el, p, ctx);
      ctx.iv = setInterval(() => this.refresh(el, p, ctx), 1000);
    },
    unmount(el, p, ctx) { clearInterval(ctx.iv); clearInterval(ctx.mv); ctx.map && ctx.map.remove(); ctx.map = null; },
    refresh(el, p, ctx) {
      const j = ONSITE.job(p.id); if (!j) return;
      const card = $('#ucard', el), secs = Math.floor((Date.now() - ctx.t0) / 1000);
      const tr = ONSITE.trade(j.trade).name.toLowerCase();
      if (j.status === 'open') {
        const asked = Math.min((j.pinged || []).length, Math.max(0, Math.floor((Date.now() - ctx.t0 - 1400) / 650) + 1));
        card.innerHTML = '<div class="row"><div class="radar mini"><i></i><i></i><div class="core">' + I(ONSITE.trade(j.trade).icon, 20) + '</div></div><div class="grow"><b class="uh">' + (asked ? 'Asking ' + asked + ' ' + tr + (asked > 1 ? 's' : '') + ' nearby' : 'Finding ' + tr + 's near you') + '</b><div class="muted sm">Within 3 miles and online now. First to accept is yours.</div></div></div>' +
          '<div class="ulist">' + (j.pinged || []).slice(0, asked).map((id, i) => { const t = ONSITE.trader(id); return '<div class="row" style="padding:9px 0">' + av(t.name, t.tone, 's', true) + '<div class="grow"><b style="font-weight:600;font-size:14px">' + esc(t.name) + '</b><div class="muted xs">' + ONSITE.milesLabel(ONSITE.miles(mePos(), t.pos)) + ' away</div></div><span class="xs muted">' + (secs > 3 + i ? 'Seen' : 'Sent') + '</span></div>'; }).join('') + '</div>' +
          '<div class="muted xs" style="margin-top:10px;text-align:center">' + secs + 's</div>';
      } else {
        const t = ONSITE.trader(j.hiredId), mins = Math.max(1, Math.round((j.eta - Date.now()) / 60000));
        if (!ctx.arrived) {
          ctx.arrived = true; confetti();
          Object.keys(ctx.pins).forEach((id) => { if (id !== t.id) ctx.pins[id].remove(); });
          (ctx.lines || []).forEach((l) => l.remove());
          const m = ctx.pins[t.id] || L.marker(t.pos).addTo(ctx.map); const from = L.latLng(t.pos), to = L.latLng(mePos());
          m.setIcon(L.divIcon({ className: '', html: '<div class="tpin sel">' + I('van', 17) + '</div>', iconSize: [34, 34], iconAnchor: [17, 17] }));
          ctx.route = L.polyline([from, to], { color: '#FFDE00', weight: 3, opacity: 0.8 }).addTo(ctx.map);
          ctx.map.flyToBounds(ctx.route.getBounds(), { duration: 1.2, paddingTopLeft: [40, 120], paddingBottomRight: [40, 300] });
          let k = 0; ctx.mv = setInterval(() => { k = Math.min(0.35, k + 0.004); m.setLatLng([from.lat + (to.lat - from.lat) * k, from.lng + (to.lng - from.lng) * k]); }, 120);
        }
        card.innerHTML = '<div class="row">' + av(t.name, t.tone, '', true) + '<div class="grow"><div class="xs" style="color:var(--ok);font-weight:700;letter-spacing:.02em">ACCEPTED</div><b class="uh">' + esc(first(t.name)) + ' is on the way</b><div class="muted sm">' + esc(t.business) + ', ' + stars(t.rating, t.reviews) + '</div></div><div style="text-align:right"><div class="eta">' + mins + '</div><div class="muted xs">min</div></div></div>' +
          '<div class="row" style="margin-top:14px;gap:8px"><button class="btn dk sm" style="flex:1" data-go="chat" data-job="' + j.id + '" data-t="' + t.id + '">' + I('chat', 16) + 'Message</button><button class="btn dk sm" style="flex:1" data-act="call" data-t="' + t.id + '">' + I('phone', 16) + 'Call</button><button class="btn hi sm" style="flex:1" data-go="cjob" data-id="' + j.id + '">Job</button></div>' +
          '<p class="muted xs" style="margin-top:12px">Callout from ' + ONSITE.money(95) + ', agreed before work starts. Paid through ON SITE.</p>';
      }
    },
  };

  /* Trade: find work */
  function feedJobs() {
    const me = meTrader();
    const ft = ui.feedType || 'any';
    return S().jobs.filter((j) => j.status === 'open' && j.customerId !== ME().tradeCustomerId && (ui.feedScope === 'all' || j.trade === me.trade) && ONSITE.miles(me.pos, j.pos) <= ui.feedRadius &&
      (ft === 'any' || (ft === 'trade') === (ONSITE.customer(j.customerId).kind === 'Trade') && ft !== 'short' || ft === 'short' && (j.hourly || ['Half a day', '1 day'].includes(j.duration) || j.budget === 'Under £250')))
      .sort((a, b) => b.postedAt - a.postedAt);
  }
  SCREENS.feed = {
    render() {
      const me = meTrader();
      return '<div class="top" style="padding-bottom:14px">' + OS_BADGE(42) + '<div class="grow"><div class="muted sm">' + greet() + '</div><h1 style="font-size:24px">' + esc(first(me.name)) + '</h1></div><button class="ib" data-go="community" aria-label="Community">' + I('team', 20) + '</button><button class="ib" data-act="fview" data-id="' + (ui.feedView === 'list' ? 'map' : 'list') + '" aria-label="Switch view">' + I(ui.feedView === 'list' ? 'map' : 'list', 20) + '</button><span class="bellslot">' + bell('trade') + '</span></div>' +
        '<div class="scroll" id="fscroll"><div class="pad">' +
        '<button class="avail" data-act="availset" style="width:100%;text-align:left" id="avail"><div class="grow"><b></b><span></span></div><span class="availbtn">Change</span></button>' +
        '<div class="row" style="gap:6px;margin:16px -20px 0;padding:0 20px;overflow-x:auto;scrollbar-width:none">' +
        '<button class="chip ' + (ui.feedScope === 'mine' ? 'on' : '') + '" data-act="fscope" data-id="mine" style="height:34px">' + I(ONSITE.trade(me.trade).icon, 15) + esc(ONSITE.trade(me.trade).name) + '</button><button class="chip ' + (ui.feedScope === 'all' ? 'on' : '') + '" data-act="fscope" data-id="all" style="height:34px">All trades</button><span style="width:1px;background:var(--line-2);margin:6px 4px;flex:none"></span>' +
        [5, 10, 15].map((r) => '<button class="chip ' + (ui.feedRadius === r ? 'on' : '') + '" data-act="fradius" data-id="' + r + '" style="height:34px">' + r + ' mi</button>').join('') + '<span style="width:1px;background:var(--line-2);margin:6px 4px;flex:none"></span>' +
        [['any', 'Any job'], ['cust', 'Customer jobs'], ['trade', 'Trade jobs'], ['short', 'A day or less']].map(([id, l]) => '<button class="chip ' + ((ui.feedType || 'any') === id ? 'on' : '') + '" data-act="ftype" data-id="' + id + '" style="height:34px">' + l + '</button>').join('') + '</div>' +
        '<div id="fbody"></div></div></div>';
    },
    mount(el, p, ctx) { this.refresh(el, p, ctx); },
    unmount(el, p, ctx) { ctx.map && ctx.map.remove(); },
    refresh(el, p, ctx) {
      const me = meTrader(), jobs = feedJobs();
      const av_ = $('#avail', el), am = (me.avail || {}).mode || 'off';
      av_.classList.toggle('on', am === 'now');
      $('b', av_).textContent = ONSITE.availLabel(me);
      $('span', av_).textContent = am === 'now' ? 'On the map within about ' + (me.privacy || 0.2) + ' miles. Switches off on its own.' : am === 'later' ? 'You\'ll appear on the map from ' + ONSITE.clock(me.avail.from) + '.' : am === 'dates' ? 'Firms short of hands on those days see you first.' : 'Hidden from the map. Tap Change to go available.';
      $('.bellslot', el).innerHTML = bell('trade');
      const body = $('#fbody', el);
      if (ui.feedView === 'list') {
        if (ctx.map) { ctx.map.remove(); ctx.map = null; }
        body.innerHTML = '<div class="h2">' + jobs.length + ' jobs near you<small>Applying is free</small></div><div class="list">' + (jobs.map(tradeJobRow).join('') || '<div class="empty">No open jobs in this radius right now.</div>') + '</div>';
      } else {
        if (!ctx.map) {
          body.innerHTML = '<div class="minimap" style="height:400px;margin-top:16px"><div class="lmap" style="position:absolute;inset:0"></div></div><div id="fpick"></div>';
          ctx.map = makeMap($('.lmap', body), me.pos, 12.5);
          L.marker(me.pos, { icon: tIcon(me, true), interactive: false }).addTo(ctx.map);
          ctx.ring = L.circle(me.pos, { radius: ui.feedRadius * 1609, color: '#FFDE00', weight: 1, opacity: 0.4, fillOpacity: 0.03 }).addTo(ctx.map);
          ctx.jm = new Map();
        }
        ctx.ring.setRadius(ui.feedRadius * 1609);
        const ids = new Set(jobs.map((j) => j.id));
        ctx.jm.forEach((m, id) => { if (!ids.has(id)) { m.remove(); ctx.jm.delete(id); } });
        jobs.forEach((j) => { if (!ctx.jm.has(j.id)) { const m = L.marker(j.pos, { icon: jIcon(j, !seenJobs.has(j.id)) }).addTo(ctx.map); m.on('click', () => { $('#fpick', el).innerHTML = '<div class="list">' + tradeJobRow(j) + '</div>'; }); ctx.jm.set(j.id, m); } });
      }
      setTimeout(() => { jobs.forEach((j) => seenJobs.add(j.id)); syncTabs(); }, 1600);
    },
  };

  /* Trade: job detail */
  SCREENS.tjob = {
    render(p) {
      const j = ONSITE.job(p.id), me = meTrader(), c = ONSITE.customer(j.customerId);
      const mine = j.applications.find((a) => a.traderId === me.id);
      const others = j.applications.filter((a) => a.traderId !== me.id).length;
      const hiredMe = j.hiredId === me.id;
      let bar = '';
      if (hiredMe) {
        const next = { hired: ['onway', 'I\'m on my way'], onway: ['started', 'Start the job'], started: ['done', 'Mark as complete'] }[j.status];
        bar = '<button class="btn dk" data-go="chat" data-job="' + j.id + '" data-t="' + me.id + '">Message</button>' + (next ? '<button class="btn hi" data-act="tstatus" data-job="' + j.id + '" data-s="' + next[0] + '">' + next[1] + '</button>' : '<button class="btn dk" disabled>Completed</button>');
      } else if (mine) bar = '<button class="btn dk" data-go="chat" data-job="' + j.id + '" data-t="' + me.id + '">' + I('chat', 18) + 'Message ' + esc(first(c.name)) + '</button>';
      else if (j.status === 'open') bar = '<button class="btn hi" data-act="apply" data-job="' + j.id + '">Apply for this job</button>';
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t">' + esc(j.ref) + '</div><button class="ib" data-act="report" data-job="' + j.id + '" aria-label="Report a problem">' + I('flag', 19) + '</button></div>' +
        '<div class="scroll"><div class="pad"><div class="row" style="gap:10px;margin:6px 0 12px">' + tic(j.trade, 's') + '<span class="muted sm">' + esc(ONSITE.trade(j.trade).name) + (c.kind === 'Trade' ? ', trade job' : '') + '</span></div>' +
        '<h1 style="font-size:26px">' + esc(j.title) + '</h1>' +
        '<div class="meta" style="margin-top:10px"><span>' + I('clock', 13) + 'Posted ' + ONSITE.ago(j.postedAt).toLowerCase() + '</span><span>' + I('eye', 13) + j.views + (j.views === 1 ? ' view' : ' views') + '</span><span>' + I('pin', 13) + ONSITE.milesLabel(ONSITE.miles(me.pos, j.pos)) + ' away</span></div>' +
        (hiredMe ? tracker(j) : '') +
        '<div class="row" style="margin-top:18px">' + av(c.name, '#2E2F2A', 's') + '<div class="grow"><b style="font-weight:600">' + esc(shortName(c.name)) + '</b><div class="muted sm">' + esc(c.kind + ' in ' + j.area) + '</div><div class="meta" style="margin-top:3px">' + custRating(c) + '</div></div>' + (mine ? '<span class="sm" style="color:var(--hi);font-weight:600">' + (hiredMe ? 'You\'re hired' : 'Applied, ' + ONSITE.money(mine.quote)) + '</span>' : '') + '</div>' +
        '<div class="minimap"><div class="lmap" style="position:absolute;inset:0"></div></div>' +
        (j.desc ? '<p class="t2" style="margin-top:16px;font-size:14.5px">' + esc(j.desc) + '</p>' : '') +
        (j.photos && j.photos.length ? '<div class="photos" style="margin-top:14px">' + j.photos.map((s) => '<div class="ph" style="background-image:url(' + s + ')"></div>').join('') + '</div>' : '') +
        '<div class="kv" style="margin-top:16px"><div><span>' + (j.hourly ? 'Pay' : j.dayRate ? 'Day rate' : 'Budget') + '</span><b>' + esc(ONSITE.priceLabel(j)) + '</b></div><div><span>Start</span><b>' + esc(j.start ? ONSITE.dayLabel(j.start) : j.when) + '</b></div><div><span>Duration</span><b>' + esc(j.duration || 'To be agreed') + '</b></div>' + (hiredMe ? '<div><span>Address</span><b>' + esc(j.address + ', ' + j.postcode) + '</b></div>' : '<div><span>Area</span><b>' + esc(j.area + ', ' + j.postcode.split(' ')[0]) + '</b></div>') + '</div>' +
        (!hiredMe ? '<div class="privnote" style="margin-top:12px">' + I('lock', 13) + 'Approximate area only. The exact address is shared once you\'re booked.</div>' : '') +
        (hiredMe ? payCard(j, 't') : '') +
        (!mine && j.status === 'open' ? '<button class="card row" data-act="passon" data-job="' + j.id + '" style="width:100%;text-align:left;margin-top:14px">' + I('send', 20) + '<div class="grow"><b style="font-weight:600">Can\'t take it? Pass it on</b><div class="muted sm">Send it to someone in My Team. They see it first.</div></div>' + I('next', 18, 'muted') + '</button>' : '') +
        (hiredMe && j.status === 'done' && !j.custReview ? '<div class="card" style="margin-top:14px;text-align:center"><h3 style="font-size:18px">How was ' + esc(first(c.name)) + ' to work for?</h3><p class="muted sm" style="margin-top:4px">Only other trades see this. It helps everyone pick good jobs.</p><div class="rstars" id="rstars">' + [1, 2, 3, 4, 5].map((n) => '<button data-act="rstar" data-n="' + n + '">' + I('star', 32) + '</button>').join('') + '</div>' +
          '<div class="tagrow">' + ['Paid on time', 'Clear brief', 'Easy access', 'Would work for again'].map((x) => '<button class="chip" data-act="ctag" data-v="' + x + '">' + x + '</button>').join('') + '</div><button class="btn hi block" style="margin-top:14px" data-act="ratecust" data-job="' + j.id + '" id="rsend" disabled>Rate ' + esc(first(c.name)) + '</button></div>' : '') +
        (hiredMe && j.custReview ? '<div class="card" style="margin-top:14px"><div class="row"><b class="grow" style="font-weight:600">You rated ' + esc(first(c.name)) + '</b><span class="stars">' + Array.from({ length: j.custReview.stars }, () => I('star', 14)).join('') + '</span></div><div class="meta" style="margin-top:8px">' + j.custReview.tags.map((x) => '<span>' + esc(x) + '</span>').join('') + '</div></div>' : '') +
        (hiredMe && j.review ? '<div class="card" style="margin-top:14px"><div class="row"><b class="grow" style="font-weight:600">' + esc(shortName(c.name)) + '\'s review</b><span class="stars">' + Array.from({ length: j.review.stars }, () => I('star', 14)).join('') + '</span></div><p class="t2" style="margin-top:8px;font-size:14px">' + esc(j.review.text) + '</p>' +
          (j.review.reply ? '<div class="reply"><b>Your reply</b><p>' + esc(j.review.reply.text) + '</p></div>' : '<button class="linkbtn" data-act="replyrev" data-job="' + j.id + '">' + I('chat', 15) + 'Reply publicly</button>') + '</div>' : '') +
        (hiredMe && ['hired', 'onway'].includes(j.status) ? '<button class="btn block" style="margin-top:12px;color:var(--muted)" data-act="tcancel" data-job="' + j.id + '">I can\'t make this booking</button>' : '') +
        (!hiredMe && j.status === 'open' ? '<div class="note" style="margin-top:18px">' + I('shield', 18) + '<span>' + (others ? others + ' other trade' + (others > 1 ? 's have' : ' has') + ' applied. ' : 'Be the first to apply. ') + 'Applying is free, with no lead fees. If you\'re booked, the customer pays through ON SITE and you\'re paid when the job is signed off.</span></div>' : '') +
        '</div></div>' + (bar ? '<div class="bottombar">' + bar + '</div>' : '');
    },
    mount(el, p, ctx) {
      const j = ONSITE.job(p.id);
      if (!ctx.viewed) { ctx.viewed = true; j.views = (j.views || 0) + 1; setTimeout(() => ONSITE.save(), 50); }
      ctx.map = makeMap($('.lmap', el), j.hiredId === ME().traderId ? j.pos : ONSITE.snap(j.pos), 14.5, { dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false });
      const hiredMe = j.hiredId === ME().traderId;
      if (hiredMe) L.marker(j.pos, { icon: jIcon(j), interactive: false }).addTo(ctx.map);
      else L.rectangle([[ONSITE.snap(j.pos)[0] - ONSITE.CELL[0] / 2, ONSITE.snap(j.pos)[1] - ONSITE.CELL[1] / 2], [ONSITE.snap(j.pos)[0] + ONSITE.CELL[0] / 2, ONSITE.snap(j.pos)[1] + ONSITE.CELL[1] / 2]], { color: '#FFDE00', weight: 1.2, fillColor: '#FFDE00', fillOpacity: 0.12 }).addTo(ctx.map);
    },
    unmount(el, p, ctx) { ctx.map && ctx.map.remove(); },
  };

  /* Trade: my work */
  SCREENS.work = {
    render() {
      const me = meTrader(), s = S();
      const mineAll = s.jobs.filter((j) => j.applications.some((a) => a.traderId === me.id));
      const applied = mineAll.filter((j) => j.status === 'open');
      const booked = mineAll.filter((j) => j.hiredId === me.id && ['hired', 'onway', 'started'].includes(j.status)).sort((a, b) => a.scheduledFor - b.scheduledFor);
      const done = mineAll.filter((j) => j.hiredId === me.id && j.status === 'done').sort((a, b) => b.doneAt - a.doneAt);
      const monthStart = new Date(); monthStart.setDate(monthStart.getDate() - 28);
      const recent = done.filter((j) => j.doneAt > monthStart.getTime());
      const net = (j) => j.pay ? j.pay.payout : j.agreed;
      const total = recent.reduce((a, j) => a + net(j), 0);
      const fees = recent.reduce((a, j) => a + (j.pay ? j.pay.fee : 0), 0);
      const held = booked.concat(done).filter((j) => j.pay && (j.pay.state === 'held' || j.pay.state === 'released')).reduce((a, j) => a + j.pay.payout, 0);
      const weeks = [3, 2, 1, 0].map((w) => recent.filter((j) => { const age = (Date.now() - j.doneAt) / ONSITE.DAY; return age >= w * 7 && age < (w + 1) * 7; }).reduce((a, j) => a + net(j), 0));
      const max = Math.max(...weeks, 1);
      const next = booked[0];
      const posted = s.jobs.filter((j) => j.customerId === ME().tradeCustomerId).sort((a, b) => b.postedAt - a.postedAt);
      const list = { applied, booked, done, posted }[ui.workSeg];
      return '<div class="top"><div class="grow"><h1>My work</h1></div>' + bell('trade') + '</div><div class="scroll"><div class="pad">' +
        '<div class="earn"><div class="muted sm">Earned in the last 4 weeks</div><div class="big" data-count="' + total + '" data-pre="£">£0</div><div class="muted sm" style="margin-top:8px">Paid out from ' + recent.length + ' jobs, after ' + ONSITE.money(fees) + ' in ON SITE fees. ' + (held ? '<span style="color:var(--text)">' + ONSITE.money(held) + ' more on its way.</span>' : '') + '</div>' +
        '<div class="bars">' + weeks.map((v, i) => '<div><b>' + (v ? ONSITE.money(v) : '') + '</b><i style="height:' + Math.max(6, v / max * 78) + '%;animation-delay:' + (i * 0.08) + 's"></i><span>' + (i === 3 ? 'This week' : (3 - i) + 'w ago') + '</span></div>').join('') + '</div></div>' +
        '<div class="saved"><div class="row" style="align-items:flex-end"><div class="grow"><div class="muted sm">Kept this year, not spent on leads</div><div class="big2" data-count="' + (me.appsYear || 0) * ONSITE.LEAD_PRICE + '" data-pre="£">£0</div></div><span class="pill0">£0 paid</span></div>' +
        '<p class="muted xs" style="margin-top:8px">' + (me.appsYear || 0) + ' jobs applied for this year. On lead sites that\'s about ' + ONSITE.money(ONSITE.LEAD_PRICE) + ' a lead, win or lose.</p></div>' +
        (next ? '<div class="h2">Up next</div><div class="today"><div class="row"><div class="grow"><div class="muted sm">' + ONSITE.dayLabel(next.scheduledFor) + '</div><div class="when">' + ONSITE.clock(next.scheduledFor) + '</div></div><span class="status live"><i></i>' + ({ hired: 'Booked', onway: 'On the way', started: 'In progress' })[next.status] + '</span></div>' +
          '<div style="margin:12px 0 14px"><b style="font-weight:600">' + esc(next.title) + '</b><div class="muted sm">' + esc(shortName(ONSITE.customer(next.customerId).name) + ', ' + next.area + ', ' + ONSITE.money(next.agreed) + ' agreed') + '</div></div>' +
          '<div class="row" style="gap:8px"><button class="btn dk sm" style="flex:1" data-go="tjob" data-id="' + next.id + '">' + I('map', 17) + 'Details</button>' +
          ({ hired: '<button class="btn hi sm" style="flex:1" data-act="tstatus" data-job="' + next.id + '" data-s="onway">' + I('van', 17) + 'On my way</button>', onway: '<button class="btn hi sm" style="flex:1" data-act="tstatus" data-job="' + next.id + '" data-s="started">Start job</button>', started: '<button class="btn hi sm" style="flex:1" data-act="tstatus" data-job="' + next.id + '" data-s="done">Mark complete</button>' })[next.status] + '</div></div>' : '') +
        '<div class="seg" style="margin-top:24px"><button class="' + (ui.workSeg === 'applied' ? 'on' : '') + '" data-act="wseg" data-id="applied">Applied (' + applied.length + ')</button><button class="' + (ui.workSeg === 'booked' ? 'on' : '') + '" data-act="wseg" data-id="booked">Booked (' + booked.length + ')</button><button class="' + (ui.workSeg === 'done' ? 'on' : '') + '" data-act="wseg" data-id="done">Done</button><button class="' + (ui.workSeg === 'posted' ? 'on' : '') + '" data-act="wseg" data-id="posted">Posted' + (posted.length ? ' (' + posted.length + ')' : '') + '</button></div>' +
        (ui.workSeg === 'posted' ? teamTeaser() : '') +
        (ui.workSeg === 'posted' ? '<button class="card row" data-act="post" data-trade="labourer" style="width:100%;text-align:left;margin-top:14px">' + tic('labourer') + '<div class="grow"><b style="font-weight:600">Need a hand tomorrow?</b><div class="muted sm">Post a day-rate job for a labourer or another trade. Free.</div></div>' + I('next', 18, 'muted') + '</button>' : '') +
        '<div class="list">' + ((ui.workSeg === 'posted' ? list.map(custJobRow) : list.map(tradeJobRow)).join('') || '<div class="empty">Nothing here yet. Find work and apply, it\'s free.</div>') + '</div></div></div>';
    },
    mount(el, p, ctx) {
      if (ctx.counted) $$('[data-count]', el).forEach((n) => { n.textContent = (n.dataset.pre || '') + (+n.dataset.count).toLocaleString('en-GB'); });
      else { ctx.counted = true; countUp(el); }
    },
  };

  function foundingCard(t) {
    // founding places: trades flagged in the store plus those verified through HQ recruitment campaigns
    let fromCampaigns = 26;
    try { const g = JSON.parse(localStorage.getItem('os-hq-grow-v1') || 'null'); if (g && g.campaigns) fromCampaigns = g.campaigns.filter((c) => c.side === 'supply').reduce((a, c) => a + ((c.f && c.f.verified) || 0), 0); } catch (e) {}
    const target = S().foundingTarget || 100, taken = Math.min(target, S().traders.filter((x) => x.founding).length + fromCampaigns);
    return '<div class="card fcard" style="margin-top:18px"><div class="row" style="align-items:flex-start">' + OS_MARK(40) + '<div class="grow"><b style="font-weight:700;font-size:16px">' + (t.founding ? 'Founding member #' + t.foundingNo : 'Founding 100') + '</b><div class="muted sm" style="margin-top:2px">One of the first ' + target + ' trades on ON SITE. ' + taken + ' of ' + target + ' places taken.</div></div></div>' +
      '<div class="fbar"><i style="width:' + Math.round(taken / target * 100) + '%"></i></div>' +
      '<div class="row" style="margin-top:14px"><div class="grow sm t2">You\'ve invited <b>' + (t.invites || 0) + '</b> trades' + (t.invitesJoined ? ', <b>' + t.invitesJoined + '</b> joined' : '') + '.</div><button class="btn hi sm" data-act="invite">' + I('send', 16) + 'Invite a mate</button></div></div>';
  }

  const plural = (n) => /man$/.test(n) ? n.replace(/man$/, 'men') : /(er|or|ian|eer|smith|ter)$/.test(n) ? n + 's' : /decorator$/.test(n) ? n.replace(/^Painter and decorator$/, 'Painters and decorators') : n;
  const endOfDay = () => { const e = ONSITE.atDay(0, 18); return Date.now() < e - ONSITE.HOUR ? e : Date.now() + 3 * ONSITE.HOUR; };
  const laterToday = () => { const f = ONSITE.atDay(0, 14); return Date.now() < f - ONSITE.HOUR ? f : Math.ceil((Date.now() + 2 * ONSITE.HOUR) / (30 * ONSITE.MIN)) * 30 * ONSITE.MIN; };
  function teamTeaser() {
    const team = teamIds().map(ONSITE.trader).filter(Boolean), free = team.filter((t) => t.online || t.freeTomorrow).length;
    return '<button class="card row teamcard" data-go="team" style="width:100%;text-align:left;margin-top:18px"><div class="tic">' + I('team', 20) + '</div><div class="grow"><b style="font-weight:700">My Team</b><div class="muted sm">' + team.length + ' people you trust. ' + free + ' free now or tomorrow.</div></div><div class="faces">' + team.slice(0, 3).map((t) => av(t.name, t.tone, 's')).join('') + '</div></button>';
  }
  /* Community: questions, recommendations, tips and requests for a hand. */
  const PKIND = { help: ['Need a hand', 'hammer'], question: ['Question', 'chat'], recommend: ['Recommendation', 'star'], tip: ['Tip', 'sparkle'] };
  SCREENS.community = {
    render(p) {
      const f = ui.cfilter || 'all', me = meTrader();
      const posts = (S().posts || []).filter((x) => !x.hidden && (f === 'all' || x.kind === f));
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t">Community</div><button class="ib" data-act="newpost" aria-label="New post" style="background:var(--hi);color:var(--hi-ink)">' + I('plus', 20) + '</button></div>' +
        '<div class="scroll"><div class="pad"><p class="muted sm" style="margin:2px 0 12px">Trades near you. Ask, recommend, share a tip, or ask for a hand and turn it into a job.</p>' +
        '<div class="row" style="gap:6px;overflow-x:auto;margin:0 -20px;padding:0 20px;scrollbar-width:none">' + [['all', 'All']].concat(Object.keys(PKIND).map((k) => [k, PKIND[k][0]])).map(([k, l]) => '<button class="chip ' + (f === k ? 'on' : '') + '" data-act="cfilter" data-v="' + k + '" style="height:34px">' + l + '</button>').join('') + '</div>' +
        '<div class="list" style="margin-top:8px">' + (posts.map((x) => {
          const a = ONSITE.trader(x.authorId), mine = x.authorId === me.id, open = p.open === x.id;
          return '<div class="post' + (open ? ' open' : '') + '"><div class="row" style="align-items:flex-start">' + av(a.name, a.tone, 's') + '<div class="grow"><div class="row" style="gap:8px"><b style="font-weight:600;font-size:14px">' + esc(mine ? 'You' : a.name) + '</b><span class="muted xs">' + esc(ONSITE.trade(a.trade).name + ', ' + x.area) + '</span></div><div class="pk">' + I(PKIND[x.kind][1], 13) + PKIND[x.kind][0] + ' · ' + ONSITE.ago(x.at) + '</div></div></div>' +
            '<p class="ptext">' + esc(x.text) + '</p>' +
            '<div class="pacts"><button data-act="plike" data-id="' + x.id + '" class="' + (x.liked ? 'on' : '') + '">' + I('star', 15) + x.likes + '</button><button data-act="popen" data-id="' + x.id + '">' + I('chat', 15) + x.replies.length + (x.replies.length === 1 ? ' reply' : ' replies') + '</button>' +
            (x.kind === 'help' && mine && !x.jobId ? '<button data-act="p2job" data-id="' + x.id + '" class="hi">' + I('briefcase', 15) + 'Turn into a job</button>' : x.jobId ? '<span class="muted xs" style="margin-left:auto">Posted as a job</span>' : '') + '</div>' +
            (open ? '<div class="replies">' + x.replies.map((r) => { const ra = ONSITE.trader(r.authorId); return '<div class="rep"><b>' + esc(r.authorId === me.id ? 'You' : ra.name) + '</b> ' + esc(r.text) + '<div class="muted xs">' + ONSITE.ago(r.at) + '</div></div>'; }).join('') +
              '<div class="composer inl"><input id="rp-' + x.id + '" placeholder="Reply"><button class="send" data-act="preply" data-id="' + x.id + '">' + I('send', 17) + '</button></div></div>' : '') + '</div>';
        }).join('') || '<div class="empty">Nothing here yet. Start the conversation.</div>') + '</div>' +
        '<p class="muted xs" style="margin-top:14px">Keep it friendly and about the trade. Posts that break the rules are removed by the ON SITE team.</p></div></div>';
    },
  };
  /* Join as a trade: sign up and send documents for checking. Lands in the HQ verification queue. */
  let jf = null;
  SCREENS.join = {
    modal: true, static: true,
    render() {
      jf = { step: 0, trade: null, name: '', business: '', btype: 'sole', companyNo: '', years: '', email: '', area: meCustomer().area, route: 'qualified', accred: '', insurance: '£2m public liability', idType: 'Driving licence', idPhoto: false, selfie: false };
      const areas = Object.keys(ONSITE.AREAS);
      return '<div class="nav"><button class="ib" data-act="jback">' + I('back', 20) + '</button><div class="t">Join ON SITE</div><button class="ib" data-act="back">' + I('close', 19) + '</button></div>' +
        '<div class="prog"><i id="jbar"></i></div><div class="steps">' +
        '<div class="step" data-s="0"><h2>What\'s your trade?</h2><p class="muted">Free to join. No lead fees, ever.</p><div class="tgrid">' + ONSITE.tradesOn().map((t) => '<button data-act="jtrade" data-id="' + t.id + '">' + I(t.icon, 26) + esc(t.name) + '</button>').join('') + '</div></div>' +
        '<div class="step" data-s="1"><h2>About your business</h2><p class="muted">This is what customers and other trades see.</p>' +
          '<label class="fld"><span>Your name</span><input id="jname" placeholder="First and last name"></label>' +
          '<label class="fld"><span>Business name</span><input id="jbiz" placeholder="e.g. Smith Plumbing"></label>' +
          '<div class="fld"><span>Business type</span><div class="sgrid"><button class="chip" data-act="jbtype" data-v="sole">Sole trader</button><button class="chip" data-act="jbtype" data-v="ltd">Limited company</button></div></div>' +
          '<label class="fld" id="jcoh" style="display:none"><span>Companies House number</span><input id="jcno" inputmode="numeric" placeholder="8 digits"></label>' +
          '<label class="fld"><span>Years in the trade</span><input id="jyears" inputmode="numeric" placeholder="e.g. 8"></label>' +
          '<label class="fld"><span>Business email <em class="muted" style="font-style:normal;font-weight:500">(not shown on your profile)</em></span><input id="jemail" type="email" placeholder="you@business.co.uk"></label>' +
          '<label class="fld"><span>Where you\'re based</span><select id="jarea">' + areas.map((a) => '<option' + (a === jf.area ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></label></div>' +
        '<div class="step" data-s="2"><h2>How should we check you?</h2><p class="muted">Pick the route that fits. Both are welcome.</p>' +
          '<div class="opts"><button class="opt" data-act="jroute" data-v="qualified"><span>Qualifications<small class="muted" style="display:block;font-weight:500;font-size:12px">NVQs, certificates or scheme membership we can check. Earns the blue Qualified tick.</small></span><i></i></button><button class="opt" data-act="jroute" data-v="experience"><span>Experience<small class="muted" style="display:block;font-weight:500;font-size:12px">Years on the tools, references and past work. Earns the orange Experienced tick.</small></span><i></i></button></div>' +
          '<label class="fld" id="jacc"><span>Qualification or scheme</span><input id="jaccred" placeholder="e.g. NICEIC, Gas Safe 123456, NVQ Level 3"></label>' +
          '<div class="fld"><span>Public liability insurance</span><div class="opts">' + ['£1m public liability', '£2m public liability', '£5m public liability', 'None yet'].map((v) => '<button class="opt" data-act="jins" data-v="' + v + '">' + v + '<i></i></button>').join('') + '</div></div></div>' +
        '<div class="step" data-s="3"><h2>Prove it\'s you</h2><p class="muted">Used for checking only. Never shown on your profile.</p>' +
          '<div class="fld"><span>Document type</span><div class="sgrid"><button class="chip" data-act="jid" data-v="Driving licence">Driving licence</button><button class="chip" data-act="jid" data-v="Passport">Passport</button></div></div>' +
          '<label class="upl" id="jidl">' + I('camera', 20) + '<span class="grow"><b>Attach a photo of your ID</b><small>A clear photo of the whole document</small></span><input type="file" accept="image/*" hidden id="jidf"></label>' +
          '<label class="upl" id="jsel">' + I('user', 20) + '<span class="grow"><b>Take a selfie holding your ID</b><small>Hold it next to your face so both are clear</small></span><input type="file" accept="image/*" capture="user" hidden id="jself"></label></div>' +
        '<div class="step" data-s="4"><h2>Ready to send</h2><p class="muted">We check everything by hand, usually within a day. You can set up your profile while you wait.</p><div class="sum list" id="jsum"></div>' +
          '<div class="note">' + I('lock', 18) + '<span>Your documents and email are only seen by the ON SITE team.</span></div></div>' +
        '</div><div class="bottombar"><button class="btn hi" id="jnext" data-act="jnext">Continue</button></div>';
    },
    mount(el) {
      [['#jname', 'name'], ['#jbiz', 'business'], ['#jcno', 'companyNo'], ['#jyears', 'years'], ['#jemail', 'email'], ['#jaccred', 'accred']].forEach(([sel, k]) => $(sel, el).addEventListener('input', (e) => { jf[k] = e.target.value; joinSync(el); }));
      $('#jarea', el).addEventListener('change', (e) => { jf.area = e.target.value; });
      $('#jidf', el).addEventListener('change', () => { jf.idPhoto = true; joinSync(el); });
      $('#jself', el).addEventListener('change', () => { jf.selfie = true; joinSync(el); });
      joinSync(el);
    },
  };
  function joinSync(el) {
    $$('.step', el).forEach((x) => { const i = +x.dataset.s; x.classList.toggle('r', i > jf.step); x.classList.toggle('l', i < jf.step); });
    $('#jbar', el).style.width = ((jf.step + 1) / 5 * 100) + '%';
    $$('[data-act=jtrade]', el).forEach((b) => b.classList.toggle('on', b.dataset.id === jf.trade));
    $$('[data-act=jbtype]', el).forEach((b) => { const on = b.dataset.v === jf.btype; b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    $$('[data-act=jroute]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === jf.route));
    $$('[data-act=jins]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === jf.insurance));
    $$('[data-act=jid]', el).forEach((b) => { const on = b.dataset.v === jf.idType; b.classList.toggle('on', on); b.style.background = on ? '' : 'var(--panel)'; });
    $('#jcoh', el).style.display = jf.btype === 'ltd' ? '' : 'none';
    $('#jacc', el).style.display = jf.route === 'qualified' ? '' : 'none';
    $('#jidl', el).classList.toggle('done', jf.idPhoto); $('#jsel', el).classList.toggle('done', jf.selfie);
    $('b', $('#jidl', el)).textContent = jf.idPhoto ? 'ID photo added' : 'Attach a photo of your ID';
    $('b', $('#jsel', el)).textContent = jf.selfie ? 'Selfie added' : 'Take a selfie holding your ID';
    const ok = [!!jf.trade, jf.name.trim().length > 2 && jf.business.trim().length > 1 && /@/.test(jf.email) && (jf.btype === 'sole' || jf.companyNo.replace(/\D/g, '').length >= 8), jf.route === 'experience' || jf.accred.trim().length > 2, jf.idPhoto && jf.selfie, true][jf.step];
    const nx = $('#jnext', el); nx.disabled = !ok; nx.innerHTML = jf.step === 4 ? I('send', 19) + 'Send for checking' : 'Continue';
    $('.bottombar', el).style.display = jf.step === 0 ? 'none' : '';
    if (jf.step === 4) $('#jsum', el).innerHTML = [['Trade', ONSITE.trade(jf.trade).name], ['Name', jf.name], ['Business', jf.business + (jf.btype === 'ltd' ? ', Ltd ' + jf.companyNo : ', sole trader')], ['Based in', jf.area], ['Route', jf.route === 'qualified' ? 'Qualifications: ' + jf.accred : 'Experience: ' + (jf.years || '?') + ' years'], ['Insurance', jf.insurance], ['ID', jf.idType + ' and selfie']].map(([k, v]) => '<div class="item"><span class="muted sm" style="width:80px">' + k + '</span><b class="grow" style="font-weight:600;font-size:14.5px">' + esc(v) + '</b></div>').join('');
  }
  /* My Team: the people you've worked with and trust, grouped by trade, ready to rebook. */
  SCREENS.team = {
    render() {
      const team = teamIds().map(ONSITE.trader).filter(Boolean);
      const groups = {}; team.forEach((t) => { (groups[t.trade] = groups[t.trade] || []).push(t); });
      return '<div class="nav"><button class="ib" data-act="back">' + I('back', 20) + '</button><div class="t">My Team</div><button class="ib" data-act="post" data-team="1" aria-label="Post to My Team first">' + I('plus', 20) + '</button></div>' +
        '<div class="scroll"><div class="pad"><p class="muted sm" style="margin:4px 0 6px">People you\'ve worked with and trust. Book them again in a tap, or send a job to your team first before it goes out to everyone nearby. Being in your team doesn\'t mean they work for you.</p>' +
        Object.keys(groups).map((tr) => '<div class="h2">' + esc(plural(ONSITE.trade(tr).name)) + '<small>' + groups[tr].length + '</small></div><div class="list">' + groups[tr].map((t) => {
          const hist = together(t.id).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), last = hist[0];
          const busyCls = t.online ? 'ok' : t.freeTomorrow ? 'ok2' : '';
          return '<div class="item tm">' + av(t.name, t.tone, '', t.online) + '<div class="grow"><b style="font-weight:600">' + esc(t.name) + '</b><div class="muted xs">' + esc(t.business) + ', ' + ONSITE.money(t.dayRate) + ' a day</div>' +
            '<div class="xs avl ' + busyCls + '">' + esc(t.online ? ONSITE.availLabel(t) : t.freeTomorrow ? 'Free tomorrow' : ONSITE.availLabel(t)) + '</div>' +
            '<div class="muted xs" style="margin-top:2px">' + (hist.length ? hist.length + ' job' + (hist.length > 1 ? 's' : '') + ' together, last ' + ONSITE.ago(last.doneAt || last.postedAt).toLowerCase() : 'No jobs together yet') + '</div></div>' +
            '<div class="tmacts"><button class="btn hi sm" data-act="crewbook" data-t="' + t.id + '">Book</button><button class="btn dk sm" data-go="tprofile" data-id="' + t.id + '">Profile</button></div></div>';
        }).join('') + '</div>').join('') +
        (team.length ? '' : '<div class="empty">Nobody here yet. Anyone you book through ON SITE can be added to your team.</div>') +
        '<button class="card row" data-act="post" data-team="1" style="width:100%;text-align:left;margin-top:18px">' + I('send', 20) + '<div class="grow"><b style="font-weight:600">Send a job to My Team first</b><div class="muted sm">They get 30 minutes to accept before it goes out to everyone nearby.</div></div>' + I('next', 18, 'muted') + '</button>' +
        '<p class="muted xs" style="margin-top:14px">Bookings with your team are paid through ON SITE like any other job, so you get the records, receipts and payment protection.</p></div></div>';
    },
  };
  function crewBlock() {
    const crew = (S().crew || []).map(ONSITE.trader).filter(Boolean);
    if (!crew.length) return '';
    return '<div class="h2" style="margin-top:22px">My Team<small>Rebook in one tap</small></div><div class="list">' + crew.map((t) => '<div class="item">' + av(t.name, t.tone, 's', t.online) +
      '<div class="grow"><b style="font-weight:600">' + esc(t.name) + '</b><div class="muted xs">' + esc(ONSITE.trade(t.trade).name) + ', ' + ONSITE.money(t.dayRate) + ' a day</div>' +
      '<div class="xs" style="margin-top:3px;font-weight:600;color:' + (t.freeTomorrow ? 'var(--ok)' : 'var(--muted)') + '">' + (t.freeTomorrow ? 'Free tomorrow' : 'Busy tomorrow') + '</div></div>' +
      '<button class="btn ' + (t.freeTomorrow ? 'hi' : 'dk') + ' sm" data-act="crewbook" data-t="' + t.id + '">Book</button></div>').join('') + '</div>';
  }

  /* Trade: account */
  SCREENS.tacct = {
    render() {
      const t = meTrader();
      return '<div class="top"><div class="grow"><h1>Account</h1></div></div><div class="scroll"><div class="pad">' +
        '<div class="row" style="padding:6px 0 4px">' + av(t.name, t.tone, 'lg', t.online) + '<div class="grow"><h2 style="font-size:22px">' + esc(t.name) + '</h2><div class="muted sm">' + esc(t.business + ', ' + ONSITE.trade(t.trade).name) + '</div><div class="row" style="gap:12px;margin-top:6px">' + stars(t.rating, t.reviews) + verified + '</div></div></div>' +
        '<div class="figs" style="margin:20px 0 6px"><div><b>' + t.jobsDone + '</b><span>Jobs done</span></div><div><b>' + t.reviews + '</b><span>Reviews</span></div><div><b>£0</b><span>Lead fees</span></div></div>' +
        foundingCard(t) +
        '<div class="h2">Documents<small>All checked</small></div><div class="list">' + t.docs.map((d) => '<div class="doc"><div class="tic s">' + I('check', 17) + '</div><div class="grow"><b style="font-weight:600;font-size:14.5px">' + esc(d.type) + '</b><div class="muted sm">' + esc(d.detail) + '</div></div></div>').join('') + '</div>' +
        '<div class="h2">Settings</div><div class="list">' +
        '<button class="mrow" data-go="tprofile" data-id="' + t.id + '">' + I('eye', 20) + '<span class="grow">My public profile</span>' + I('next', 17) + '</button>' +
        [['team', 'My Team', teamIds().length + ' people', 'go:team'], ['clock', 'Availability', ONSITE.availLabel(t), 'availset'], ['lock', 'Location privacy', 'Within ' + (t.privacy || 0.2) + ' mi', 'privacy'], ['pin', 'Travel radius', (t.travel || 10) + ' miles', 'privacy'], ['bell', 'Job alerts', (t.alerts ? t.alerts.trades.length + ' trade' + (t.alerts.trades.length > 1 ? 's' : '') + ', ' + t.alerts.radius + ' mi' : 'Instant'), 'alerts'], ['pound', 'Payouts', 'Bank ending 3381', 'payouts'], ['camera', 'Photos of my work', (meTrader().gallery || []).length + ' photos', 'gallery'], ['chat', 'Community', (S().posts || []).length + ' posts', 'go:community'], ['chat', 'Help and support', '', 'support'], ['doc', 'Terms and privacy', '', 'terms']].map(([ic, l, v, act]) => '<button class="mrow" ' + (act.startsWith('go:') ? 'data-go="' + act.slice(3) + '"' : act ? 'data-act="' + act + '"' : '') + '>' + I(ic, 20) + '<span class="grow">' + l + '</span><span class="muted sm ell" style="max-width:150px">' + esc(v) + '</span>' + I('next', 17) + '</button>').join('') +
        '<button class="mrow" data-act="ideas">' + I('sparkle', 20) + '<span class="grow">Suggest a feature</span>' + I('next', 17) + '</button>' +
        '<button class="mrow" data-act="mode" data-mode="customer">' + I('home', 20) + '<span class="grow">Open the customer app</span>' + I('next', 17) + '</button>' +
        '<button class="mrow" data-act="reset">' + I('refresh', 20) + '<span class="grow">Restart the demo</span></button></div>' +
        '<div class="brandfoot">' + OS_WORDMARK(22) + '<p class="muted xs">Built for the trade. Version 1.0</p></div></div></div>';
    },
  };

  /* ---------- actions ---------- */
  const ACTS = {
    back: () => pop(),
    notes: () => {
      const to = mode;
      const notes = S().notes.filter((n) => n.to === to).slice(0, 12);
      openSheet('<h2>Notifications</h2>' + (notes.length ? '<div class="list" style="margin-top:8px">' + notes.map((n) => '<button class="item" data-note="' + n.id + '">' + OS_MARK(30) + '<div class="grow"><div class="sm" style="' + (n.read ? 'color:var(--text-2)' : 'font-weight:600') + '">' + esc(n.text) + '</div><div class="muted xs" style="margin-top:2px">' + ONSITE.ago(n.at) + '</div></div></button>').join('') + '</div>' : '<p class="muted" style="padding:20px 0 10px">You\'re all caught up. Updates on your jobs will show here.</p>'));
      ONSITE.readNotes(to);
    },
    post: (b) => { closeSheet(); push('post', { trade: b.dataset.trade, invite: b.dataset.invite, team: b.dataset.team }); },
    repost: (b) => { ONSITE.repost(b.dataset.job); toast('Reposted. Trades nearby can see it again.'); refresh(top()); },
    cancelask: (b) => {
      const j = ONSITE.job(b.dataset.job), st = ONSITE.settings(), late = j.scheduledFor && j.scheduledFor - Date.now() < st.cancelFreeHours * ONSITE.HOUR;
      const keep = late && j.pay ? Math.round(j.pay.amount * st.lateCancelPct) : 0;
      openSheet('<h2>Cancel this booking?</h2><p class="muted sm" style="margin-top:6px">' + (late ? 'It\'s less than ' + st.cancelFreeHours + ' hours before the start, so ' + esc(first(ONSITE.trader(j.hiredId).name)) + ' keeps ' + ONSITE.money(keep) + ' for the late cancellation. You\'ll get ' + ONSITE.money((j.pay ? j.pay.total : 0) - keep) + ' back.' : 'You\'re more than ' + st.cancelFreeHours + ' hours away, so you get the full ' + ONSITE.money(j.pay ? j.pay.total : 0) + ' back.') + '</p>' +
        '<div class="opts" style="margin-top:12px">' + ['Plans changed', 'Found someone else', 'Job no longer needed'].map((r) => '<button class="opt" data-act="cancelok" data-job="' + j.id + '" data-v="' + r + '">' + r + '<i></i></button>').join('') + '</div>');
    },
    cancelok: (b) => { ONSITE.cancelBooking(b.dataset.job, 'customer', b.dataset.v); closeSheet(); toast('Booking cancelled. Your refund is on its way.'); },
    tcancel: (b) => {
      openSheet('<h2>Can\'t make it?</h2><p class="muted sm" style="margin-top:6px">The customer gets a full refund and the job goes back out. Cancellations show on your track record, so only cancel if you have to.</p><div class="opts" style="margin-top:12px">' + ['Ill or injured', 'Previous job overran', 'Van or tools problem', 'Something else'].map((r) => '<button class="opt" data-act="tcancelok" data-job="' + b.dataset.job + '" data-v="' + r + '">' + r + '<i></i></button>').join('') + '</div>');
    },
    tcancelok: (b) => { ONSITE.cancelBooking(b.dataset.job, 'trade', b.dataset.v); closeSheet(); pop(); toast('Booking cancelled. The customer has been refunded.'); },
    replyrev: (b) => openSheet('<h2>Reply to the review</h2><p class="muted sm">Your reply shows under the review on your profile. Keep it calm and factual.</p><label class="fld"><textarea id="rr" style="min-height:90px" placeholder="Thanks for having me..."></textarea></label><button class="btn hi block" style="margin-top:12px" data-act="replyrevok" data-job="' + b.dataset.job + '">Post reply</button>'),
    replyrevok: (b) => { const v = $('#rr').value.trim(); if (!v) return; ONSITE.respondReview(b.dataset.job, v); closeSheet(); toast('Reply posted.'); },
    savetrade: (b) => { ONSITE.toggleSaved(b.dataset.t); const on = (S().saved || []).includes(b.dataset.t); b.classList.toggle('on', on); toast(on ? 'Saved. Find them in your account.' : 'Removed from saved trades.'); },
    saved: () => {
      const list = (S().saved || []).map(ONSITE.trader).filter(Boolean);
      openSheet('<h2>Saved trades</h2><p class="muted sm">Trades you\'ve starred. Ask any of them for a quote in a tap.</p><div class="list" style="margin-top:8px">' + (list.map((t) => '<div class="item">' + av(t.name, t.tone, 's', t.online) + '<div class="grow"><b style="font-weight:600;font-size:14.5px">' + esc(t.name) + '</b><div class="muted xs">' + esc(ONSITE.trade(t.trade).name) + ', ' + esc(ONSITE.availLabel(t)) + '</div></div><button class="btn hi sm" data-act="post" data-trade="' + t.trade + '" data-invite="' + t.id + '">Ask</button></div>').join('') || '<p class="muted" style="padding:16px 0">Star a trade on their profile to save them here.</p>') + '</div>');
    },
    addresses: () => {
      const c = meCustomer();
      openSheet('<h2>My addresses</h2><p class="muted sm">Only shared with the trade you book.</p><div class="list" style="margin-top:8px">' + (c.addresses || []).map((a) => '<div class="item">' + I('home', 20) + '<div class="grow"><b style="font-weight:600;font-size:14.5px">' + esc(a.label) + '</b><div class="muted xs">' + esc(a.line + ', ' + a.postcode) + '</div></div></div>').join('') + '</div>' +
        '<label class="fld"><span>Add an address</span><input id="adl" placeholder="Name, e.g. Rental flat"></label><label class="fld"><input id="adline" placeholder="House number and street"></label><label class="fld"><input id="adpc" placeholder="Postcode"></label><button class="btn hi block" style="margin-top:12px" data-act="addaddr">Save address</button>');
    },
    addaddr: () => { const l = $('#adl').value.trim(), line = $('#adline').value.trim(), pc = $('#adpc').value.trim().toUpperCase(); if (!line || !pc) return; ONSITE.addAddress(meCustomer().id, { label: l || 'Address', line, postcode: pc }); ACTS.addresses(); toast('Address saved.'); },
    mypays: () => {
      const mine = S().jobs.filter((j) => j.customerId === myPosterId() && j.pay).sort((a, b) => b.pay.heldAt - a.pay.heldAt);
      openSheet('<h2>Payments and receipts</h2><div class="list" style="margin-top:8px">' + (mine.map((j) => { const [cls, l] = payState(j.pay); return '<button class="item" data-act="receipt" data-job="' + j.id + '"><div class="grow"><b style="font-weight:600;font-size:14px">' + esc(j.title) + '</b><div class="pstate ' + cls + '" style="margin-top:3px"><i></i>' + l + '</div></div><b>' + ONSITE.money(j.pay.total) + '</b></button>'; }).join('') || '<p class="muted" style="padding:16px 0">No payments yet.</p>') + '</div>');
    },
    howcheck: () => openSheet('<h2>How we check trades</h2><div class="list" style="margin-top:8px">' + [['shield', 'Identity', 'Photo ID and a selfie, matched by hand.'], ['briefcase', 'Business', 'Limited companies checked against Companies House. Sole traders give a trading name and address.'], ['doc', 'Insurance', 'Public liability certificate checked, and again when it renews.'], ['star', 'Qualified or Experienced', 'Blue tick: a qualification or scheme we\'ve confirmed, like Gas Safe or NICEIC. Orange tick: experience checked with references and past work.'], ['check', 'Reviews', 'Only from jobs booked and paid through ON SITE.']].map(([ic, t, d]) => '<div class="check">' + I(ic, 20) + '<div><b>' + t + '</b><span>' + d + '</span></div></div>').join('') + '</div><p class="muted xs" style="margin-top:10px">Ticks show what was checked. They don\'t replace getting a quote or seeing the work.</p>'),
    support: () => openSheet('<h2>Help and support</h2><div class="list" style="margin-top:6px">' + [['When does the trade get paid?', 'When you confirm the job is done. Until then ON SITE holds the money.'], ['Can I cancel?', 'Yes. Free up to ' + ONSITE.settings().cancelFreeHours + ' hours before. After that the trade keeps ' + Math.round(ONSITE.settings().lateCancelPct * 100) + '% for the late notice.'], ['Something went wrong on a job', 'Use Report a problem on the booking. Any money held stays held while we sort it out.']].map(([q, a]) => '<div class="check">' + I('chat', 18) + '<div><b>' + q + '</b><span>' + a + '</span></div></div>').join('') + '</div>' +
      '<label class="fld"><span>Message the ON SITE team</span><textarea id="sup" style="min-height:80px" placeholder="How can we help?"></textarea></label><button class="btn hi block" style="margin-top:12px" data-act="supportok">Send</button>'),
    supportok: () => { const v = $('#sup').value.trim(); if (!v) return; const who = mode === 'trade' ? meTrader().name : meCustomer().name; ONSITE.report('Support: ' + who, 'Support', v); closeSheet(); toast('Sent. We reply within the working day.'); },
    terms: () => openSheet('<h2>Terms and privacy</h2><div class="t2 sm" style="margin-top:8px;line-height:1.6"><p><b>Payments.</b> Customers pay through ON SITE when they book. We hold the money until the work is signed off, then pay the trade, less the ON SITE fee.</p><p style="margin-top:10px"><b>Your location.</b> Trades are shown in an approximate area, never their exact spot. Job addresses are shared only with the trade who\'s booked.</p><p style="margin-top:10px"><b>Your documents.</b> ID, insurance and qualifications are used for checking only and never shown publicly.</p><p style="margin-top:10px"><b>Reviews.</b> Only people who booked and paid can review. Trades can reply, and anyone can report a review they think is unfair.</p></div><p class="muted xs" style="margin-top:12px">Draft summary for the preview. Full terms to follow.</p>'),
    join: () => push('join'),
    jtrade: (b) => { jf.trade = b.dataset.id; joinSync(top().el); setTimeout(() => { jf.step = 1; joinSync(top().el); }, 260); },
    jbtype: (b) => { jf.btype = b.dataset.v; joinSync(top().el); },
    jroute: (b) => { jf.route = b.dataset.v; joinSync(top().el); },
    jins: (b) => { jf.insurance = b.dataset.v; joinSync(top().el); },
    jid: (b) => { jf.idType = b.dataset.v; joinSync(top().el); },
    jback: () => { if (jf.step === 0) return pop(); jf.step--; joinSync(top().el); },
    jnext: () => {
      if (jf.step < 4) { jf.step++; return joinSync(top().el); }
      const t = ONSITE.joinAsTrade({ name: jf.name.trim(), business: jf.business.trim(), trade: jf.trade, area: jf.area, route: jf.route, accred: jf.accred.trim(), years: parseInt(jf.years, 10) || 1, insurance: jf.insurance, companyNo: jf.btype === 'ltd' ? jf.companyNo.replace(/\D/g, '') : '', email: jf.email.trim(), idType: jf.idType, src: SRC });
      const el = top().el, ov = document.createElement('div'); ov.className = 'sent';
      ov.innerHTML = '<div class="radar"><i></i><i></i><i></i><div class="core">' + I('shield', 30) + '</div></div><h2>Thanks, ' + esc(first(t.name)) + '</h2><p>We\'re checking your documents now, usually within a day.<br>You\'ll get a message the moment you\'re live on the map.</p>';
      el.appendChild(ov); setTimeout(() => pop(), 3200);
    },
    waitlist: () => { pf.waitOk = true; closeSheet(); toast('You\'re on the list. We\'ll post your job the day we open near you.'); pop(); },
    cbasis: (b) => { pf.cbasis = b.dataset.v; postSync(top().el); },
    paddr: (b) => { pf.addr = +b.dataset.i; postSync(top().el); },
    gallery: () => {
      const t = meTrader();
      openSheet('<h2>Photos of my work</h2><p class="muted sm">Shown on your profile. Recent jobs work best.</p><div class="photos" id="gph" style="margin-top:12px">' + (t.gallery || []).map((u) => '<div class="ph" style="background-image:url(' + u + ')"></div>').join('') + '<label>' + I('camera', 22) + '<input type="file" accept="image/*" multiple hidden id="gfile"></label></div>', (bs) => {
        $('#gfile', bs).addEventListener('change', (e) => { [...e.target.files].slice(0, 6).forEach((f) => { const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'), k = 480 / Math.max(img.width, img.height); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ONSITE.addGallery(t.id, [c.toDataURL('image/jpeg', 0.72)]); ACTS.gallery(); }; img.src = r.result; }; r.readAsDataURL(f); }); });
      });
    },
    cfilter: (b) => { ui.cfilter = b.dataset.v; refresh(top()); },
    popen: (b) => { const e = top(); e.params.open = e.params.open === b.dataset.id ? null : b.dataset.id; refresh(e); },
    plike: (b) => { ONSITE.likePost(b.dataset.id); },
    preply: (b) => { const inp = $('#rp-' + b.dataset.id); const v = inp && inp.value.trim(); if (!v) return; ONSITE.replyPost(b.dataset.id, ME().traderId, v); },
    newpost: () => { ui.pkind = 'help'; openSheet('<h2>New post</h2><div class="sgrid" style="margin-top:10px">' + Object.keys(PKIND).map((k) => '<button class="chip ' + (k === 'help' ? 'on' : '') + '" data-act="pkind" data-v="' + k + '" style="' + (k === 'help' ? '' : 'background:var(--panel)') + '">' + PKIND[k][0] + '</button>').join('') + '</div><label class="fld"><textarea id="ptx" style="min-height:100px" placeholder="e.g. Need a labourer Thursday in Surbiton, £140 a day"></textarea></label><button class="btn hi block" style="margin-top:12px" data-act="postok">Post</button>'); },
    pkind: (b) => { ui.pkind = b.dataset.v; $$('[data-act=pkind]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); },
    postok: () => { const v = $('#ptx').value.trim(); if (!v) return; ONSITE.addPost(ME().traderId, ui.pkind || 'help', v); closeSheet(); ui.cfilter = 'all'; refresh(top()); },
    p2job: (b) => { const x = (S().posts || []).find((y) => y.id === b.dataset.id); ui.fromPost = x.id; push('post', { trade: 'labourer', title: x.text.slice(0, 60), fromPost: x.id }); },
    ftype: (b) => { ui.feedType = b.dataset.id; $$('[data-act=ftype]', top().el).forEach((x) => x.classList.toggle('on', x.dataset.id === ui.feedType)); refresh(top()); },
    availset: () => {
      const t = meTrader(), a = t.avail || { mode: 'off' };
      const days = [1, 2, 3, 4, 5, 6, 7];
      openSheet('<h2>When are you free?</h2><p class="muted sm">Only people nearby see you, and only as an approximate area. Availability switches off on its own so you never look free when you\'re not.</p>' +
        '<div class="opts" style="margin-top:14px">' +
        [['now', 'Available now', 'Until ' + ONSITE.clock(endOfDay())], ['now4', 'Available for the next 4 hours', 'Until ' + ONSITE.clock(Date.now() + 4 * ONSITE.HOUR)], ['later', 'Free later today', 'From ' + ONSITE.clock(laterToday())], ['dates', 'On selected dates', 'Pick the days below'], ['off', 'Unavailable', 'Hidden from the map']].map(([v, l, s]) => '<button class="opt ' + ((a.mode === v || (v === 'now' && a.mode === 'now')) ? 'on' : '') + '" data-act="availpick" data-v="' + v + '"><span>' + l + '<small class="muted" style="display:block;font-weight:500;font-size:12px">' + s + '</small></span><i></i></button>').join('') + '</div>' +
        '<div class="sgrid days" style="margin-top:12px;grid-template-columns:repeat(4,1fr)">' + days.map((d) => '<button class="chip ' + ((a.dates || []).includes(d) ? 'on' : '') + '" data-act="availday" data-d="' + d + '" style="' + ((a.dates || []).includes(d) ? '' : 'background:var(--panel)') + '">' + esc(ONSITE.dayLabel(ONSITE.atDay(d, 8)).replace(/ \d+ \w+$/, '')) + '</button>').join('') + '</div>' +
        '<button class="btn hi block" style="margin-top:16px" data-act="availok">Save</button>');
      ui.availPick = a.mode; ui.availDays = (a.dates || []).slice();
    },
    availpick: (b) => { ui.availPick = b.dataset.v; $$('[data-act=availpick]', $bs).forEach((x) => x.classList.toggle('on', x === b)); },
    availday: (b) => { const d = +b.dataset.d; ui.availDays = ui.availDays.includes(d) ? ui.availDays.filter((x) => x !== d) : ui.availDays.concat(d); b.classList.toggle('on'); b.style.background = b.classList.contains('on') ? '' : 'var(--panel)'; ui.availPick = 'dates'; $$('[data-act=availpick]', $bs).forEach((x) => x.classList.toggle('on', x.dataset.v === 'dates')); },
    availok: () => {
      const t = meTrader(), v = ui.availPick;
      if (v === 'now') ONSITE.setAvailability(t.id, 'now', { until: endOfDay() });
      else if (v === 'now4') ONSITE.setAvailability(t.id, 'now', { until: Date.now() + 4 * ONSITE.HOUR });
      else if (v === 'later') ONSITE.setAvailability(t.id, 'later', { from: laterToday() });
      else if (v === 'dates') ONSITE.setAvailability(t.id, 'dates', { dates: ui.availDays.sort((a, b) => a - b) });
      else ONSITE.setAvailability(t.id, 'off');
      closeSheet(); toast(ONSITE.availLabel(meTrader()) + '.');
    },
    privacy: () => {
      const t = meTrader();
      openSheet('<h2>Location and travel</h2><p class="muted sm">Two separate settings. What people can see, and how far you\'ll go for work.</p>' +
        '<div class="fld"><span>Show me on the map within</span><div class="sgrid" style="grid-template-columns:repeat(3,1fr)">' + [0.2, 0.5, 1].map((v) => '<button class="chip ' + ((t.privacy || 0.2) === v ? 'on' : '') + '" data-act="privpick" data-v="' + v + '" style="' + ((t.privacy || 0.2) === v ? '' : 'background:var(--panel)') + '">' + v + ' mi</button>').join('') + '</div></div>' +
        '<div class="note" style="margin-top:8px">' + I('lock', 16) + '<span>Your pin sits in a fixed area, not a circle around where you are, so nobody can work out your van, home or tools. Your exact location is never shown to anyone.</span></div>' +
        '<div class="fld"><span>Travel for work up to</span><div class="sgrid" style="grid-template-columns:repeat(4,1fr)">' + [5, 10, 15, 25].map((v) => '<button class="chip ' + ((t.travel || 10) === v ? 'on' : '') + '" data-act="travpick" data-v="' + v + '" style="' + ((t.travel || 10) === v ? '' : 'background:var(--panel)') + '">' + v + ' mi</button>').join('') + '</div></div>');
    },
    privpick: (b) => { ONSITE.setPrefs(ME().traderId, { privacy: +b.dataset.v }); $$('[data-act=privpick]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); },
    travpick: (b) => { ONSITE.setPrefs(ME().traderId, { travel: +b.dataset.v }); ui.feedRadius = Math.min(15, +b.dataset.v); $$('[data-act=travpick]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); },
    alerts: () => {
      const t = meTrader(), al = t.alerts || { trades: [t.trade], radius: 10, onlyAvailable: true };
      ui.alerts = JSON.parse(JSON.stringify(al));
      openSheet('<h2>Job alerts</h2><p class="muted sm">Only the jobs you can actually take. Nothing else.</p>' +
        '<div class="fld"><span>Trades</span><div class="tagrow" style="justify-content:flex-start">' + [t.trade, 'labourer', 'handyman'].concat(['electrician', 'plumber', 'carpenter'].filter((x) => x !== t.trade)).filter((v, i, a) => a.indexOf(v) === i).map((tr) => '<button class="chip ' + (al.trades.includes(tr) ? 'on' : '') + '" data-act="alerttrade" data-v="' + tr + '">' + esc(ONSITE.trade(tr).name) + '</button>').join('') + '</div></div>' +
        '<div class="fld"><span>Within</span><div class="sgrid" style="grid-template-columns:repeat(4,1fr)">' + [3, 5, 10, 15].map((v) => '<button class="chip ' + (al.radius === v ? 'on' : '') + '" data-act="alertrad" data-v="' + v + '" style="' + (al.radius === v ? '' : 'background:var(--panel)') + '">' + v + ' mi</button>').join('') + '</div></div>' +
        '<button class="ftrow" data-act="alertavail"><div class="grow"><b>Only when I\'m available</b><span>Quiet when you\'ve set yourself unavailable</span></div><span class="tog sm ' + (al.onlyAvailable ? 'on' : '') + '"></span></button>' +
        '<button class="btn hi block" style="margin-top:16px" data-act="alertok">Save alerts</button>');
    },
    alerttrade: (b) => { const v = b.dataset.v, a = ui.alerts; a.trades = a.trades.includes(v) ? a.trades.filter((x) => x !== v) : a.trades.concat(v); b.classList.toggle('on'); },
    alertrad: (b) => { ui.alerts.radius = +b.dataset.v; $$('[data-act=alertrad]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); },
    alertavail: (b) => { ui.alerts.onlyAvailable = !ui.alerts.onlyAvailable; $('.tog', b).classList.toggle('on', ui.alerts.onlyAvailable); },
    alertok: () => { if (!ui.alerts.trades.length) ui.alerts.trades = [meTrader().trade]; ONSITE.setPrefs(ME().traderId, { alerts: ui.alerts }); closeSheet(); toast('Alerts saved.'); },
    payouts: () => {
      const t = meTrader(), mine = S().jobs.filter((j) => j.hiredId === t.id && j.pay).sort((a, b) => (b.pay.releasedAt || b.pay.heldAt) - (a.pay.releasedAt || a.pay.heldAt)).slice(0, 8);
      openSheet('<h2>Payouts</h2><p class="muted sm">Paid to the bank account ending 3381, usually the next working day after a job is signed off.</p><div class="list" style="margin-top:10px">' +
        mine.map((j) => { const [cls, l] = payState(j.pay); return '<div class="item"><div class="grow"><b style="font-weight:600;font-size:14px">' + esc(j.title) + '</b><div class="pstate ' + cls + '" style="margin-top:3px"><i></i>' + l + '</div></div><div style="text-align:right"><b>' + ONSITE.money(j.pay.payout) + '</b><div class="muted xs">fee ' + ONSITE.money(j.pay.fee) + '</div></div></div>'; }).join('') + '</div>');
    },
    release: (b) => {
      const j = ONSITE.job(b.dataset.job), t = ONSITE.trader(j.hiredId);
      openSheet('<h2>Release ' + ONSITE.money(j.pay.total) + ' to ' + esc(first(t.name)) + '?</h2><p class="muted sm" style="margin-top:6px">Only release it if the work is done as agreed. If something isn\'t right, report it instead and we\'ll keep the money held while we sort it out.</p>' +
        '<button class="btn hi block" style="margin-top:18px" data-act="releaseok" data-job="' + j.id + '">Yes, the job is done</button><button class="btn dk block" style="margin-top:8px" data-act="report" data-job="' + j.id + '">Something\'s not right</button>');
    },
    releaseok: (b) => { closeSheet(); ONSITE.releasePay(b.dataset.job); confetti(); },
    receipt: (b) => {
      const j = ONSITE.job(b.dataset.job), p = j.pay, t = ONSITE.trader(j.hiredId), c = ONSITE.customer(j.customerId);
      openSheet('<h2>Receipt</h2><p class="muted sm">' + esc(j.ref) + ', ' + ONSITE.dayLabel(p.heldAt) + '</p><div class="plines" style="margin-top:12px">' +
        [['Job', j.title], ['Trade', t.name + ', ' + t.business], ['Paid by', c.name], ['Booking', ONSITE.money(p.amount - (j.extras || []).reduce((a, x) => a + x.amount, 0))]].concat((j.extras || []).map((x) => ['Approved extra', ONSITE.money(x.amount)])).concat((p.customerFee ? [['ON SITE fee', ONSITE.money(p.customerFee)]] : []).concat([['Total paid', ONSITE.money(p.total)], ['Card', p.method], ['Status', payState(p)[1]]])).map(([k, v]) => '<div><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>').join('') + '</div>' +
        '<p class="muted xs" style="margin-top:12px">ON SITE collects the payment on behalf of the trade. ' + (p.customerFee ? (p.tradeFee ? 'The ON SITE fee is shared between you and the trade.' : 'The ON SITE fee is shown above.') : 'The ON SITE fee comes out of the trade\'s payout.') + '</p>');
    },
    report: (b) => {
      const j = ONSITE.job(b.dataset.job);
      openSheet('<h2>Report a problem</h2><p class="muted sm">' + esc(j.title) + '. If money is held, it stays held while we look into it.</p><div class="opts" style="margin-top:12px">' +
        ['Didn\'t turn up', 'Cancelled at the last minute', 'Work not finished', 'Asked to be paid in cash', 'Something else'].map((k) => '<button class="opt" data-act="reportok" data-job="' + j.id + '" data-v="' + esc(k) + '">' + esc(k) + '<i></i></button>').join('') + '</div>');
    },
    reportok: (b) => { const j = ONSITE.job(b.dataset.job); ONSITE.report('Job ' + j.ref, b.dataset.v, b.dataset.v + ' on ' + j.title + '.', j.id); closeSheet(); toast('Thanks. The ON SITE team will look at it today.'); },
    change: (b) => {
      openSheet('<h2>Ask to change the job</h2><p class="muted sm">Extra work or extra time. Nothing is added until it\'s approved, and the agreed price stays the same until then.</p><div class="sgrid" style="margin-top:12px"><button class="chip on" data-act="chkind" data-v="work">Extra work</button><button class="chip" data-act="chkind" data-v="time" style="background:var(--panel)">Extra time</button></div>' +
        '<label class="fld"><span>Amount</span><div class="money"><input id="cha" inputmode="numeric" placeholder="0"></div></label><label class="fld"><span>What and why</span><textarea id="chd" style="min-height:80px" placeholder="e.g. Second socket behind the fridge, found while fitting"></textarea></label>' +
        '<button class="btn hi block" style="margin-top:16px" data-act="changeok" data-job="' + b.dataset.job + '">Send for approval</button>');
      ui.chKind = 'work';
    },
    chkind: (b) => { ui.chKind = b.dataset.v; $$('[data-act=chkind]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); const d = $('#chd'); if (d) d.placeholder = ui.chKind === 'time' ? 'e.g. Two more hours to finish the second fix' : 'e.g. Second socket behind the fridge, found while fitting'; },
    changeok: (b) => { const v = parseInt(($('#cha').value || '').replace(/[^0-9]/g, ''), 10); if (!v) return; const txt = $('#chd').value.trim() || (ui.chKind === 'time' ? 'Extra time to finish the job' : 'Extra work found on the day'); closeSheet(); ONSITE.requestChange(b.dataset.job, ME().traderId, v, (ui.chKind === 'time' ? 'Extra time: ' : '') + txt); },
    approve: (b) => { ONSITE.approveChange(b.dataset.job, b.dataset.t, +b.dataset.i); confetti(); },
    passon: (b) => {
      const j = ONSITE.job(b.dataset.job), team = teamIds().map(ONSITE.trader).filter((t) => t && t.id !== ME().traderId);
      const fit = team.filter((t) => t.trade === j.trade), rest = team.filter((t) => t.trade !== j.trade);
      openSheet('<h2>Pass it on</h2><p class="muted sm">They\'ll see it before anyone else and can apply in the normal way.</p><div class="list" style="margin-top:10px">' +
        fit.concat(rest).map((t) => '<div class="item">' + av(t.name, t.tone, 's', t.online) + '<div class="grow"><b style="font-weight:600;font-size:14.5px">' + esc(t.name) + '</b><div class="muted xs">' + esc(ONSITE.trade(t.trade).name) + (t.trade === j.trade ? ', right trade' : '') + '</div></div><button class="btn ' + (t.trade === j.trade ? 'hi' : 'dk') + ' sm" data-act="passok" data-job="' + j.id + '" data-t="' + t.id + '">Send</button></div>').join('') + '</div>' +
        '<p class="muted xs" style="margin-top:12px">Not in your team? Share the job on WhatsApp from the job page.</p>');
    },
    passok: (b) => { ONSITE.refer(b.dataset.job, ME().traderId, b.dataset.t); closeSheet(); toast('Sent to ' + first(ONSITE.trader(b.dataset.t).name) + '.'); },
    teamadd: (b) => { ONSITE.addToCrew(b.dataset.t); refresh(top()); toast(first(ONSITE.trader(b.dataset.t).name) + ' added to My Team.'); },
    paybasis: (b) => { pf.basis = b.dataset.v; postSync(top().el); },
    pteam: () => { pf.teamFirst = !pf.teamFirst; postSync(top().el); },
    hfilter: (b) => { ui.homeFilter = b.dataset.id; ui.sel = null; const e = stack[0]; $('#peek', e.el).classList.remove('show'); refresh(e); },
    jseg: (b) => { ui.jobsSeg = b.dataset.id; refresh(top()); },
    wseg: (b) => { ui.workSeg = b.dataset.id; refresh(top()); },
    fview: (b) => { ui.feedView = b.dataset.id; const nx = ui.feedView === 'list' ? 'map' : 'list'; b.dataset.id = nx; b.innerHTML = I(nx, 20); refresh(top()); },
    fscope: (b) => { ui.feedScope = b.dataset.id; $$('[data-act=fscope]', top().el).forEach((x) => x.classList.toggle('on', x.dataset.id === ui.feedScope)); refresh(top()); },
    fradius: (b) => { ui.feedRadius = +b.dataset.id; $$('[data-act=fradius]', top().el).forEach((x) => x.classList.toggle('on', x.dataset.id === b.dataset.id)); refresh(top()); },
    online: () => { const t = meTrader(); ONSITE.setOnline(t.id, !t.online); if (t.online) toast('You\'re live on the map. Customers nearby can see you now.'); },
    shortlist: (b) => { const a = ONSITE.job(b.dataset.job).applications.find((x) => x.traderId === b.dataset.t); ONSITE.shortlist(b.dataset.job, b.dataset.t, a.status !== 'shortlisted'); },
    hire: (b) => {
      const j = ONSITE.job(b.dataset.job), t = ONSITE.trader(b.dataset.t), a = j.applications.find((x) => x.traderId === t.id);
      const total = j.hourly ? a.quote * j.hourly.hours : j.dayRate ? a.quote * ONSITE.daysOf(j.duration) : a.quote;
      const fz = ONSITE.fees(total), st = ONSITE.settings(), dep = !j.dayRate && !j.hourly && total >= st.depositOver ? Math.round(total * st.depositPct) : 0;
      const lines = j.hourly ? [[ONSITE.money(a.quote) + ' an hour x ' + j.hourly.hours + ' hours', ONSITE.money(total)]] : j.dayRate ? [[ONSITE.money(a.quote) + ' a day x ' + ONSITE.daysOf(j.duration) + (ONSITE.daysOf(j.duration) === 1 ? ' day' : ' days'), ONSITE.money(total)]] : [['Agreed price', ONSITE.money(total)]];
      openSheet('<div class="row" style="gap:12px;margin-bottom:6px">' + av(t.name, t.tone) + '<div class="grow"><h2 style="font-size:20px">Book ' + esc(first(t.name)) + '</h2><div class="muted sm ell">' + esc(j.title) + '</div></div></div>' +
        '<div class="plines checkout">' + lines.map(([k, v]) => '<div><span>' + esc(k) + '</span><b>' + v + '</b></div>').join('') + '<div><span>ON SITE fee</span><b>' + (fz.customerFee ? ONSITE.money(fz.customerFee) : '£0') + '</b></div>' + (dep ? '<div><span>Balance when the job is signed off</span><b>' + ONSITE.money(fz.total - dep) + '</b></div>' : '') + '<div class="tot"><span>' + (dep ? 'Deposit today' : 'You pay today') + '</span><b>' + ONSITE.money(dep || fz.total) + '</b></div></div>' +
        '<div class="cardpick">' + I('lock', 16) + '<span class="grow">Visa ending 4242</span><span class="muted sm">Change</span></div>' +
        '<div class="note" style="margin:12px 0 18px">' + I('shield', 18) + '<span>ON SITE holds the money until you confirm the work is done, then ' + esc(first(t.name)) + ' is paid. Extra work is only added if you approve it. ' + esc(first(t.name)) + ' gets your address once you book.</span></div>' +
        '<button class="btn hi block" data-act="hireok" data-job="' + j.id + '" data-t="' + t.id + '">' + I('lock', 18) + 'Pay ' + ONSITE.money(dep || fz.total) + ' and book</button><button class="btn block" style="margin-top:6px;color:var(--muted)" data-act="closesheet">Not yet</button>');
    },
    hireok: (b) => {
      closeSheet(); ONSITE.hire(b.dataset.job, b.dataset.t); confetti();
      if (mode === 'trade') ONSITE.addToCrew(b.dataset.t);
      if (top().name !== 'cjob') { while (stack.length > 2) { destroy(stack.pop()); } stack.length > 1 && top().name !== 'cjob' && pop(); }
      setTimeout(() => toast('Paid and booked. ' + first(ONSITE.trader(b.dataset.t).name) + ' has your address. The money is held until the job is done.', { job: b.dataset.job }), 900);
    },
    closesheet: () => closeSheet(),
    voice: () => voice(top().el),
    urgent: () => openSheet('<h2>What\'s happened?</h2><p class="muted sm">We\'ll ask the nearest trades who are online right now. The first to accept comes straight out.</p><div class="tgrid" style="margin-top:16px">' +
      EMERG.map(([tr, ic, l]) => '<button data-act="urgentgo" data-trade="' + tr + '" data-title="' + esc(l) + '">' + I(ic, 26) + esc(l) + '</button>').join('') + '</div>'),
    urgentgo: (b) => { closeSheet(); push('urgent', { trade: b.dataset.trade, title: b.dataset.title }); },
    freetom: () => { const t = meTrader(); ONSITE.setFreeTomorrow(t.id, !t.freeTomorrow); if (!t.freeTomorrow) return; toast('Firms looking for help tomorrow will see you first.'); },
    invite: () => {
      const me = mode === 'trade' ? meTrader() : null;
      const text = me ? 'Alright mate, I\'m on ON SITE. It\'s free to join and there\'s no lead fees. Jobs come straight to your phone and you show on a live map for customers nearby. Founding places are going: onsitetrades.app/join/' + first(me.name).toLowerCase()
        : 'I found a good trade through ON SITE. It\'s free to post a job and every trade is checked: onsitetrades.app/invite/' + first(meCustomer().name).toLowerCase();
      openSheet('<h2>' + (me ? 'Invite a trade mate' : 'Invite a trade you trust') + '</h2><p class="muted sm">' + (me ? 'The more trades nearby, the more work comes through for everyone.' : 'Good trades you\'ve used before can join free and get your next job.') + '</p>' +
        '<div class="wa"><div class="wab">' + esc(text) + '<time>' + ONSITE.clock(Date.now()) + '</time></div></div>' +
        '<a class="btn hi block" style="margin-top:16px" href="' + share(text) + '" target="_blank" rel="noopener" data-act="invitesent">' + I('send', 18) + 'Share on WhatsApp</a>' +
        '<button class="btn dk block" style="margin-top:8px" data-act="copylink" data-v="' + esc(text.split(': ').pop()) + '">Copy link</button>');
    },
    invitesent: () => { if (mode === 'trade') ONSITE.invite(ME().traderId); setTimeout(closeSheet, 300); },
    copylink: (b) => { try { navigator.clipboard.writeText('https://' + b.dataset.v); } catch (e) {} closeSheet(); toast('Link copied.'); },
    sharejob: () => {},
    prepeat: (b) => { pf.repeat = b.dataset.v; postSync(top().el); },
    ctag: (b) => { b.classList.toggle('on'); },
    ratecust: (b) => { const tags = $$('.tagrow .chip.on', top().el).map((x) => x.dataset.v); ONSITE.rateCustomer(b.dataset.job, ui.rstars || 5, tags); confetti(); },
    crewbook: (b) => {
      const t = ONSITE.trader(b.dataset.t);
      openSheet('<div style="text-align:center">' + av(t.name, t.tone, 'lg').replace('class="av lg"', 'class="av lg" style="margin:4px auto 14px;--tone:' + t.tone + '"') + '<h2>Book ' + esc(first(t.name)) + ' for tomorrow?</h2><p class="muted" style="margin:6px 0 16px">' + ONSITE.money(t.dayRate) + ' a day, 8am start in ' + esc(meCustomer().area) + '. ' + esc(first(t.name)) + ' gets a booking request straight away.</p></div>' +
        '<div class="sgrid" style="margin-bottom:16px">' + ['1 day', '2 to 3 days', 'About a week', 'Two weeks or more'].map((d, i) => '<button class="chip ' + (i === 0 ? 'on' : '') + '" data-act="crewdur" data-v="' + d + '"' + (i === 0 ? '' : ' style="background:var(--panel)"') + '>' + d + '</button>').join('') + '</div>' +
        '<p class="muted xs" style="margin:-4px 0 14px">Paid through ON SITE when ' + esc(first(t.name)) + ' accepts, and held until the work is signed off.</p><button class="btn hi block" data-act="crewok" data-t="' + t.id + '">Send booking</button>');
      ui.crewDur = '1 day';
    },
    crewdur: (b) => { ui.crewDur = b.dataset.v; $$('[data-act=crewdur]', $bs).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.style.background = on ? '' : 'var(--panel)'; }); },
    crewok: (b) => {
      const t = ONSITE.trader(b.dataset.t); closeSheet();
      ONSITE.bookCrew(myPosterId(), t.id, { trade: t.trade, title: ONSITE.trade(t.trade).name + ', ' + (ui.crewDur || '1 day').toLowerCase() + ' from tomorrow', desc: 'Booked directly from your team.', budget: null, dayRate: t.dayRate, start: tomorrow8(), duration: ui.crewDur || '1 day', when: 'As soon as possible' });
      toast('Booking sent to ' + first(t.name) + '.');
    },
    accept: (b) => { ONSITE.acceptQuote(b.dataset.job, b.dataset.t, +b.dataset.i); confetti(); },
    send: () => sendMsg(top().el, top().params),
    call: (b) => toast('Calling ' + ONSITE.trader(b.dataset.t).name + '. Numbers stay private until you hire.'),
    cdone: (b) => ONSITE.setStatus(b.dataset.job, 'done'),
    rstar: (b) => { const n = +b.dataset.n; ui.rstars = n; $$('#rstars button', top().el).forEach((x, i) => x.classList.toggle('on', i < n)); $('#rsend', top().el).disabled = false; },
    review: (b) => { const txt = $('#rtext', top().el).value.trim() || 'Great job, would hire again.'; ONSITE.review(b.dataset.job, ui.rstars || 5, txt); confetti(); },
    apply: (b) => {
      const j = ONSITE.job(b.dataset.job), me = meTrader(), c = ONSITE.customer(j.customerId);
      const guess = (j.hourly && j.hourly.rate) || j.dayRate || ({ 'Under £250': 180, '£250 to £500': 380, '£500 to £1,000': 760, '£1,000 to £5,000': 1450, '£5,000 and over': 5600 })[j.budget] || 250;
      openSheet('<h2>Apply to ' + esc(first(c.name)) + (c.kind === 'Trade' ? '' : '\'s') + ' job</h2><p class="muted sm">' + esc(j.title) + '</p>' +
        '<label class="fld"><span>' + (j.hourly ? 'Your hourly rate (about ' + j.hourly.hours + ' hours)' : j.dayRate ? 'Your day rate' : 'Your price') + '</span><div class="money"><input id="aq" inputmode="numeric" value="' + guess + '"></div></label>' +
        '<label class="fld"><span>Message</span><textarea id="am">Hi ' + esc(first(c.name)) + ', I\'m ' + esc(first(me.name)) + ' from ' + esc(me.business) + '. ' + esc(me.accred ? me.accred + ', ' : '') + 'based in ' + esc(me.area) + ' and fully insured. I can come and take a look ' + (j.when === 'As soon as possible' ? 'today' : 'this week') + '.</textarea></label>' +
        '<div class="note">' + I('shield', 18) + '<span>Free to apply. ' + esc(first(c.name)) + ' sees your profile, reviews and checks.</span></div>' +
        '<button class="btn hi block" style="margin-top:18px" data-act="applyok" data-job="' + j.id + '">' + I('send', 18) + 'Send application</button>');
    },
    applyok: (b) => {
      const v = parseInt(($('#aq').value || '').replace(/[^0-9]/g, ''), 10) || 0, m = $('#am').value.trim();
      closeSheet(); ONSITE.apply(b.dataset.job, ME().traderId, m, v); confetti();
      setTimeout(() => toast('Application sent. We\'ll let you know when they reply.'), 700);
    },
    quote: (b) => {
      openSheet('<h2>Send a quote</h2><p class="muted sm">They can accept it with one tap.</p><label class="fld"><span>Amount</span><div class="money"><input id="qa" inputmode="numeric" placeholder="0"></div></label><label class="fld"><span>What\'s included</span><textarea id="qd" style="min-height:80px" placeholder="Labour, parts, certificate..."></textarea></label><button class="btn hi block" style="margin-top:18px" data-act="quoteok" data-job="' + b.dataset.job + '">Send quote</button>');
    },
    quoteok: (b) => {
      const v = parseInt(($('#qa').value || '').replace(/[^0-9]/g, ''), 10); if (!v) return;
      closeSheet(); ONSITE.message(b.dataset.job, ME().traderId, 't', $('#qd').value.trim() || 'Labour and materials.', { kind: 'quote', amount: v });
    },
    tstatus: (b) => {
      ONSITE.setStatus(b.dataset.job, b.dataset.s);
      if (b.dataset.s === 'done') { const j = ONSITE.job(b.dataset.job); confetti(); setTimeout(() => toast('Marked complete. ' + (j.pay ? ONSITE.money(j.pay.payout) + ' is paid to you when ' + first(ONSITE.customer(j.customerId).name) + ' signs it off.' : '')), 600); }
    },
    mode: (b) => setMode(b.dataset.mode),
    reset: () => { ONSITE.reset(); seenApps.clear(); seenJobs.clear(); markSeen(); S().notes.forEach((n) => toasted.add(n.id)); setMode(mode, true); toast('Demo restarted.'); },
    tswitch: (b) => { const el = top().el; pf.trade = b.dataset.id; $$('[data-act=ptrade]', el).forEach((x) => x.classList.toggle('on', x.dataset.id === pf.trade)); postSync(el); suggestTrade(el); toast('Switched to ' + aTrade(pf.trade).replace(/^an? /, '')); },
    ptrade: (b) => { pf.trade = b.dataset.id; { const ts = $('#tsearch', top().el), q = ts ? ts.value.trim() : '', tt = $('#ptitle', top().el); if (ts) ts.blur(); if (q.split(/\s+/).length > 1 && tt && !tt.value && !pf.title) { pf.title = q.charAt(0).toUpperCase() + q.slice(1); tt.value = pf.title; } } suggestTrade(top().el); if (pf.T) { pf.dayRate = pf.trade === 'labourer' ? 140 : 220; const pr = $('#prate', top().el); if (pr) pr.value = pf.dayRate; } postSync(top().el); setTimeout(() => { pf.step = 1; postSync(top().el); }, 260); },
    pwhen: (b) => { pf.when = b.dataset.v; postSync(top().el); },
    pbudget: (b) => { pf.budget = b.dataset.v; postSync(top().el); },
    pdur: (b) => { pf.duration = b.dataset.v; postSync(top().el); },
    pstart: (b) => { pf.startLabel = b.dataset.v; pf.startDays = +b.dataset.d; postSync(top().el); },
    ideas: () => {
      const ideas = (S().ideas || []).slice().sort((a, b) => b.votes - a.votes).slice(0, 5);
      openSheet('<h2>Help build ON SITE</h2><p class="muted sm">Tell us what would make the app better for you. The most wanted ideas get built first.</p>' +
        '<label class="fld"><textarea id="idea" style="min-height:90px" placeholder="I\'d love to be able to..."></textarea></label><button class="btn hi block" style="margin-top:12px" data-act="ideaok">Send suggestion</button>' +
        '<div class="h2">Most wanted</div><div class="list">' + ideas.map((i) => '<div class="item"><div class="grow"><div class="sm">' + esc(i.text) + '</div><div class="muted xs" style="margin-top:2px">' + esc(i.from) + '</div></div><button class="chip" data-act="vote" data-id="' + i.id + '" style="background:var(--panel)">' + I('plus', 14) + i.votes + '</button></div>').join('') + '</div>');
    },
    ideaok: () => { const v = $('#idea').value.trim(); if (!v) return; ONSITE.suggest(mode === 'customer' ? meCustomer().name : meTrader().name, v); closeSheet(); setTimeout(() => toast('Thanks. Every suggestion goes straight to the ON SITE team.'), 400); },
    vote: (b) => { const i = (S().ideas || []).find((x) => x.id === b.dataset.id); if (!i || b.dataset.done) return; i.votes++; b.dataset.done = 1; b.innerHTML = I('check', 14) + i.votes; b.classList.add('on'); ONSITE.save(); },
    pnext: () => { if (pf.step === 3) return postSubmit(top().el); pf.step++; postSync(top().el); },
    pback: () => { if (pf.step === 0) return pop(); pf.step--; postSync(top().el); },
  };

  root.addEventListener('click', (e) => {
    const note = e.target.closest('[data-note]');
    if (note) { const n = S().notes.find((x) => x.id === note.dataset.note); closeSheet(); if (n && n.link) go(n.link); return; }
    const tab = e.target.closest('[data-tab]');
    if (tab) { if (stack[0].name !== tab.dataset.tab || stack.length > 1) setRoot(tab.dataset.tab, {}, true); else { const sc = $('.scroll', top().el); sc && sc.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
    const g = e.target.closest('[data-go]');
    if (g && !e.target.closest('[data-act]')) {
      const d = g.dataset;
      if (d.go === 'chat') return push('chat', { jobId: d.job, traderId: d.t });
      if (d.go === 'tprofile') return push('tprofile', { id: d.id, job: d.job });
      return push(d.go, { id: d.id });
    }
    const a = e.target.closest('[data-act]');
    if (a && ACTS[a.dataset.act]) { e.preventDefault(); ACTS[a.dataset.act](a); }
  });

  /* ---------- mode switch ---------- */
  const sw = $('#modeSwitch');
  function paintSwitch() {
    if (!sw) return;
    const btns = $$('button', sw), on = btns.find((b) => b.dataset.mode === mode);
    btns.forEach((b) => b.classList.toggle('on', b === on));
    const i = $('i', sw); i.style.left = on.offsetLeft + 'px'; i.style.width = on.offsetWidth + 'px';
  }
  function setMode(m, force) {
    if (m === mode && !force) return;
    mode = m; store('os-mode', m); closeSheet();
    const sp = $('#splash'); sp.classList.remove('go'); sp.style.transition = 'none'; sp.getBoundingClientRect(); sp.style.transition = '';
    setTimeout(() => { setRoot(m === 'customer' ? 'home' : 'feed'); setTimeout(() => sp.classList.add('go'), 350); }, 60);
    paintSwitch();
  }
  if (sw) {
    sw.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
    document.fonts && document.fonts.ready.then(paintSwitch); setTimeout(paintSwitch, 300);
  }
  const rd = $('#resetDemo'); rd && rd.addEventListener('click', (e) => { e.preventDefault(); ACTS.reset(); });

  /* ---------- live updates ---------- */
  ONSITE.on(() => {
    stack.forEach((e, i) => { if (i === stack.length - 1 || e.def.refresh) refresh(e); });
    syncTabs();
    const fresh = S().notes.filter((n) => n.to === mode && !toasted.has(n.id) && n.at >= START - 1000);
    S().notes.forEach((n) => toasted.add(n.id));
    if (fresh.length) {
      const n = fresh[0], t = top();
      const viewing = t && n.link && ((t.name === 'chat' && t.params.jobId === n.link.job && n.link.chat) || ((t.name === 'cjob' || t.name === 'tjob') && t.params.id === n.link.job && !n.link.chat));
      if (!viewing) toast(n.text, n.link);
    }
  });

  setRoot(mode === 'customer' ? 'home' : 'feed');
  paintSwitch();
  try { if (SRC && !sessionStorage.getItem('os-src-' + SRC)) { ONSITE.trackLink(SRC, 'scans'); sessionStorage.setItem('os-src-' + SRC, '1'); } } catch (e) {}
  if (q.has('join')) setTimeout(() => push('join'), EMBED ? 800 : 1500);
})();
