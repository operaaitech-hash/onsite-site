/* ON SITE HQ console. Reads and writes the shared store (../shared/store.js), so a job posted
   in the app, an application or a hire shows up here as it happens. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const I = (n, s, c) => OS_ICON(n, s, c);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => ONSITE.get();

  const VIEWS = [
    { id: 'overview', label: 'Overview', icon: 'home', lede: 'The marketplace right now, across the launch area.' },
    { id: 'verification', label: 'Verification', icon: 'shield', lede: 'Every trade passes ID, insurance and accreditation checks before they appear on the map.' },
    { id: 'jobs', label: 'Jobs', icon: 'briefcase', lede: 'Every job posted, who applied, who was hired and what was said.' },
    { id: 'payments', label: 'Payments', icon: 'pound', lede: 'Every booking paid through the app, what is held until sign-off and the ON SITE fee on each one.' },
    { id: 'metrics', label: 'Metrics', icon: 'chart', lede: 'Marketplace health: how many requests get answered, booked and finished, and where bookings fall through.' },
    { id: 'trades', label: 'Trades', icon: 'hammer', lede: 'The verified trades on ON SITE and the ones waiting to join.' },
    { id: 'community', label: 'Community', icon: 'chat', lede: 'What trades post to each other, and the reviews customers leave.' },
    { id: 'reports', label: 'Reports', icon: 'flag', lede: 'Trust and safety reports from customers and trades.' },
    { id: 'areas', label: 'Areas', icon: 'map', lede: 'Where jobs are coming from and where more trades are needed.' },
    { id: 'grow', label: 'Grow', icon: 'send', lede: 'Filling the map with verified trades early, so every job gets answered from day one.' },
    { id: 'settings', label: 'Settings', icon: 'settings', lede: 'Fees, deposits, cancellations, and which trades and areas are open.' },
  ];
  const STATUS = {
    open: ['Open', 'hi'], hired: ['Hired', 'lt'], onway: ['On the way', 'lt'], started: ['In progress', 'lt'],
    done: ['Complete', 'off'], cancelled: ['Cancelled', 'off'], expired: ['Expired', 'off'],
  };
  const FEED_ICON = { post: 'briefcase', apply: 'send', hire: 'check', review: 'star', signup: 'user', verify: 'shield', online: 'locate', start: 'van', done: 'check', pay: 'pound', change: 'plus', refer: 'send', report: 'flag', cancel: 'close', community: 'chat' };

  let view = 'overview';
  let map = null, markerLayer = null;
  const seenFeed = new Set();
  const lastKpi = {};
  const jobFilter = { q: '', status: 'all', trade: 'all', area: 'all', kind: 'all' };
  const KINDS = ['Homeowner', 'Landlord', 'Letting agent', 'Property manager', 'Trade'];
  const tradeFilter = { q: '', trade: 'all', status: 'all' };
  let verifySel = null, verifyDoc = 0;
  let drawer = null; // { kind: 'job'|'trader', id, tab }

  /* ---------- shared bits ---------- */
  const av = (t, cls) => `<div class="av ${cls || ''}" style="background:${t.tone || '#2B2E33'}">${esc(ONSITE.initials(t.name))}</div>`;
  const state = (k) => { const s = STATUS[k] || [k, 'off']; return `<span class="state ${s[1]}">${s[0]}</span>`; };
  const traderState = (t) => t.status === 'pending' ? '<span class="state lt">Waiting verification</span>'
    : t.status === 'rejected' ? '<span class="state bad">Rejected</span>'
    : t.online ? '<span class="state hi">Online</span>' : '<span class="state off">Offline</span>';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const AGE = { Today: 0, Yesterday: 1 };
  const byOldest = (a, b) => (AGE[b.since] || 0) - (AGE[a.since] || 0);
  function joined(t) {
    const m = String(t.since).match(/^([A-Za-z]+) (\d{4})$/);
    if (m) return m[1].slice(0, 3) + ' ' + m[2];
    if (t.since in AGE) { const d = new Date(Date.now() - AGE[t.since] * 864e5); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
    let h = 7; for (const c of t.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const k = 2 + h % (t.jobsDone > 80 ? 7 : 16); // busy trades joined early (Mar to Sep 2025), the rest by Jun 2026
    return MONTHS[k % 12] + ' ' + (2025 + Math.floor(k / 12));
  }
  const tickTag = (t) => t.tick ? `<span class="tick ${t.tick === 'qualified' ? 'q' : 'x'}">${I('check', 13)}${t.tick === 'qualified' ? 'Qualified' : 'Experience'}</span>` : '';
  const gbp = (n) => { n = Math.round((n || 0) * 100) / 100; return '£' + n.toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  const shortDate = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  /* money on a booking: total is what the customer was charged, fee is ON SITE revenue, payout goes to the trade */
  const payTotal = (p) => p.total != null ? p.total : p.amount;
  const refundedOf = (p) => p.state === 'refunded' ? (p.refundAmount != null ? p.refundAmount : payTotal(p)) : p.partial ? (p.refundAmount || 0) : 0;
  const netPaid = (p) => Math.max(0, payTotal(p) - refundedOf(p));
  const feeOf = (p) => p.state === 'refunded' ? 0 : (p.fee || 0);
  const feeRateOf = (p) => p.amount ? Math.round(p.fee / p.amount * 1000) / 10 : 0;
  // the trade on a booking, even after a trade cancellation cleared hiredId
  const payTrader = (j) => j.hiredId ? ONSITE.trader(j.hiredId) : ((a) => a && ONSITE.trader(a.traderId))(j.applications.find((a) => a.status === 'withdrawn'));
  const pctTxt = (a, b) => b ? Math.round(a / b * 100) + '%' : 'n/a';
  const lowerAgo = (t) => ONSITE.ago(t).replace(/^(Just now|Yesterday)$/, (m) => m.toLowerCase());
  function payStats() {
    const pays = S().jobs.filter((j) => j.pay);
    const sum = (a, f) => a.reduce((x, j) => x + (f(j.pay) || 0), 0);
    const live = pays.filter((j) => j.pay.state !== 'refunded'), held = pays.filter((j) => j.pay.state === 'held');
    const out = pays.filter((j) => j.pay.state === 'released' || j.pay.state === 'paid'), refunds = pays.filter((j) => j.pay.state === 'refunded' || j.pay.partial);
    const kept = sum(pays, (p) => p.state === 'refunded' ? p.kept : 0);
    return { pays, live, held, out, refunds, kept, gross: sum(pays, netPaid), fees: sum(pays, feeOf), heldAmt: sum(held, (p) => payTotal(p) - (p.depositReleased ? p.deposit || 0 : 0)), outAmt: sum(out, (p) => p.payout) + kept, refundAmt: sum(refunds, refundedOf) };
  }
  function kpiHTML(list, prefix) {
    return list.map(([id, l, v, d]) => {
      const k = prefix + id, flash = lastKpi[k] !== undefined && lastKpi[k] !== v; lastKpi[k] = v;
      return `<div class="kpi"><div class="l">${l}</div><div class="v num ${flash ? 'flash' : ''}">${v}</div><div class="d">${d}</div></div>`;
    }).join('');
  }
  const ratingTxt = (t) => t.reviews ? `${t.rating.toFixed(1)} <span class="muted">(${t.reviews})</span>` : '<span class="muted">New</span>';
  function toast(msg) {
    const el = $('#toast'); el.innerHTML = I('check', 18) + esc(msg); el.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3200);
  }
  const median = (a) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

  /* ---------- metrics ---------- */
  function metrics() {
    const s = S(), w = s.weeks, wk = w[w.length - 1], prev = w[w.length - 2];
    const liveJobs = s.jobs.filter((j) => j.postedAt > s.seededAt).length;
    let liveApps = 0; s.jobs.forEach((j) => j.applications.forEach((a) => { if (a.at > s.seededAt) liveApps++; }));
    let liveHires = 0; Object.values(s.threads).forEach((m) => m.forEach((x) => { if (x.from === 'sys' && x.at > s.seededAt && /^You hired/.test(x.text)) liveHires++; }));
    const posted = wk.posted + liveJobs, apps = wk.apps + liveApps, hires = wk.hires + liveHires;
    const firsts = s.jobs.filter((j) => j.applications.length).map((j) => (Math.min(...j.applications.map((a) => a.at)) - j.postedAt) / ONSITE.MIN).filter((m) => m > 0 && m < 600);
    const verified = s.traders.filter((t) => t.status === 'verified');
    const pending = s.traders.filter((t) => t.status === 'pending');
    return {
      posted, apps, hires, prev, wk,
      hireRate: Math.round(hires / posted * 100), prevRate: Math.round(prev.hires / prev.posted * 100),
      firstApp: Math.round(median(firsts)),
      online: verified.filter((t) => t.online).length, verified: verified.length, pending,
      openJobs: s.jobs.filter((j) => j.status === 'open'),
      openReports: s.reports.filter((r) => r.status === 'open'),
    };
  }
  const pct = (a, b) => { const p = Math.round((a - b) / b * 100); return p >= 0 ? `<span class="up">+${p}%</span> on last week` : `${p}% on last week`; };

  /* ---------- nav and shell ---------- */
  function renderNav() {
    const m = metrics();
    const counts = { verification: [m.pending.length, m.pending.length > 0], jobs: [m.openJobs.length, false], payments: [payStats().held.length, false], reports: [m.openReports.length, m.openReports.length > 0] };
    $('#nav').innerHTML = VIEWS.map((v) => {
      const c = counts[v.id];
      return `<a href="#${v.id}" class="${v.id === view ? 'on' : ''}">${I(v.icon, 18)}<span class="lb">${v.label}</span>${c ? `<span class="count ${c[1] ? 'hot' : ''}">${c[0]}</span>` : ''}</a>`;
    }).join('');
  }
  function renderMeta() {
    const d = new Date();
    $('#meta').innerHTML = `<b>${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</b><br>Live, updated ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  }

  /* ---------- overview ---------- */
  function overviewHTML() {
    return `
      <div class="kpis" id="kpis"></div>
      <div class="ov">
        <div>
          <div class="mapwrap"><div id="map"></div><div class="map-head" id="maphead"></div>
            <div class="map-key"><span><i class="mk-t"></i>Trades online</span><span><i class="mk-j"></i>Open jobs</span></div></div>
          <div class="chart-card">
            <div class="sec-head"><div><h2 class="h2">Last 12 weeks</h2><div class="sub">Jobs posted, applications sent and trades hired each week</div></div>
              <button class="linkbtn" id="tbltoggle">View as table</button></div>
            <div class="legend" style="margin-bottom:10px"><span><i style="background:#FFDE00"></i>Jobs posted</span><span><i style="background:#C9C5BB"></i>Applications</span><span><i class="dash"></i>Hires</span></div>
            <div class="chart-root" id="chart"></div>
          </div>
        </div>
        <div class="stack">
          <div><div class="sec-head"><h2 class="h2">Needs you</h2></div><div class="attn" id="attn"></div></div>
          <div><div class="sec-head"><h2 class="h2">Money</h2><a class="linkbtn" href="#payments">Payments</a></div><div class="pair money" id="money"></div></div>
          <div><div class="sec-head"><h2 class="h2">Who's posting</h2><span class="sub">Share of jobs</span></div><div class="kinds" id="kinds"></div></div>
          <div><div class="sec-head"><h2 class="h2">Live activity</h2><span class="sub" id="feedcount"></span></div><ul class="feed" id="feed"></ul></div>
        </div>
      </div>
`;
  }
  function renderKpis() {
    const m = metrics();
    const k = [
      ['posted', 'Jobs posted this week', m.posted, pct(m.posted, m.prev.posted)],
      ['apps', 'Applications', m.apps, pct(m.apps, m.prev.apps)],
      ['rate', 'Hire rate', m.hireRate + '%', `${m.prevRate}% last week`],
      ['first', 'First application', m.firstApp + ' min', 'Median wait after posting'],
      ['online', 'Trades online', m.online, `of ${m.verified} verified`],
      ['pending', 'Waiting verification', m.pending.length, m.pending.length ? 'Oldest joined ' + m.pending.slice().sort(byOldest)[0].since.toLowerCase() : 'Queue clear'],
    ];
    $('#kpis').innerHTML = kpiHTML(k, '');
  }
  function renderMoney() {
    const p = payStats();
    $('#money').innerHTML = `<div><div class="l">Paid through ON SITE</div><div class="v num">${gbp(p.gross)}</div><div class="sub">${p.live.length} bookings, ${gbp(p.heldAmt)} held</div></div>
      <div><div class="l">ON SITE fees</div><div class="v num">${gbp(p.fees)}</div><div class="sub">${Math.round(ONSITE.FEE_RATE * 100)}% placeholder rate</div></div>`;
  }
  function renderAttn() {
    const m = metrics();
    const quiet = m.openJobs.filter((j) => !j.applications.length);
    $('#attn').innerHTML = `
      <a href="#verification"><span class="n num">${m.pending.length}</span><span class="t">${m.pending.length === 1 ? 'trade' : 'trades'} waiting for verification</span>${I('next', 16)}</a>
      <a href="#reports"><span class="n num">${m.openReports.length}</span><span class="t">open ${m.openReports.length === 1 ? 'report' : 'reports'} to review</span>${I('next', 16)}</a>
      <a href="#jobs" data-quiet="1"><span class="n num">${quiet.length}</span><span class="t">open ${quiet.length === 1 ? 'job' : 'jobs'} with no applications yet</span>${I('next', 16)}</a>`;
    const q = $('#attn [data-quiet]'); if (q) q.onclick = () => { jobFilter.status = 'open'; jobFilter.q = ''; };
  }
  function renderFeed() {
    const s = S(), first = !seenFeed.size;
    const rows = s.activity.slice(0, 16);
    $('#feed').innerHTML = rows.map((a) => {
      const fresh = !first && !seenFeed.has(a.id); seenFeed.add(a.id);
      return `<li class="${fresh ? 'enter' : ''}">${I(FEED_ICON[a.type] || 'sparkle', 16)}<span>${esc(a.text)}</span><time>${ONSITE.ago(a.at)}</time></li>`;
    }).join('');
    const today = s.activity.filter((a) => Date.now() - a.at < ONSITE.DAY).length;
    $('#feedcount').textContent = today + ' events today';
  }
  function initMap() {
    if (typeof L === 'undefined') { $('#map').innerHTML = '<div class="empty">Map could not load.</div>'; return; }
    map = L.map('map', { zoomControl: false, attributionControl: true, scrollWheelZoom: false, zoomSnap: 0.25 }).setView(ONSITE.CENTRE, 12);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18, className: 'tiles-base', attribution: 'Esri, HERE, Garmin, &copy; OpenStreetMap contributors' }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18, className: 'tiles-ref' }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    const pts = S().traders.filter((t) => t.status === 'verified').map((t) => t.pos);
    map.fitBounds(pts, { padding: [16, 16], maxZoom: 13 });
    map.on('click', () => map.scrollWheelZoom.enable());
    renderMarkers();
  }
  function renderMarkers() {
    if (!map) return;
    const s = S(); markerLayer.clearLayers();
    s.traders.filter((t) => t.status === 'verified' && t.online).forEach((t) => {
      L.marker(t.pos, { icon: L.divIcon({ className: '', html: '<i class="mk-t"></i>', iconSize: [12, 12], iconAnchor: [6, 6] }), keyboard: false })
        .bindTooltip(`${esc(t.name)}<span>${esc(ONSITE.trade(t.trade).name)}, ${esc(t.area)}</span>`, { className: 'tt', direction: 'top', offset: [0, -6] })
        .on('click', () => openDrawer('trader', t.id)).addTo(markerLayer);
    });
    s.jobs.filter((j) => j.status === 'open').forEach((j) => {
      const fresh = Date.now() - j.postedAt < 90000;
      L.marker(j.pos, { icon: L.divIcon({ className: '', html: `<i class="mk-j ${fresh ? 'new' : ''}"></i>`, iconSize: [12, 12], iconAnchor: [6, 6] }), zIndexOffset: 500, keyboard: false })
        .bindTooltip(`${esc(j.title)}<span>${esc(ONSITE.trade(j.trade).name)}, ${esc(j.area)}, ${j.applications.length} applied</span>`, { className: 'tt', direction: 'top', offset: [0, -6] })
        .on('click', () => openDrawer('job', j.id)).addTo(markerLayer);
    });
    const m = metrics();
    $('#maphead').innerHTML = `<b class="num">${m.online}</b> trades online <span class="muted">and</span> <b class="num">${m.openJobs.length}</b> open jobs`;
  }

  /* ---------- 12-week chart ---------- */
  let showTable = false;
  function chartData() {
    const s = S(), m = metrics();
    return s.weeks.map((w, i) => i === s.weeks.length - 1 ? Object.assign({}, w, { posted: m.posted, apps: m.apps, hires: m.hires }) : w);
  }
  function renderChart() {
    const root = $('#chart'); if (!root) return;
    const data = chartData();
    const SER = [['posted', 'Jobs posted', '#FFDE00'], ['apps', 'Applications', '#C9C5BB'], ['hires', 'Hires', '#8E8A80']];
    if (showTable) {
      root.innerHTML = `<div class="tablewrap"><table style="min-width:420px"><thead><tr><th>Week of</th>${SER.map((x) => `<th class="r">${x[1]}</th>`).join('')}</tr></thead><tbody>${data.map((d) => `<tr style="cursor:default"><td>${d.label}</td><td class="r num">${d.posted}</td><td class="r num">${d.apps}</td><td class="r num">${d.hires}</td></tr>`).join('')}</tbody></table></div>`;
      return;
    }
    const W = Math.max(320, root.clientWidth), H = 260, pl = 40, pr = 118, pt = 12, pb = 28;
    const max = Math.max(...data.map((d) => d.apps));
    const step = max > 400 ? 200 : max > 200 ? 100 : 50, top = Math.ceil(max / step) * step;
    const x = (i) => pl + i * (W - pl - pr) / (data.length - 1), y = (v) => pt + (H - pt - pb) * (1 - v / top);
    let g = '';
    for (let v = 0; v <= top; v += step) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(242,239,232,${v ? .06 : .14})"/><text x="${pl - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    data.forEach((d, i) => { if ((data.length - 1 - i) % (W < 640 ? 4 : 2) === 0) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${i === data.length - 1 ? 'This week' : d.label}</text>`; });
    const last = data[data.length - 1];
    // direct labels, nudged apart so they never collide
    const lab = SER.map(([k, n]) => ({ k, n, y: y(last[k]) + 4 })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < 15) lab[i].y = lab[i - 1].y + 15;
    const lines = SER.map(([k, n, c]) => {
      const d = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
      return `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" class="ln ${k === 'hires' ? 'dash' : ''}"/>` +
        `<circle cx="${x(data.length - 1)}" cy="${y(last[k])}" r="4" fill="${c}" stroke="var(--ink)" stroke-width="2"/>`;
    }).join('');
    const labels = lab.map((l) => `<text class="dl" x="${W - pr + 12}" y="${l.y}">${l.n} <tspan fill="var(--text)" font-weight="500">${last[l.k]}</tspan></text>`).join('');
    root.innerHTML = `<svg class="chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly jobs posted, applications and hires over the last 12 weeks">${g}${lines}${labels}
      <line id="xh" x1="0" x2="0" y1="${pt}" y2="${H - pb}" stroke="rgba(242,239,232,.25)" stroke-dasharray="3 3" opacity="0"/>
      <g id="xdots"></g><rect id="hit" x="${pl}" y="0" width="${W - pl - pr}" height="${H - pb}" fill="transparent"/></svg><div class="tip" id="tip"></div>`;
    const hit = $('#hit', root), tip = $('#tip', root), xh = $('#xh', root), dots = $('#xdots', root);
    const move = (e) => {
      const r = root.getBoundingClientRect(), px = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      const i = Math.max(0, Math.min(data.length - 1, Math.round((px - pl) / ((W - pl - pr) / (data.length - 1)))));
      const d = data[i];
      xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('opacity', 1);
      dots.innerHTML = SER.map(([k, , c]) => `<circle cx="${x(i)}" cy="${y(d[k])}" r="4" fill="${c}" stroke="var(--ink)" stroke-width="2"/>`).join('');
      tip.innerHTML = `<b>${i === data.length - 1 ? 'This week' : 'Week of ' + d.label}</b>` + SER.map(([k, n, c]) => `<div><i style="background:${c}"></i>${n}<span>${d[k]}</span></div>`).join('');
      tip.style.opacity = 1;
      const tx = x(i) + 14 + 170 > W ? x(i) - 184 : x(i) + 14;
      tip.style.left = tx + 'px'; tip.style.top = '8px';
    };
    const leave = () => { tip.style.opacity = 0; xh.setAttribute('opacity', 0); dots.innerHTML = ''; };
    if (renderChart.drawn) $$('.ln.dash', root).forEach((p) => { p.style.strokeDasharray = '5 4'; });
    hit.addEventListener('mousemove', move); hit.addEventListener('touchmove', move, { passive: true }); hit.addEventListener('mouseleave', leave);
    // draw-in on first paint
    if (!renderChart.drawn) {
      renderChart.drawn = true;
      $$('.ln', root).forEach((p, i) => { const L0 = p.getTotalLength(); p.style.strokeDasharray = L0; p.style.strokeDashoffset = L0; p.getBoundingClientRect(); p.style.transition = `stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1) ${i * 0.12}s`; p.style.strokeDashoffset = 0; if (p.classList.contains('dash')) setTimeout(() => { p.style.transition = ''; p.style.strokeDasharray = '5 4'; }, 1700); });
    }
  }
  function renderKinds() {
    const s = S(), n = s.jobs.length;
    const rows = KINDS.map((k) => ({ k, c: s.jobs.filter((j) => ONSITE.customer(j.customerId).kind === k).length })).filter((r) => r.c).sort((a, b) => b.c - a.c);
    const max = Math.max(...rows.map((r) => r.c));
    $('#kinds').innerHTML = rows.map((r) => `<a href="#jobs" data-kind="${r.k}"><span class="kl">${r.k === 'Trade' ? 'Trades hiring trades' : r.k + 's'}</span><span class="kb"><i style="width:${(r.c / max * 100).toFixed(1)}%"></i></span><span class="kv num">${Math.round(r.c / n * 100)}%</span></a>`).join('');
    $$('#kinds [data-kind]').forEach((a) => a.onclick = () => { Object.assign(jobFilter, { q: '', status: 'all', trade: 'all', area: 'all', kind: a.dataset.kind }); });
  }
  function updateOverview() { renderKpis(); renderAttn(); renderMoney();renderKinds(); renderFeed(); renderMarkers(); renderChart(); }

  /* ---------- jobs ---------- */
  function jobsHTML() {
    const s = S();
    const trades = [...new Set(s.jobs.map((j) => j.trade))].map(ONSITE.trade).sort((a, b) => a.name.localeCompare(b.name));
    const areas = [...new Set(s.jobs.map((j) => j.area))].sort();
    const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
    return `<div class="toolbar">
        <label class="search">${I('search', 16)}<input class="field" id="jq" placeholder="Search jobs, customers or references" value="${esc(jobFilter.q)}"></label>
        <select class="field" id="js">${[['all', 'All statuses'], ['open', 'Open'], ['hired', 'Hired'], ['onway', 'On the way'], ['started', 'In progress'], ['done', 'Complete'], ['cancelled', 'Cancelled'], ['expired', 'Expired']].map(([v, l]) => opt(v, l, jobFilter.status)).join('')}</select>
        <select class="field" id="jt">${opt('all', 'All trades', jobFilter.trade)}${trades.map((t) => opt(t.id, t.name, jobFilter.trade)).join('')}</select>
        <select class="field" id="ja">${opt('all', 'All areas', jobFilter.area)}${areas.map((a) => opt(a, a, jobFilter.area)).join('')}</select>
        <select class="field" id="jk">${opt('all', 'Posted by anyone', jobFilter.kind)}${KINDS.map((k) => opt(k, k === 'Trade' ? 'Trades hiring trades' : k + 's', jobFilter.kind)).join('')}</select>
        <span class="count" id="jcount"></span></div>
      <div class="tablewrap"><table><thead><tr><th>Job</th><th>Trade</th><th>Area</th><th>Posted</th><th>Price</th><th class="r">Applied</th><th>Status</th><th>Hired</th></tr></thead><tbody id="jbody"></tbody></table></div>`;
  }
  const seenJobs = new Set();
  function renderJobRows() {
    const s = S(), f = jobFilter, q = f.q.trim().toLowerCase();
    const rows = s.jobs.filter((j) => (f.status === 'all' || j.status === f.status) && (f.trade === 'all' || j.trade === f.trade) && (f.area === 'all' || j.area === f.area) && (f.kind === 'all' || ONSITE.customer(j.customerId).kind === f.kind) &&
      (!q || [j.title, j.ref, j.area, j.postcode, ONSITE.customer(j.customerId).name, ONSITE.trade(j.trade).name].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => b.postedAt - a.postedAt);
    const first = !seenJobs.size;
    $('#jbody').innerHTML = rows.length ? rows.map((j) => {
      const c = ONSITE.customer(j.customerId), h = j.hiredId && ONSITE.trader(j.hiredId), fresh = !first && !seenJobs.has(j.id); seenJobs.add(j.id);
      return `<tr data-job="${j.id}" class="${fresh ? 'fresh' : ''}"><td><div class="t1">${esc(j.title)}</div><div class="t2">${j.ref}, ${esc(c.name)}${c.kind === 'Trade' ? ' <span class="kindtag">Trade</span>' : ''}</div></td>
        <td>${esc(ONSITE.trade(j.trade).name)}</td><td>${esc(j.area)}<div class="t2">${esc(j.postcode)}</div></td><td class="num">${ONSITE.ago(j.postedAt)}</td>
        <td>${esc(ONSITE.priceLabel(j))}${j.duration ? `<div class="t2">${esc(j.duration)}</div>` : ''}</td><td class="r num">${j.applications.length}</td><td>${state(j.status)}</td>
        <td>${h ? `${esc(h.name)}<div class="t2 num">${ONSITE.money(j.agreed)}</div>` : '<span class="muted">Not yet</span>'}</td></tr>`;
    }).join('') : `<tr><td colspan="8" class="empty">No jobs match those filters.</td></tr>`;
    s.jobs.forEach((j) => seenJobs.add(j.id));
    $('#jcount').textContent = rows.length + (rows.length === 1 ? ' job' : ' jobs');
    $$('#jbody tr[data-job]').forEach((tr) => tr.onclick = () => openDrawer('job', tr.dataset.job));
  }
  function bindJobs() {
    $('#jq').oninput = (e) => { jobFilter.q = e.target.value; renderJobRows(); };
    $('#js').onchange = (e) => { jobFilter.status = e.target.value; renderJobRows(); };
    $('#jt').onchange = (e) => { jobFilter.trade = e.target.value; renderJobRows(); };
    $('#ja').onchange = (e) => { jobFilter.area = e.target.value; renderJobRows(); };
    $('#jk').onchange = (e) => { jobFilter.kind = e.target.value; renderJobRows(); };
    renderJobRows();
  }

  /* ---------- payments ---------- */
  const PAY_STATE = { held: ['Held', 'hi'], released: ['Released', 'lt'], paid: ['Paid out', 'ok'], refunded: ['Refunded', 'off'], partial: ['Part refund', 'lt'], cancelled: ['Cancelled', 'off'] };
  const payKey = (j) => j.pay.partial && j.pay.state !== 'refunded' ? 'partial' : j.pay.state === 'refunded' && j.cancel ? 'cancelled' : j.pay.state;
  const payState = (j) => { const s = PAY_STATE[payKey(j)] || [j.pay.state, 'off']; return `<span class="state ${s[1]}">${s[0]}</span>`; };
  const payFilter = { q: '', state: 'all' };
  const payerTxt = () => ({ trade: 'paid by the trade', customer: 'paid by the customer', split: 'split 50:50' })[ONSITE.settings().feePayer] || '';
  function paymentsHTML() {
    const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
    return `<div class="kpis k5" id="paykpis"></div>
      <p class="note paynote">Fee rate ${+(ONSITE.FEE_RATE * 100).toFixed(1)}% is a placeholder until the founders agree pricing. Customer money held for trades is not ON SITE revenue; only the fee is.</p>
      <div class="toolbar">
        <label class="search">${I('search', 16)}<input class="field" id="pq" placeholder="Search references, jobs, customers or trades" value="${esc(payFilter.q)}"></label>
        <select class="field" id="ps">${[['all', 'All payments'], ['held', 'Held'], ['released', 'Released'], ['paid', 'Paid out'], ['partial', 'Part refund'], ['refunded', 'Refunded'], ['cancelled', 'Cancelled']].map(([v, l]) => opt(v, l, payFilter.state)).join('')}</select>
        <span class="count" id="pcount"></span></div>
      <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Job</th><th>Customer</th><th>Trade</th><th class="r">Customer paid</th><th class="r">Fee</th><th class="r">Trade payout</th><th class="gap-l">State</th><th>Date</th></tr></thead><tbody id="pbody"></tbody></table></div>
      <div class="sec-head" style="margin-top:44px"><div><h2 class="h2">Audit log</h2><div class="sub">Refunds, disputes, settings and moderation decisions made at HQ, newest first</div></div><span class="sub" id="auditcount"></span></div>
      <div id="audit"></div>`;
  }
  function renderPayKpis() {
    const p = payStats();
    $('#paykpis').innerHTML = kpiHTML([
      ['gross', 'Work paid through ON SITE', gbp(p.gross), `${p.live.length} ${p.live.length === 1 ? 'booking' : 'bookings'}, net of refunds`],
      ['fees', 'ON SITE fees', gbp(p.fees), `${+(ONSITE.FEE_RATE * 100).toFixed(1)}% now, ${payerTxt()}`],
      ['held', 'Held now', gbp(p.heldAmt), p.held.length ? `${p.held.length} waiting for sign-off` : 'Nothing held'],
      ['out', 'Paid out to trades', gbp(p.outAmt), `${p.out.length} released or paid${p.kept ? ', ' + gbp(p.kept) + ' late-cancel' : ''}`],
      ['refunds', 'Refunds', p.refunds.length, p.refunds.length ? gbp(p.refundAmt) + ' returned' : 'None so far'],
    ], 'p-');
  }
  function renderPayRows() {
    const f = payFilter, q = f.q.trim().toLowerCase();
    const rows = payStats().pays.filter((j) => { const h = payTrader(j); return (f.state === 'all' || payKey(j) === f.state) &&
      (!q || [j.ref, j.title, ONSITE.customer(j.customerId).name, h ? h.name : '', h ? h.business : ''].join(' ').toLowerCase().includes(q)); })
      .sort((a, b) => b.pay.heldAt - a.pay.heldAt);
    $('#pbody').innerHTML = rows.length ? rows.map((j) => {
      const c = ONSITE.customer(j.customerId), h = payTrader(j), p = j.pay, ex = (j.extras || []).reduce((a, x) => a + x.amount, 0), back = refundedOf(p);
      const notes = [ONSITE.trade(j.trade).name, ex ? gbp(ex) + ' extra work' : '', p.deposit ? gbp(p.deposit) + ' deposit' : '', j.cancel ? 'cancelled by ' + (j.cancel.by === 'customer' ? 'customer' : 'trade') + (j.cancel.late ? ', late' : '') : ''].filter(Boolean).join(', ');
      const struck = p.state === 'refunded' && !p.kept;
      return `<tr data-pay="${j.id}" class="${struck ? 'refunded' : ''}"><td class="num muted nowrap">${j.ref}</td><td><div class="t1">${esc(j.title)}</div><div class="t2">${esc(notes)}</div></td>
        <td>${esc(c.name)}<div class="t2">${esc(c.kind)}</div></td><td>${h ? `${esc(h.name)}<div class="t2">${esc(h.business)}</div>` : '<span class="muted">Not set</span>'}</td>
        <td class="r num">${gbp(payTotal(p))}${back && !struck ? `<div class="t2">${gbp(back)} back</div>` : ''}</td><td class="r num">${p.state === 'refunded' && p.kept ? '<span class="muted">£0</span>' : gbp(p.fee)}</td>
        <td class="r num">${p.state === 'refunded' && p.kept ? `${gbp(p.kept)}<div class="t2">kept</div>` : gbp(p.payout)}</td><td class="gap-l">${payState(j)}</td><td class="num nowrap">${shortDate(p.heldAt)}<div class="t2">${lastPayStep(j)}</div></td></tr>`;
    }).join('') : `<tr><td colspan="9" class="empty">No payments match those filters.</td></tr>`;
    $('#pcount').textContent = rows.length + (rows.length === 1 ? ' payment' : ' payments');
    $$('#pbody tr[data-pay]').forEach((tr) => tr.onclick = () => openDrawer('pay', tr.dataset.pay));
  }
  function lastPayStep(j) {
    const p = j.pay, k = payKey(j);
    const [l, at] = k === 'cancelled' ? ['Cancelled', j.cancel.at] : k === 'refunded' ? ['Refunded', p.refundedAt] : k === 'partial' ? ['Part refund', p.releasedAt] : k === 'paid' ? ['Paid out', p.paidAt || p.releasedAt] : k === 'released' ? ['Released', p.releasedAt] : ['Paid', p.heldAt];
    return l + ' ' + lowerAgo(at);
  }
  function renderAudit() {
    const a = S().audit || [];
    $('#auditcount').textContent = a.length + (a.length === 1 ? ' entry' : ' entries');
    $('#audit').innerHTML = a.length ? `<div class="tablewrap"><table style="min-width:640px"><thead><tr><th>Who</th><th>Action</th><th>About</th><th>When</th></tr></thead><tbody>
      ${a.map((x) => `<tr style="cursor:default"><td><div class="who-cell">${av({ name: x.who })}<span>${esc(x.who)}</span></div></td><td>${esc(x.action)}</td><td class="muted">${esc(x.about)}</td><td class="num muted">${ONSITE.ago(x.at)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty" style="text-align:left;padding:18px 0;border-top:1px solid var(--line)">Nothing logged yet.</div>';
  }
  function renderPayments() { renderPayKpis(); renderPayRows(); renderAudit(); }
  function bindPayments() {
    $('#pq').oninput = (e) => { payFilter.q = e.target.value; renderPayRows(); };
    $('#ps').onchange = (e) => { payFilter.state = e.target.value; renderPayRows(); };
    renderPayments();
  }
  function payTimeline(j) {
    const p = j.pay, c = ONSITE.customer(j.customerId), h = payTrader(j), who = h ? h.name : 'the trade', total = payTotal(p), back = refundedOf(p);
    const done = [p.deposit
      ? ['Deposit paid and held', p.heldAt, `${c.name} paid a ${gbp(p.deposit)} deposit with ${p.method}. The balance of ${gbp(total - p.deposit)} is due when the work is signed off.`, 'check']
      : ['Paid and held', p.heldAt, `${c.name} paid ${gbp(total)} with ${p.method}. Held by ON SITE until the work is signed off.`, 'check']];
    (j.extras || []).forEach((x) => done.push(['Extra work approved', x.at, `${gbp(x.amount)} added: ${x.text}`, 'plus']));
    if (p.deposit && p.depositReleased) done.push(['Deposit released', j.startedAt || p.heldAt, `${gbp(p.deposit)} released to ${who} when work started.`, 'check']);
    if (j.cancel) done.push(['Cancelled', j.cancel.at, `${j.cancel.by === 'customer' ? c.name : who} cancelled${j.cancel.late ? ' late, inside the free cancellation window' : ''}.${j.cancel.reason ? ' Reason: ' + j.cancel.reason : ''}`, 'close']);
    if (p.partial) done.push(['Part refund', p.releasedAt, `${gbp(back)} returned to ${c.name}. ${gbp(p.payout)} on its way to ${who}.`, 'refresh']);
    else if (p.releasedAt) done.push(['Released', p.releasedAt, `Signed off. ${gbp(p.payout)} on its way to ${who}, ${gbp(p.fee)} ON SITE fee.`, 'check']);
    if (p.state === 'paid') done.push(['Paid out', p.paidAt || p.releasedAt, `${gbp(p.payout)} paid into ${h ? h.business : 'the trade'}'s bank account.`, 'check']);
    if (p.state === 'refunded') done.push(['Refunded', p.refundedAt, `${gbp(back)} returned to ${c.name}.${p.kept ? ` ${who} keeps ${gbp(p.kept)} for the late cancellation.` : ` ${who} is not paid for this booking and no fee is taken.`}`, 'refresh']);
    done.sort((a, b) => a[1] - b[1]);
    const pend = [];
    if (p.state === 'held') pend.push(['Released', 'Waiting for the customer to sign the work off']);
    if (p.state === 'held' || p.state === 'released') pend.push(['Paid out', p.state === 'released' ? 'Payout on its way to ' + who : 'After sign-off']);
    return `<div class="tl">${done.map(([t, at, d, ic]) => `<div class="${ic === 'refresh' || ic === 'close' ? 'rf' : ''}">${I(ic, 16)}<div><div>${t}</div><div class="sub">${esc(d)}</div></div><time>${ONSITE.dayLabel(at)}, ${ONSITE.clock(at)}</time></div>`).join('')}
      ${pend.map(([t, d]) => `<div class="pend">${I('clock', 16)}<div><div>${t}</div><div class="sub">${esc(d)}</div></div><time></time></div>`).join('')}</div>`;
  }

  /* ---------- trades ---------- */
  function tradesHTML() {
    const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
    return `<div class="toolbar">
        <label class="search">${I('search', 16)}<input class="field" id="tq" placeholder="Search names, businesses or areas" value="${esc(tradeFilter.q)}"></label>
        <select class="field" id="tt">${opt('all', 'All trades', tradeFilter.trade)}${ONSITE.TRADES.map((t) => opt(t.id, t.name, tradeFilter.trade)).join('')}</select>
        <select class="field" id="ts">${[['all', 'Everyone'], ['online', 'Online'], ['offline', 'Offline'], ['pending', 'Waiting verification']].map(([v, l]) => opt(v, l, tradeFilter.status)).join('')}</select>
        <span class="count" id="tcount"></span></div>
      <div class="tablewrap"><table><thead><tr><th>Trade</th><th>Type</th><th>Area</th><th>Rating</th><th class="r">Jobs done</th><th class="r">Replies in</th><th>Status</th><th>Joined</th></tr></thead><tbody id="tbody"></tbody></table></div>`;
  }
  function renderTradeRows() {
    const s = S(), f = tradeFilter, q = f.q.trim().toLowerCase();
    const st = (t) => t.status === 'pending' ? 'pending' : t.online ? 'online' : 'offline';
    const rows = s.traders.filter((t) => (f.trade === 'all' || t.trade === f.trade) && (f.status === 'all' || st(t) === f.status) &&
      (!q || [t.name, t.business, t.area, ONSITE.trade(t.trade).name].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => (a.status === 'pending') - (b.status === 'pending') || b.jobsDone - a.jobsDone);
    $('#tbody').innerHTML = rows.length ? rows.map((t) => `<tr data-t="${t.id}"><td><div class="who-cell">${av(t)}<div><div class="t1">${esc(t.name)}</div><div class="t2">${esc(t.business)}${t.business_type ? ', ' + esc(t.business_type.toLowerCase()) : ''}</div></div></div></td>
      <td>${esc(ONSITE.trade(t.trade).name)}<div class="t2">${tickTag(t)}</div></td><td>${esc(t.area)}</td><td class="num">${ratingTxt(t)}</td><td class="r num">${t.jobsDone || '<span class="muted">0</span>'}</td>
      <td class="r num">${t.status === 'verified' ? t.responseMins + ' min' : '<span class="muted">n/a</span>'}</td><td>${traderState(t)}${t.status === 'verified' ? `<div class="t2">${esc(ONSITE.availLabel(t))}</div>` : ''}</td><td class="muted">${joined(t)}</td></tr>`).join('')
      : `<tr><td colspan="8" class="empty">No trades match those filters.</td></tr>`;
    $('#tcount').textContent = rows.length + (rows.length === 1 ? ' trade' : ' trades');
    $$('#tbody tr[data-t]').forEach((tr) => tr.onclick = () => openDrawer('trader', tr.dataset.t));
  }
  function bindTrades() {
    $('#tq').oninput = (e) => { tradeFilter.q = e.target.value; renderTradeRows(); };
    $('#tt').onchange = (e) => { tradeFilter.trade = e.target.value; renderTradeRows(); };
    $('#ts').onchange = (e) => { tradeFilter.status = e.target.value; renderTradeRows(); };
    renderTradeRows();
  }

  /* ---------- verification ---------- */
  function hashNum(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
  function docChecks(t, d) {
    if (d.status === 'missing') return [['Not uploaded yet', 0]];
    const fresh = !!t.joinedAt && d.status === 'waiting'; // signed up in the app, automatic checks still running
    if (d.type === 'Photo ID') return fresh ? [['Face match against selfie', 0], ['Name matches the account', 1], ['Address confirmed by credit file', 0]]
      : [['Face match against selfie passed', 1], ['Name matches the account', 1], ['Address confirmed by credit file', t.id !== 't23']];
    if (d.type === 'Public liability insurance') return fresh ? [['Cover of £2m or more', /2\s?m|2,000,000/i.test(d.detail)], ['Policy in date', 0], ['Business name matches the policy', 0]]
      : [['Cover of £2m or more', 1], ['Policy in date', 1], ['Business name matches the policy', t.id !== 't24']];
    if (d.type === 'Companies House') return [['Company found on the register', 1], ['Company is active', 1], ['Director matches the account', fresh ? 0 : 1]];
    return fresh ? [['Register entry found', 0], ['Name matches the account', 0], ['Scope covers domestic work', 0]]
      : [['Register entry found and active', 1], ['Supervisor name matches the account', t.id !== 't25'], ['Scope covers domestic work', 1]];
  }
  const docOk = (t, d) => d.status !== 'missing' && docChecks(t, d).every((c) => c[1]);
  const missingDocs = (t) => t.docs.filter((d) => d.status === 'missing');
  function docPreview(t, d) {
    const [first, ...rest] = t.name.split(' '), last = rest.join(' ') || first;
    const n = hashNum(t.id + d.type);
    if (d.status === 'missing') return `<div class="nodoc">${I('flag', 26)}<h4>${esc(d.type)} not uploaded</h4><p>${esc(t.name)} skipped this step when signing up${d.detail && d.detail !== 'Not provided' ? ` and wrote "${esc(d.detail)}"` : ''}. They cannot go live until it is uploaded and checked.</p>${t.email ? `<p class="sub">Ask for it at ${esc(t.email)}</p>` : ''}</div>`;
    if (d.type === 'Photo ID') return `<div class="idcard"><div class="top-row"><span>Driving licence</span><span>UK</span></div>
        <div class="idgrid"><div class="face">${esc(ONSITE.initials(t.name))}</div>
        <div class="rows"><div><b>1.</b>${esc(last.toUpperCase())}</div><div><b>2.</b>${esc(first.toUpperCase())}</div>
        <div><b>3.</b><span class="blur">${String(10 + n % 18).padStart(2, '0')}.0${1 + n % 9}.19${80 + n % 19}</span></div><div><b>4a.</b><span class="blur">${String(1 + n % 27).padStart(2, '0')}.0${1 + (n >> 3) % 9}.20${17 + n % 6}</span></div>
        <div><b>5.</b><span>${esc(last.slice(0, 5).toUpperCase())}<span class="blur">${String(n).slice(0, 6)}${esc(first[0])}9AB</span></span></div>
        <div><b>8.</b><span class="blur">${10 + n % 80} Park Road, ${esc(t.area)}</span></div></div></div>
        <div class="sig">${esc(first[0] + '. ' + last)}</div></div>`;
    if (d.type === 'Public liability insurance') {
      const month = (String(d.detail).match(/renews (\w+) (\d{4})/) || [0, 'March', '2027']);
      return `<div class="cert"><h4>Certificate of public liability insurance</h4><div class="small">Issued to the policy holder named below</div><hr>
        <dl><dt>Policy holder</dt><dd>${esc(t.business)}</dd><dt>Trading as</dt><dd>${esc(t.name)}</dd><dt>Business activity</dt><dd>${esc(ONSITE.trade(t.trade).name)}</dd>
        <dt>Limit of indemnity</dt><dd>${/2\s?m|2,000,000/i.test(d.detail) || !t.joinedAt ? '£2,000,000 any one event' : esc(d.detail)}</dd><dt>Period of cover</dt><dd>To 1 ${esc(month[1])} ${esc(month[2])}</dd><dt>Policy number</dt><dd class="num">PL-${String(n).slice(0, 4)}-${String(n).slice(4, 8)}</dd></dl>
        <div class="stamp"><span class="small">Authorised signatory</span><i>R. Hallam</i></div></div>`;
    }
    if (d.type === 'Companies House') {
      const no = (String(d.detail).match(/\d{6,8}/) || [String(n).slice(0, 8)])[0];
      return `<div class="cert"><h4>Companies House record</h4><div class="small">Looked up from the public register</div><hr>
        <dl><dt>Company name</dt><dd>${esc(t.business.toUpperCase())}</dd><dt>Company number</dt><dd class="num">${esc(no)}</dd><dt>Status</dt><dd>Active</dd>
        <dt>Company type</dt><dd>Private limited company</dd><dt>Registered office</dt><dd>${esc(t.area)}, Surrey</dd><dt>Director</dt><dd>${esc(t.name.toUpperCase())}</dd></dl>
        <div class="stamp"><span class="small">Checked ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span><i>Register</i></div></div>`;
    }
    return `<div class="cert"><h4>${esc(t.accred || d.detail || 'Trade accreditation')}</h4><div class="small">Register entry, checked against the public register</div><hr>
      <dl><dt>Registered business</dt><dd>${esc(t.business)}</dd><dt>Qualified person</dt><dd>${esc(t.name)}</dd><dt>Scope</dt><dd>${esc(ONSITE.trade(t.trade).name)}, domestic</dd>
      <dt>Registration</dt><dd class="num">${String(n).slice(0, 6)}</dd><dt>Status</dt><dd>${t.joinedAt ? 'Waiting for the register check' : 'Active'}</dd></dl>
      <div class="stamp"><span class="small">Checked ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span><i>Register</i></div></div>`;
  }
  const docIcon = (d) => d.type === 'Photo ID' ? 'user' : d.type === 'Public liability insurance' ? 'shield' : d.type === 'Companies House' ? 'briefcase' : 'doc';
  function verificationHTML() {
    const pend = S().traders.filter((t) => t.status === 'pending').sort(byOldest);
    if (!pend.length) return `<div class="done-state">${I('shield', 34)}<h2 class="h2" style="font-size:20px">Queue clear</h2><p class="muted" style="max-width:420px;margin:8px auto 18px">Every trade on the map has passed ID, insurance and accreditation checks.</p><a class="btn" href="#overview">Back to overview</a></div>`;
    if (!verifySel || !pend.some((t) => t.id === verifySel)) { verifySel = pend[0].id; verifyDoc = 0; }
    const t = ONSITE.trader(verifySel), d = t.docs[verifyDoc] || t.docs[0];
    const checks = docChecks(t, d), miss = missingDocs(t);
    const joinedTxt = t.joinedAt ? 'signed up in the app ' + lowerAgo(t.joinedAt) : 'joined ' + String(t.since).toLowerCase();
    return `<div class="vgrid">
      <div><div class="sec-head"><h2 class="h2">Queue</h2><span class="sub">${pend.length} waiting</span></div>
        <div class="queue">${pend.map((p) => { const m = missingDocs(p).length; return `<button data-v="${p.id}" class="${p.id === verifySel ? 'on' : ''}">${av(p)}<div><div class="q1">${esc(p.name)}</div><div class="q2">${esc(ONSITE.trade(p.trade).name)}, ${esc(p.area)}${m ? `<span class="miss"> ${m} missing</span>` : ''}</div></div><span class="when">${p.joinedAt ? esc(ONSITE.ago(p.joinedAt)) : esc(p.since)}</span></button>`; }).join('')}</div></div>
      <div>
        <div class="vhead">${av(t, 'lg')}<div><h2>${esc(t.name)}</h2><div class="sub">${esc(t.business)}, ${esc(ONSITE.trade(t.trade).name)} in ${esc(t.area)}. ${t.years} ${t.years === 1 ? 'year' : 'years'} in the trade, ${esc(joinedTxt)}.</div>
            <div class="vmeta">${tickTag(t)}${t.tick ? `<span>${t.tick === 'qualified' ? 'Qualified route' : 'Experience route'}</span>` : ''}${t.business_type ? `<span>${esc(t.business_type)}</span>` : ''}${t.email ? `<span>${esc(t.email)}</span>` : ''}</div></div>
          <div class="acts"><button class="btn ghost-bad" id="vreject">Reject</button><button class="btn primary" id="vapprove" ${miss.length ? 'disabled' : ''}>${I('check', 16)}Approve and go live</button></div></div>
        ${miss.length ? `<div class="vwarn">${I('flag', 16)}<span>${miss.map((x) => esc(x.type)).join(' and ')} ${miss.length === 1 ? 'is' : 'are'} missing. ${esc(t.name.split(' ')[0])} cannot be approved until ${miss.length === 1 ? 'it is' : 'they are'} uploaded and checked.</span></div>` : ''}
        <div class="vbody">
          <div><div class="docs">${t.docs.map((x, i) => `<button data-d="${i}" class="${i === verifyDoc ? 'on' : ''} ${x.status === 'missing' ? 'missing' : ''}">${I(docIcon(x), 17)}<span>${esc(x.type)}</span><span class="dst">${x.status === 'missing' ? 'Missing' : docOk(t, x) ? 'Checked' : 'Needs a look'}</span></button>`).join('')}</div>
            <div class="checks">${checks.map(([c, ok]) => `<div class="${ok ? '' : 'pend'}">${I(ok ? 'check' : d.status === 'missing' ? 'flag' : 'clock', 16)}<span>${esc(c)}${ok || d.status === 'missing' ? '' : '<br><span class="muted">Needs a manual look</span>'}</span></div>`).join('')}</div></div>
          <div class="docstage">${docPreview(t, d)}</div>
        </div>
      </div></div>`;
  }
  function bindVerification() {
    $$('[data-v]').forEach((b) => b.onclick = () => { verifySel = b.dataset.v; verifyDoc = 0; renderView(); });
    $$('[data-d]').forEach((b) => b.onclick = () => { verifyDoc = +b.dataset.d; renderView(); });
    const ap = $('#vapprove'), rj = $('#vreject');
    if (ap) ap.onclick = () => { const t = ONSITE.trader(verifySel); if (missingDocs(t).length) return; ONSITE.verify(t.id, true); toast(`${t.name} is verified and live on the map`); };
    if (rj) rj.onclick = () => { const t = ONSITE.trader(verifySel); ONSITE.verify(t.id, false); toast(`${t.name} was rejected and their documents returned`); };
  }

  /* ---------- reports ---------- */
  const PAST_REPORTS = [
    { id: 'p1', at: Date.now() - 6 * ONSITE.DAY, about: 'Profile of a roofer in Ewell', text: 'Insurance certificate expired. Trade hidden from the map until a renewed policy was uploaded the next day.', status: 'resolved' },
    { id: 'p2', at: Date.now() - 11 * ONSITE.DAY, about: 'Message thread on a fencing job', text: 'Customer shared a phone number before hiring. Reminder sent about keeping quotes in the app so both sides are covered.', status: 'resolved' },
    { id: 'p3', at: Date.now() - 17 * ONSITE.DAY, about: 'Review on a decorating job', text: 'Review mentioned the customer by full name. Edited with their agreement and left live.', status: 'resolved' },
  ];
  const OUTCOME = { release: 'Paid the trade', refund: 'Refunded the customer', partial: 'Part refund', none: 'No money action' };
  let repAct = null; // { id, outcome, amount } while a dispute decision is waiting for confirmation
  const reportJob = (r) => { const ref = (String(r.about).match(/OS-\d+/) || [])[0]; return (r.jobId && ONSITE.job(r.jobId)) || (ref && S().jobs.find((x) => x.ref === ref)) || null; };
  const atStake = (r, j) => r.status === 'open' && r.jobId && j && j.pay && (j.pay.state === 'held' || j.pay.state === 'released') && !j.pay.partial;
  function disputeHTML(r, j) {
    const p = j.pay, c = ONSITE.customer(j.customerId), h = payTrader(j), tn = h ? h.name : 'the trade', total = payTotal(p);
    const a = repAct && repAct.id === r.id ? repAct : null;
    const head = `<div class="stake"><span class="sub">At stake</span><b class="num">${gbp(total)}</b><span class="sub">${p.state === 'held' ? 'held by ON SITE' : 'released, not yet paid out'}. ${esc(c.name)} paid, ${esc(tn)} is due ${gbp(p.payout)}.</span></div>`;
    if (!a) return head + `<div class="dacts">
        <button class="btn" data-dact="release" data-rid="${r.id}">Pay the trade</button>
        <button class="btn" data-dact="refund" data-rid="${r.id}">Refund the customer</button>
        <button class="btn" data-dact="partial" data-rid="${r.id}">Part refund</button>
        <button class="btn" data-dact="none" data-rid="${r.id}">No money action</button></div>`;
    const amt = a.amount, valid = amt > 0 && amt < total;
    const body = {
      release: [`Pay ${esc(tn)}?`, `${gbp(p.payout)} goes to ${esc(tn)} and ON SITE keeps the ${gbp(p.fee)} fee. The report is closed.`, 'Pay the trade', 'primary'],
      refund: [`Refund ${gbp(total)} to ${esc(c.name)}?`, `The full amount goes back to ${esc(p.method)} and ${esc(tn)} is not paid. The report is closed.`, `Refund ${gbp(total)}`, 'danger'],
      partial: ['Part refund', `<label class="amt">Refund <span>£</span><input class="field numf" type="number" id="partamt" min="1" max="${total - 1}" step="1" value="${amt}"></label> to ${esc(c.name)}. <span id="parttxt">${esc(tn)} receives ${gbp(Math.max(0, p.payout - amt))}.</span>`, 'Confirm part refund', 'danger'],
      none: ['Close without moving money?', `The ${gbp(total)} stays ${p.state === 'held' ? 'held until the work is signed off' : 'with the payout already under way'}. The report is closed.`, 'Close the report', 'primary'],
    }[a.outcome];
    return head + `<div class="confirm" style="margin-top:12px"><div style="font-weight:500">${body[0]}</div><p class="sub">${body[1]} Recorded in the audit log under your name.</p>
      <div class="acts"><button class="btn ${body[3]}" id="dyes" ${a.outcome === 'partial' && !valid ? 'disabled' : ''}>${body[2]}</button><button class="btn" id="dno">Go back</button></div></div>`;
  }
  function reportsHTML() {
    const s = S(), open = s.reports.filter((r) => r.status === 'open'), done = s.reports.filter((r) => r.status !== 'open').concat(PAST_REPORTS);
    const support = open.filter((r) => r.kind === 'Support').length;
    const row = (r) => {
      const j = reportJob(r), sup = r.kind === 'Support', live = atStake(r, j);
      const kind = sup ? '<span class="kindtag sup">Support ticket</span>, ' : r.kind ? `<span class="rkind">${esc(r.kind)}</span>, ` : '';
      const res = r.status !== 'open' && (r.outcome || r.resolvedBy) ? `<div class="sub" style="margin-top:8px">${r.outcome ? esc(OUTCOME[r.outcome] || r.outcome) + ', resolved' : 'Resolved'} by ${esc(r.resolvedBy || 'HQ')}${r.resolvedAt ? ', ' + lowerAgo(r.resolvedAt) : ''}${r.outcome === 'partial' && j && j.pay && j.pay.refundAmount ? `, ${gbp(j.pay.refundAmount)} refunded` : ''}</div>` : '';
      return `<div class="rep ${r.status === 'open' ? '' : 'res'} ${sup ? 'support' : ''}">${I(sup ? 'chat' : 'flag', 18)}<div><b style="font-weight:500">${esc(r.about)}</b> <span class="sub">${kind}${r.kind ? lowerAgo(r.at) : ONSITE.ago(r.at)}</span><p>${esc(r.text)}</p>
        ${j ? `<button class="linkbtn" data-openjob="${j.id}" style="margin-top:8px">Open job ${j.ref}</button>` : ''}${res}
        ${live ? disputeHTML(r, j) : ''}</div>
        ${r.status === 'open' ? (live ? '<span></span>' : `<button class="btn" data-res="${r.id}">${sup ? 'Mark answered' : 'Mark resolved'}</button>`) : `<span class="state off">${r.outcome ? esc(OUTCOME[r.outcome] || 'Resolved') : 'Resolved'}</span>`}</div>`;
    };
    return `<div class="sec-head"><h2 class="h2">Open</h2><span class="sub">${open.length} to review${support ? `, ${support} ${support === 1 ? 'is a support ticket' : 'are support tickets'}` : ''}</span></div>
      ${open.length ? open.map(row).join('') : '<div class="empty" style="text-align:left;padding:18px 0;border-top:1px solid var(--line)">Nothing open. Good.</div>'}
      ${done.length ? `<div class="sec-head" style="margin-top:36px"><h2 class="h2">Resolved</h2></div>${done.map(row).join('')}` : ''}`;
  }
  function bindReports() {
    $$('[data-res]').forEach((b) => b.onclick = () => { const r = S().reports.find((x) => x.id === b.dataset.res); ONSITE.resolveReport(b.dataset.res); toast(r && r.kind === 'Support' ? 'Support ticket marked answered' : 'Report resolved'); });
    $$('[data-openjob]').forEach((b) => b.onclick = () => openDrawer('job', b.dataset.openjob));
    $$('[data-dact]').forEach((b) => b.onclick = () => {
      const r = S().reports.find((x) => x.id === b.dataset.rid), j = reportJob(r);
      repAct = { id: r.id, outcome: b.dataset.dact, amount: Math.round(payTotal(j.pay) / 2) }; renderView();
    });
    const no = $('#dno'); if (no) no.onclick = () => { repAct = null; renderView(); };
    const amt = $('#partamt');
    if (amt) amt.oninput = () => {
      const r = S().reports.find((x) => x.id === repAct.id), j = reportJob(r), h = payTrader(j), total = payTotal(j.pay), v = Math.round(parseFloat(amt.value) || 0);
      repAct.amount = v; const ok = v > 0 && v < total;
      amt.classList.toggle('bad', !ok); $('#dyes').disabled = !ok;
      $('#parttxt').textContent = ok ? `${h ? h.name : 'The trade'} receives ${gbp(Math.max(0, j.pay.payout - v))}.` : `Enter an amount between £1 and ${gbp(total - 1)}.`;
    };
    const yes = $('#dyes');
    if (yes) yes.onclick = () => {
      const a = repAct; if (!a) return; repAct = null;
      ONSITE.resolveDispute(a.id, a.outcome, 'Jay Ferguson', a.outcome === 'partial' ? a.amount : undefined);
      toast({ release: 'Report closed, the trade is being paid', refund: 'Report closed, the customer has been refunded', partial: `Report closed, ${gbp(a.amount)} refunded`, none: 'Report closed, no money moved' }[a.outcome]);
    };
  }

  /* ---------- areas ---------- */
  const TRADE_SHARE = { electrician: .16, plumber: .15, handyman: .1, builder: .08, decorator: .08, gas: .07, roofer: .06, landscaper: .05, carpenter: .05, locksmith: .04, plasterer: .04, tiler: .03, kitchen: .03, bathroom: .03, drainage: .03, bricklayer: .02, flooring: .02, windows: .02, labourer: .05, scaffolder: .02, fencer: .02, aircon: .01 };
  function areaStats() {
    const s = S(), month = s.weeks.slice(-4).reduce((a, w) => a + w.posted, 0) + s.jobs.filter((j) => j.postedAt > s.seededAt).length;
    const names = Object.keys(ONSITE.AREAS);
    const wts = names.map((n) => 1 / (0.6 + ONSITE.miles(ONSITE.CENTRE, ONSITE.AREAS[n])) * (0.8 + (hashNum(n) % 40) / 100));
    const tot = wts.reduce((a, b) => a + b, 0);
    const areas = names.map((n, i) => {
      const live = s.jobs.filter((j) => j.area === n && j.postedAt > s.seededAt).length;
      const jobs = Math.round(month * wts[i] / tot) + live;
      const trades = s.traders.filter((t) => t.area === n && t.status === 'verified').length;
      return { n, pc: ONSITE.AREAS[n][2], jobs, trades, ratio: jobs / Math.max(trades, 0.5) };
    }).sort((a, b) => b.ratio - a.ratio);
    const trades = ONSITE.TRADES.map((t) => {
      const jobs = Math.round(month * (TRADE_SHARE[t.id] || .02)) + s.jobs.filter((j) => j.trade === t.id && j.postedAt > s.seededAt).length;
      const n = s.traders.filter((x) => x.trade === t.id && x.status === 'verified').length;
      const p = s.traders.filter((x) => x.trade === t.id && x.status === 'pending').length;
      return { t, jobs, n, p, ratio: jobs / Math.max(n, 0.5) };
    }).sort((a, b) => b.ratio - a.ratio);
    return { month, areas, trades };
  }
  function areasHTML() {
    const { month, areas, trades } = areaStats();
    const maxJ = Math.max(...areas.map((a) => a.jobs)), maxT = Math.max(...areas.map((a) => a.trades), 1);
    return `<div class="areas">
      <div><div class="sec-head"><div><h2 class="h2">By area</h2><div class="sub">${month} jobs in the last 30 days, busiest per trade first. ${areas.filter((a) => ONSITE.areaOpen(a.n)).length} of ${areas.length} areas open to customers</div></div>
        <div class="legend" style="flex:none"><span><i style="background:#FFDE00"></i>Jobs</span><span><i style="background:#6d6a62"></i>Trades</span></div></div>
        <div class="tablewrap"><table style="min-width:640px"><thead><tr><th>Area</th><th>Jobs, 30 days</th><th>Verified trades</th><th class="r">Jobs per trade</th><th class="r">Open</th></tr></thead><tbody>
        ${areas.map((a) => { const on = ONSITE.areaOpen(a.n); return `<tr style="cursor:default" class="${on ? '' : 'closed'}"><td><div class="t1">${esc(a.n)}</div><div class="t2">${a.pc}${on ? '' : ', closed'}</div></td>
          <td><div class="barcell"><div class="track"><div class="bar" style="width:${(a.jobs / maxJ * 100).toFixed(1)}%"></div></div><span class="num" style="width:28px;text-align:right">${a.jobs}</span></div></td>
          <td><div class="barcell"><div class="track"><div class="bar sup" style="width:${(a.trades / maxT * 100).toFixed(1)}%;${a.trades ? '' : 'width:0'}"></div></div><span class="num" style="width:20px;text-align:right">${a.trades}</span></div></td>
          <td class="r num">${a.trades ? a.ratio.toFixed(1) : '<span class="muted">No trades yet</span>'}</td>
          <td class="r"><button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(a.n)} open to customers" data-area="${esc(a.n)}"><i></i></button></td></tr>`; }).join('')}
        </tbody></table></div></div>
      <div><div class="sec-head"><div><h2 class="h2">Short supply</h2><div class="sub">Trades with the most jobs per verified member</div></div></div>
        ${trades.slice(0, 7).map((x) => `<div class="short"><div><div style="font-weight:500">${esc(x.t.name)}</div><div class="sub">${x.jobs} jobs in 30 days, ${x.n} verified${x.p ? `, ${x.p} waiting verification` : ''}</div></div><div class="ratio num">${x.n ? x.ratio.toFixed(1) : x.jobs}<div class="sub" style="font-family:var(--body)">${x.n ? 'jobs per trade' : 'jobs, no trades'}</div></div></div>`).join('')}
        <p class="note">Jobs with no local trade still reach the nearest verified ones within ten miles, but they wait longer for a first application. These are the trades and areas to recruit in next.</p></div>
    </div>`;
  }

  function bindAreas() {
    $$('[data-area]').forEach((b) => b.onclick = () => {
      const all = Object.keys(ONSITE.AREAS), a = b.dataset.area, cur = ONSITE.settings().openAreas || all.slice();
      const next = cur.includes(a) ? cur.filter((x) => x !== a) : cur.concat(a);
      ONSITE.setSettings({ openAreas: all.every((x) => next.includes(x)) ? null : next }, 'Jay Ferguson');
      toast(next.includes(a) ? `${a} is open to customers` : `${a} is closed to customers`);
    });
  }

  /* ---------- grow: recruitment to beat the empty-map problem ---------- */
  const GROW_KEY = 'os-hq-grow-v1';
  const PLURAL = { Handyman: 'Handymen', 'Painter and decorator': 'Painters and decorators', Flooring: 'Flooring fitters', 'Windows and doors': 'Window and door fitters', Drainage: 'Drainage engineers', 'Air conditioning': 'Air conditioning engineers' };
  const plural = (n) => PLURAL[n] || n + 's';
  const STAGES = [['found', 'Found'], ['contacted', 'Contacted'], ['opened', 'Opened'], ['replied', 'Replied'], ['joined', 'Joined'], ['verified', 'Verified']];
  const BIZ_STEPS = ['Found', 'Contacted', 'Opened', 'Replied', 'Call booked', 'Joined', 'Verified'];
  const BIZ_STATE = { Found: 'off', Contacted: 'lt', Opened: 'lt', Replied: 'lt', 'Call booked': 'lt', Joined: 'hi', Verified: 'ok' };
  const LEAD_PRICE = 35;
  function growSeed() {
    const now = Date.now(), H = 3600000, Dd = 86400000;
    const B = (name, trade, area, source, status, touch, ago) => ({ id: 'b' + hashNum(name), name, trade, area, source, status, touch, at: now - ago, ltd: / Ltd$/.test(name) });
    return {
      campaigns: [
        { id: 'c-plumb', trade: 'plumber', name: 'Plumbers, Esher and Claygate', side: 'supply', state: 'Running', started: now - 12 * Dd, f: { found: 142, contacted: 131, opened: 84, replied: 23, joined: 9, verified: 7 }, ch: { email: 58, call: 44, linkedin: 12, whatsapp: 17 } },
        { id: 'c-lab', trade: 'labourer', name: 'Labourers, Kingston', side: 'supply', state: 'Running', started: now - 8 * Dd, f: { found: 96, contacted: 90, opened: 61, replied: 28, joined: 15, verified: 11 }, ch: { email: 14, call: 22, linkedin: 9, whatsapp: 45 } },
        { id: 'c-let', trade: null, name: 'Letting agents, Surbiton and Kingston', side: 'demand', state: 'Running', started: now - 6 * Dd, f: { found: 38, contacted: 38, opened: 29, replied: 9, joined: 4, verified: 3 }, ch: { email: 38, call: 0, linkedin: 0, whatsapp: 0 } },
        { id: 'c-elec', trade: 'electrician', name: 'Electricians, Long Ditton and Thames Ditton', side: 'supply', state: 'Finished', started: now - 30 * Dd, f: { found: 64, contacted: 60, opened: 41, replied: 14, joined: 8, verified: 8 }, ch: { email: 31, call: 18, linkedin: 6, whatsapp: 5 } },
      ],
      biz: [
        B('Mole Valley Plumbing Ltd', 'plumber', 'Esher', 'Companies House', 'Joined', 'Signed up from the email', 3 * H),
        B('K. Dunne Electrical', 'electrician', 'Thames Ditton', 'Own website', 'Replied', 'WhatsApp reply', 5 * H),
        B('Claygate Heating Services Ltd', 'plumber', 'Claygate', 'Companies House', 'Opened', 'Email opened', 2 * H),
        B('R. Okoye Labour', 'labourer', 'Kingston', 'Listing', 'Call booked', 'Call, TPS checked', 26 * H),
        B('Hollybush Roofing Ltd', 'roofer', 'Chessington', 'Companies House', 'Contacted', 'Email sent', 7 * H),
        B('S. Varga Building', 'builder', 'Esher', 'Own website', 'Contacted', 'LinkedIn invite', 9 * H),
        B('Riverside Drain Care Ltd', 'drainage', 'Hampton Wick', 'Companies House', 'Replied', 'Email reply', 20 * H),
        B('M. Teale Carpentry', 'carpenter', 'Long Ditton', 'Listing', 'Opened', 'WhatsApp invite read', 4 * H),
        B('Ditton Bathrooms Ltd', 'bathroom', 'Thames Ditton', 'Companies House', 'Found', 'Queued for email', 1 * H),
        B('J. Abara Decorating', 'decorator', 'Tolworth', 'Listing', 'Joined', 'Signed up from WhatsApp', 30 * H),
        B('Weyside Plastering Ltd', 'plasterer', 'Hook', 'Companies House', 'Contacted', 'Email sent', 6 * H),
        B('P. Lindqvist Groundworks', 'labourer', 'Kingston', 'Own website', 'Opened', 'LinkedIn invite seen', 8 * H),
        B('Fairmile Electrical Ltd', 'electrician', 'Esher', 'Companies House', 'Verified', 'Insurance checked', 50 * H),
        B('T. Brook Plumbing', 'plumber', 'Claygate', 'Listing', 'Replied', 'Call, TPS checked', 10 * H),
        B('Ashgrove Lettings Ltd', 'letting', 'Kingston', 'Companies House', 'Opened', 'Email opened', 3 * H),
      ],
    };
  }
  let grow = null;
  function G() {
    if (grow) return grow;
    try { const raw = localStorage.getItem(GROW_KEY); if (raw) grow = JSON.parse(raw); } catch (e) {}
    if (!grow || !grow.campaigns) grow = growSeed();
    return grow;
  }
  function saveGrow() { try { localStorage.setItem(GROW_KEY, JSON.stringify(grow)); } catch (e) {} }
  const tradeName = (id) => id === 'letting' ? 'Letting agent' : ONSITE.trade(id).name;

  function growGaps() {
    const { areas, trades } = areaStats();
    const s = S(), byDemand = areas.slice().sort((a, b) => b.jobs - a.jobs), used = {};
    return trades.slice(0, 6).map((x) => {
      const thin = byDemand.filter((a) => !s.traders.some((t) => t.trade === x.t.id && t.area === a.n && t.status === 'verified'))
        .slice(0, 8).map((a, i) => ({ n: a.n, score: i + 3 * (used[a.n] || 0) })).sort((a, b) => a.score - b.score).slice(0, 2).map((a) => a.n);
      thin.forEach((n) => { used[n] = (used[n] || 0) + 1; });
      const live = G().campaigns.find((c) => c.trade === x.t.id && c.state === 'Running');
      const name = live ? live.name : plural(x.t.name) + ', ' + thin.join(' and ');
      return { x, thin, name, running: !!live };
    });
  }
  function foundingStats() {
    const s = S(), ver = s.traders.filter((t) => t.status === 'verified');
    const flagged = s.traders.filter((t) => t.founding === true);
    const fromCampaigns = G().campaigns.filter((c) => c.side === 'supply').reduce((a, c) => a + c.f.verified, 0);
    const taken = Math.min(100, (flagged.length || ver.length) + fromCampaigns);
    const inv = (t) => (typeof t.invites === 'number' ? t.invites : (hashNum(t.id + 'inv') % 9) + (t.jobsDone > 100 ? 3 : 0));
    const inviters = ver.map((t) => ({ t, n: inv(t) })).sort((a, b) => b.n - a.n);
    const sent = inviters.reduce((a, r) => a + r.n, 0);
    return { taken, sent, joinedFromInvite: Math.round(sent * 0.17), top: inviters.slice(0, 5) };
  }
  function savings() {
    const s = S(), m = metrics();
    const apps12 = s.weeks.slice(0, -1).reduce((a, w) => a + w.apps, 0) + m.apps;
    const ver = s.traders.filter((t) => t.status === 'verified').length;
    return { apps12, total: apps12 * LEAD_PRICE, perTrade: Math.round(apps12 * LEAD_PRICE / Math.max(ver, 1)) };
  }

  function growHTML() {
    const gaps = growGaps(), fs = foundingStats(), sv = savings(), g = G();
    const camp = (c) => {
      const f = c.f, top = Math.max(f.found, 1), last = c.side === 'demand' ? 'Posting jobs' : 'Verified';
      const ch = [['Email', c.ch.email], ['Calls', c.ch.call], ['LinkedIn', c.ch.linkedin], ['WhatsApp', c.ch.whatsapp]].filter((x) => x[1]).map((x) => `${x[0]} ${x[1]}`).join(', ');
      return `<div class="camp" data-camp="${c.id}">
        <div class="camp-head"><div><h3>${esc(c.name)}</h3><div class="sub">${c.side === 'demand' ? 'Repeat job posters' : 'Trades'}, started ${ONSITE.ago(c.started).toLowerCase()}. ${esc(ch) || 'Sourcing businesses'}</div></div>
          <span class="state ${c.state === 'Running' ? 'hi' : 'off'}">${c.state}</span></div>
        <div class="funnel">${STAGES.map(([k, l]) => `<div class="f"><div class="l">${k === 'verified' ? last : l}</div><div class="v num" data-k="${c.id}-${k}">${f[k]}</div><div class="fb"><i class="${k === 'joined' || k === 'verified' ? 'y' : ''}" style="width:${(f[k] / top * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>
      </div>`;
    };
    return `<p class="credit">Recruitment campaigns run by Overture <span aria-hidden="true">&middot;</span> <a href="https://operasolutions.tech/demo/operaoverture/" target="_blank" rel="noopener">About Overture</a></p>
      <div class="grow-top">
        <div><div class="sec-head"><div><h2 class="h2">Where to recruit next</h2><div class="sub">Trades and areas with the most jobs per verified trade</div></div></div>
          <div class="gaps">${gaps.map((r) => `<div class="gap"><div><div class="g1">${esc(r.name)}</div><div class="sub">${r.x.jobs} jobs a month, ${r.x.n} verified ${r.x.n === 1 ? esc(r.x.t.name.toLowerCase()) : esc(plural(r.x.t.name).toLowerCase())}${r.x.p ? `, ${r.x.p} waiting verification` : ''}</div></div>
            ${r.running ? '<span class="sub">Campaign running</span>' : `<button class="btn" data-start="${r.x.t.id}" data-name="${esc(r.name)}">Start campaign</button>`}</div>`).join('')}</div>
          <div style="margin-top:36px"><div class="sec-head"><h2 class="h2">Lead fees saved</h2><span class="sub">Last 12 weeks</span></div>
            <div class="big num" id="saved">${ONSITE.money(sv.total)}</div>
            <div class="sub">Estimate: ${sv.apps12.toLocaleString('en-GB')} applications &times; £${LEAD_PRICE}, a typical lead price. About ${ONSITE.money(sv.perTrade)} for each verified trade, kept because applying on ON SITE is free.</div></div></div>
        <div class="stack">
          <div><div class="sec-head"><h2 class="h2">Founding 100</h2><span class="sub">The first hundred verified trades</span></div>
            <div class="big num">${fs.taken}<span> of 100</span></div>
            <div class="prog"><i style="width:${fs.taken}%"></i></div>
            <div class="pair"><div><div class="l">Invites sent by members</div><div class="v num">${fs.sent}</div></div><div><div class="l">Joined from an invite</div><div class="v num">${fs.joinedFromInvite}</div></div></div>
            <div class="inviters">${fs.top.map((r) => `<div>${av(r.t)}<div style="flex:1;min-width:0"><div>${esc(r.t.name)}</div><div class="sub">${esc(r.t.business)}</div></div><span class="num">${r.n} invites</span></div>`).join('')}</div></div>
        </div>
      </div>
      <div class="sec-head" style="margin-top:44px"><div><h2 class="h2">Campaigns</h2><div class="sub">Each one finds businesses, reaches them on the right channel and follows up until they join or say no</div></div></div>
      <div class="camps" id="camps">${g.campaigns.slice().sort((a, b) => (a.state === 'Finished') - (b.state === 'Finished') || b.started - a.started).map(camp).join('')}</div>
      <p class="note" style="max-width:720px">Marketing emails only go to limited companies, as UK PECR rules require. Sole traders are reached by phone after a TPS check, or by a LinkedIn or WhatsApp invite, and anyone can opt out in one reply.</p>
      ${linksHTML()}
      <div class="sec-head" style="margin-top:40px"><div><h2 class="h2">Businesses found</h2><div class="sub">Sourced from Companies House, their own websites and trade listings</div></div><span class="sub">${g.biz.length} shown</span></div>
      <div class="tablewrap"><table style="min-width:760px"><thead><tr><th>Business</th><th>Trade</th><th>Area</th><th>Source</th><th>Status</th><th>Last touch</th></tr></thead><tbody id="bizbody">${bizRows()}</tbody></table></div>`;
  }
  let freshBiz = null;
  function bizRows() {
    return G().biz.slice().sort((a, b) => b.at - a.at).map((b) => `<tr style="cursor:default" class="${b.id === freshBiz ? 'fresh' : ''}"><td class="t1">${esc(b.name)}</td><td>${esc(tradeName(b.trade))}</td><td>${esc(b.area)}</td><td class="muted">${esc(b.source)}</td>
      <td><span class="state ${BIZ_STATE[b.status]}">${b.status}</span></td><td>${esc(b.touch)}<div class="t2">${ONSITE.ago(b.at)}</div></td></tr>`).join('');
  }
  /* tracked links and QR codes */
  let linkDraft = { label: '', source: '' }, freshLink = null;
  const qrCache = {};
  const linkURL = (l) => 'https://onsitetrades.app/?src=' + l.code;
  function qrImg(url) {
    if (!(url in qrCache)) {
      let src = null;
      try {
        if (typeof QRCode !== 'undefined') {
          const box = document.createElement('div');
          new QRCode(box, { text: url, width: 96, height: 96, colorDark: '#0B0B0B', colorLight: '#FFDE00' });
          const cv = box.querySelector('canvas'), im = box.querySelector('img');
          src = cv ? cv.toDataURL('image/png') : (im && im.getAttribute('src')) || null;
        }
      } catch (e) { src = null; }
      if (src || typeof QRCode !== 'undefined') qrCache[url] = src;
      else return '<div class="qr none">QR code could not load</div>';
    }
    return qrCache[url] ? `<img class="qr" src="${qrCache[url]}" width="96" height="96" alt="QR code for ${esc(url)}">` : '<div class="qr none">QR code could not load</div>';
  }
  function linksHTML() {
    const links = (S().links || []).slice().sort((a, b) => b.at - a.at);
    return `<div class="sec-head" style="margin-top:44px"><div><h2 class="h2">Links and QR codes</h2><div class="sub">Tracked links for cards, posters and social profiles. Scans, signups and bookings are counted against each one</div></div><span class="sub">${links.length} ${links.length === 1 ? 'link' : 'links'}</span></div>
      <form class="toolbar linkform" id="linkform" autocomplete="off">
        <input class="field" id="l-label" placeholder="Label, for example Site visit cards" value="${esc(linkDraft.label)}" aria-label="Link label">
        <input class="field" id="l-source" placeholder="Where it is used, for example QR on business card" value="${esc(linkDraft.source)}" aria-label="Where the link is used">
        <button class="btn primary" type="submit">${I('plus', 16)}Create link</button></form>
      <div class="tablewrap"><table style="min-width:900px"><thead><tr><th>QR code</th><th>Link</th><th>URL</th><th class="r">Scans</th><th class="r">Signups</th><th class="r">Bookings</th><th class="r">Conversion</th></tr></thead><tbody>
      ${links.length ? links.map((l) => { const u = linkURL(l); return `<tr style="cursor:default" class="${l.id === freshLink ? 'fresh' : ''}"><td class="qrcell">${qrImg(u)}</td>
        <td><div class="t1">${esc(l.label)}</div><div class="t2">${esc(l.source)}, created ${lowerAgo(l.at)}</div></td>
        <td><div class="url">${esc(u)}</div><button class="linkbtn" type="button" data-copy="${esc(u)}">Copy link</button></td>
        <td class="r num">${l.scans}</td><td class="r num">${l.signups}</td><td class="r num">${l.bookings}</td>
        <td class="r num">${l.scans ? pctTxt(l.signups, l.scans) + '<div class="t2">scan to signup</div>' : '<span class="muted">No scans yet</span>'}</td></tr>`; }).join('')
        : '<tr><td colspan="7" class="empty">No tracked links yet.</td></tr>'}</tbody></table></div>`;
  }
  function copyText(t) {
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); toast(ok ? 'Link copied' : 'Could not copy. Select the link and copy it by hand');
    };
    try { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => toast('Link copied'), fallback); else fallback(); } catch (e) { fallback(); }
  }
  function bindLinks() {
    const lb = $('#l-label'), sr = $('#l-source'), f = $('#linkform'); if (!f) return;
    lb.oninput = () => { linkDraft.label = lb.value; lb.classList.remove('bad'); };
    sr.oninput = () => { linkDraft.source = sr.value; };
    f.onsubmit = (e) => {
      e.preventDefault();
      const label = linkDraft.label.trim(); if (!label) { lb.classList.add('bad'); lb.focus(); toast('Give the link a label first'); return; }
      const source = linkDraft.source.trim() || 'Not set';
      linkDraft = { label: '', source: '' };
      const l = ONSITE.addLink(label, source); freshLink = l.id;
      toast('Link created: ' + linkURL(l));
    };
    $$('[data-copy]').forEach((b) => b.onclick = () => copyText(b.dataset.copy));
  }
  function bindGrow() {
    bindLinks();
    $$('[data-start]').forEach((b) => b.onclick = () => {
      const g = G(), id = 'c-' + Date.now().toString(36);
      g.campaigns.push({ id, trade: b.dataset.start, name: b.dataset.name, side: 'supply', state: 'Running', started: Date.now(), ramp: 60 + Math.round(Math.random() * 50),
        f: { found: 0, contacted: 0, opened: 0, replied: 0, joined: 0, verified: 0 }, ch: { email: 0, call: 0, linkedin: 0, whatsapp: 0 } });
      saveGrow(); toast('Campaign started: ' + b.dataset.name); renderView();
    });
  }
  // the clock: new campaigns ramp up and found businesses move along
  const NEXT_TOUCH = { Contacted: (b) => b.ltd ? 'Email sent' : ['Call, TPS checked', 'WhatsApp invite', 'LinkedIn invite'][hashNum(b.id) % 3], Opened: (b) => b.ltd ? 'Email opened' : 'Invite read', Replied: (b) => b.ltd ? 'Email reply' : 'WhatsApp reply', 'Call booked': () => 'Intro call booked', Joined: () => 'Signed up', Verified: () => 'ID and insurance checked' };
  let growTicks = 0;
  function growTick() {
    const g = G(); let changed = false; growTicks++;
    g.campaigns.forEach((c) => {
      if (!c.ramp || c.f.found >= c.ramp) return;
      c.f.found = Math.min(c.ramp, c.f.found + 4 + Math.round(Math.random() * 6));
      c.f.contacted = Math.round(c.f.found * 0.9); c.f.opened = Math.round(c.f.contacted * 0.55); c.f.replied = Math.round(c.f.opened * 0.2);
      const e = Math.round(c.f.contacted * 0.45), w = Math.round(c.f.contacted * 0.3);
      c.ch = { email: e, call: Math.round(c.f.contacted * 0.15), linkedin: c.f.contacted - e - w - Math.round(c.f.contacted * 0.15), whatsapp: w };
      changed = true;
    });
    if (growTicks % 7 === 0) {
      const open = g.biz.filter((b) => b.status !== 'Verified');
      const b = open[Math.floor(Math.random() * open.length)];
      if (b) {
        b.status = BIZ_STEPS[BIZ_STEPS.indexOf(b.status) + 1]; b.touch = NEXT_TOUCH[b.status](b); b.at = Date.now(); freshBiz = b.id;
        const c = g.campaigns.find((x) => x.trade === b.trade && x.state === 'Running') || g.campaigns.find((x) => x.side === (b.trade === 'letting' ? 'demand' : 'supply') && x.state === 'Running');
        if (c && b.status === 'Joined') c.f.joined++;
        if (c && b.status === 'Verified') c.f.verified++;
        if (c && b.status === 'Replied') c.f.replied++;
        changed = true;
      }
    }
    if (!changed) return;
    saveGrow();
    if (view !== 'grow') return;
    const before = {}; $$('.funnel .v').forEach((el) => { before[el.dataset.k] = el.textContent; });
    const y = window.scrollY; renderView(); window.scrollTo(0, y);
    $$('.funnel .v').forEach((el) => { if (before[el.dataset.k] !== undefined && before[el.dataset.k] !== el.textContent) el.classList.add('flash'); });
  }
  setInterval(growTick, 1000);

  /* ---------- metrics: marketplace health from the jobs themselves ---------- */
  const fmtMins = (m) => !m ? 'n/a' : m < 120 ? Math.round(m) + ' min' : (m / 60).toFixed(1) + ' h';
  function metricsHTML() {
    const s = S(), st = ONSITE.settings(), jobs = s.jobs, n = jobs.length;
    const answered = jobs.filter((j) => j.applications.length).length;
    const firsts = jobs.filter((j) => j.applications.length).map((j) => (Math.min(...j.applications.map((a) => a.at)) - j.postedAt) / ONSITE.MIN).filter((m) => m > 0);
    const booked = jobs.filter((j) => j.pay), done = booked.filter((j) => j.status === 'done');
    const per = {}; booked.forEach((j) => { per[j.customerId] = (per[j.customerId] || 0) + 1; });
    const posters = Object.keys(per).length, repeat = Object.values(per).filter((v) => v >= 2).length;
    const cancels = jobs.filter((j) => j.cancel), late = cancels.filter((j) => j.cancel.late).length;
    const noShows = s.traders.reduce((a, t) => a + (t.noShows || 0), 0);
    const disputes = s.reports.filter((r) => r.jobId).length;
    const gmv = booked.reduce((a, j) => a + netPaid(j.pay), 0), fees = booked.reduce((a, j) => a + feeOf(j.pay), 0);
    const live = booked.filter((j) => j.pay.state !== 'refunded').length;
    const row1 = [
      ['ans', 'Got an application', pctTxt(answered, n), `${answered} of ${n} requests`],
      ['first', 'First application', fmtMins(median(firsts)), 'Median wait after posting'],
      ['booked', 'Posted to booked', pctTxt(booked.length, n), `${booked.length} of ${n} jobs`],
      ['done', 'Booked to completed', pctTxt(done.length, booked.length), `${done.length} of ${booked.length} bookings`],
      ['repeat', 'Repeat bookings', pctTxt(repeat, posters), `${repeat} of ${posters} posters booked twice or more`],
      ['cancel', 'Cancellation rate', pctTxt(cancels.length, booked.length), `${cancels.length} of ${booked.length} bookings`],
    ];
    const row2 = [
      ['late', 'Late cancellations', late, `Inside ${st.cancelFreeHours} hours of the start`],
      ['noshow', 'No-shows', noShows, 'Trades who did not turn up'],
      ['disp', 'Dispute rate', pctTxt(disputes, booked.length), `${disputes} ${disputes === 1 ? 'report' : 'reports'} on bookings`],
      ['gmv', 'GMV', gbp(gmv), 'Paid by customers, net of refunds'],
      ['fees', 'ON SITE fees', gbp(fees), 'Revenue, refunds left out'],
      ['avg', 'Average booking', gbp(live ? gmv / live : 0), `Across ${live} ${live === 1 ? 'booking' : 'bookings'}`],
    ];
    const group = (keys, keyOf, label, sub, traderOf) => keys.map((k) => {
      const js = jobs.filter((j) => keyOf(j) === k), bk = js.filter((j) => j.pay);
      const ver = s.traders.filter((t) => t.status === 'verified' && traderOf(t) === k), avail = ver.filter((t) => t.avail && t.avail.mode !== 'off').length;
      return { k, label: label(k), sub: sub(k), posted: js.length, booked: bk.length, done: js.filter((j) => j.status === 'done').length, gmv: bk.reduce((a, j) => a + netPaid(j.pay), 0), fees: bk.reduce((a, j) => a + feeOf(j.pay), 0), ver: ver.length, avail };
    }).filter((r) => r.posted || r.ver).sort((a, b) => b.posted - a.posted || b.ver - a.ver);
    const off = st.disabledTrades || [];
    const byTrade = group(ONSITE.TRADES.map((t) => t.id), (j) => j.trade, (k) => ONSITE.trade(k).name, (k) => off.includes(k) ? 'Switched off' : '', (t) => t.trade);
    const byArea = group(Object.keys(ONSITE.AREAS), (j) => j.area, (k) => k, (k) => ONSITE.AREAS[k][2] + (ONSITE.areaOpen(k) ? '' : ', closed'), (t) => t.area);
    const table = (title, sub, rows, first) => `<div class="sec-head" style="margin-top:40px"><div><h2 class="h2">${title}</h2><div class="sub">${sub}</div></div><span class="sub">${rows.length} shown</span></div>
      <div class="tablewrap"><table style="min-width:760px"><thead><tr><th>${first}</th><th class="r">Jobs posted</th><th class="r">Booked</th><th class="r">Completed</th><th class="r">GMV</th><th class="r">Fees</th><th class="r">Verified trades available</th></tr></thead><tbody>
      ${rows.map((r) => `<tr style="cursor:default"><td><div class="t1">${esc(r.label)}</div>${r.sub ? `<div class="t2">${esc(r.sub)}</div>` : ''}</td><td class="r num">${r.posted || '<span class="muted">0</span>'}</td><td class="r num">${r.booked}</td><td class="r num">${r.done}</td>
        <td class="r num">${r.gmv ? gbp(r.gmv) : '<span class="muted">£0</span>'}</td><td class="r num">${r.fees ? gbp(r.fees) : '<span class="muted">£0</span>'}</td><td class="r num">${r.avail} <span class="muted">of ${r.ver}</span></td></tr>`).join('')}</tbody></table></div>`;
    return `<p class="demo">Demo data. Every figure is worked out live from the jobs in this preview.</p>
      <div class="kpis tight" id="mk1">${kpiHTML(row1, 'm-')}</div><div class="kpis below" id="mk2">${kpiHTML(row2, 'm-')}</div>
      ${table('By trade', 'Jobs posted against verified trades free to take them', byTrade, 'Trade')}
      ${table('By area', 'Where jobs come from and who is nearby to answer', byArea, 'Area')}`;
  }

  /* ---------- community: posts between trades, and customer reviews ---------- */
  const POST_KIND = { help: 'Asking for a hand', question: 'Question', recommend: 'Recommendation', tip: 'Tip' };
  let comTab = 'posts', comConfirm = null; // { kind: 'post'|'review', id }
  const openPosts = new Set();
  function communityHTML() {
    const s = S(), posts = (s.posts || []).slice().sort((a, b) => b.at - a.at), revs = s.jobs.filter((j) => j.review).sort((a, b) => b.review.at - a.review.at);
    const confirmBox = (kind, id, name) => comConfirm && comConfirm.kind === kind && comConfirm.id === id ? `<div class="confirm" style="margin-top:12px"><div style="font-weight:500">Hide this ${kind}?</div>
        <p class="sub">${kind === 'post' ? 'It is taken off the community feed for everyone.' : `It is taken off ${esc(name)}'s profile.`} Recorded in the audit log under your name.</p>
        <div class="acts"><button class="btn danger" id="cyes">Hide ${kind}</button><button class="btn" id="cno">Keep it</button></div></div>` : '';
    const side = (hidden, attr, id) => hidden ? '<span class="state off">Hidden</span>' : `<button class="btn ghost-bad" ${attr}="${id}">Hide</button>`;
    const postRow = (p) => {
      const t = ONSITE.trader(p.authorId) || { name: 'Unknown trade', business: '' }, open = openPosts.has(p.id), j = p.jobId && ONSITE.job(p.jobId);
      return `<div class="post ${p.hidden ? 'res' : ''}">${av(t)}<div class="pbody"><div class="phead"><b>${esc(t.name)}</b> <span class="sub">${esc(t.business)}</span></div>
        <div class="sub">${esc(POST_KIND[p.kind] || p.kind)}, ${esc(p.area)}, ${ONSITE.ago(p.at)}</div><p>${esc(p.text)}</p>
        <div class="pfoot sub"><span>${p.replies.length} ${p.replies.length === 1 ? 'reply' : 'replies'}, ${p.likes} ${p.likes === 1 ? 'like' : 'likes'}</span>${p.replies.length ? `<button class="linkbtn" data-exp="${p.id}">${open ? 'Collapse' : 'Show replies'}</button>` : ''}${j ? `<button class="linkbtn" data-openjob="${j.id}">Became job ${j.ref}</button>` : ''}</div>
        ${open ? `<div class="replies">${p.replies.map((r) => { const rt = ONSITE.trader(r.authorId) || { name: 'Unknown trade' }; return `<div>${av(rt, 'sm')}<div><div><b>${esc(rt.name)}</b> <span class="sub">${ONSITE.ago(r.at)}</span></div><p>${esc(r.text)}</p></div></div>`; }).join('')}</div>` : ''}
        ${confirmBox('post', p.id)}</div>${side(p.hidden, 'data-hidepost', p.id)}</div>`;
    };
    const revRow = (j) => {
      const t = ONSITE.trader(j.hiredId) || payTrader(j) || { name: 'Unknown trade', business: '' }, c = ONSITE.customer(j.customerId), r = j.review;
      return `<div class="post ${r.hidden ? 'res' : ''}">${av(t)}<div class="pbody"><div class="phead"><b>${esc(t.name)}</b> <span class="sub">${esc(t.business)}</span></div>
        <div class="sub">From ${esc(c.name)} on ${esc(j.title.toLowerCase())}, ${j.ref}, ${ONSITE.ago(r.at)}</div>
        <div class="stars" aria-label="${r.stars} out of 5 stars">${'★'.repeat(r.stars)}<span class="muted">${'★'.repeat(5 - r.stars)}</span></div><p>${esc(r.text)}</p>
        ${r.reply ? `<div class="reply"><div class="sub">Reply from ${esc(t.name.split(' ')[0])}, ${ONSITE.ago(r.reply.at)}</div><p>${esc(r.reply.text)}</p></div>` : ''}
        ${confirmBox('review', j.id, t.name)}</div>${side(r.hidden, 'data-hiderev', j.id)}</div>`;
    };
    const hiddenN = posts.filter((p) => p.hidden).length, hiddenR = revs.filter((j) => j.review.hidden).length;
    return `<div class="tabs ctabs"><button data-ctab="posts" class="${comTab === 'posts' ? 'on' : ''}">Posts <span class="muted">${posts.length}</span></button><button data-ctab="reviews" class="${comTab === 'reviews' ? 'on' : ''}">Reviews <span class="muted">${revs.length}</span></button></div>
      ${comTab === 'posts'
        ? `<div class="sec-head"><span class="sub">Questions, tips, recommendations and requests for a hand, newest first</span><span class="sub">${hiddenN ? hiddenN + ' hidden' : 'None hidden'}</span></div>
          <div class="posts">${posts.length ? posts.map(postRow).join('') : '<div class="empty">No posts yet.</div>'}</div>`
        : `<div class="sec-head"><span class="sub">What customers said after a booking, with the trade's reply where there is one</span><span class="sub">${hiddenR ? hiddenR + ' hidden' : 'None hidden'}</span></div>
          <div class="posts">${revs.length ? revs.map(revRow).join('') : '<div class="empty">No reviews yet.</div>'}</div>`}`;
  }
  function bindCommunity() {
    $$('[data-ctab]').forEach((b) => b.onclick = () => { comTab = b.dataset.ctab; comConfirm = null; renderView(); });
    $$('[data-exp]').forEach((b) => b.onclick = () => { const id = b.dataset.exp; openPosts.has(id) ? openPosts.delete(id) : openPosts.add(id); renderView(); });
    $$('[data-hidepost]').forEach((b) => b.onclick = () => { comConfirm = { kind: 'post', id: b.dataset.hidepost }; renderView(); });
    $$('[data-hiderev]').forEach((b) => b.onclick = () => { comConfirm = { kind: 'review', id: b.dataset.hiderev }; renderView(); });
    $$('[data-openjob]').forEach((b) => b.onclick = () => openDrawer('job', b.dataset.openjob));
    const no = $('#cno'); if (no) no.onclick = () => { comConfirm = null; renderView(); };
    const yes = $('#cyes');
    if (yes) yes.onclick = () => {
      const c = comConfirm; comConfirm = null;
      if (c.kind === 'post') { ONSITE.hidePost(c.id, 'Jay Ferguson'); toast('Post hidden from the community'); }
      else { ONSITE.hideReview(c.id, 'Jay Ferguson'); toast('Review hidden'); }
    };
  }

  /* ---------- settings: fees, deposits, cancellations, trades on and off ---------- */
  let setDraft = null, setBase = null;
  const draftFrom = (st) => ({ fee: +(st.feeRate * 100).toFixed(2), payer: st.feePayer, depOver: st.depositOver, depPct: Math.round(st.depositPct * 100), freeH: st.cancelFreeHours, latePct: Math.round(st.lateCancelPct * 100), expiry: st.jobExpiryDays });
  const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const LIMITS = { fee: [0, 30], depOver: [0, 100000], depPct: [0, 100], freeH: [0, 168], latePct: [0, 100], expiry: [1, 90] };
  const draftBad = (d) => Object.keys(LIMITS).filter((k) => !(typeof d[k] === 'number' && isFinite(d[k]) && d[k] >= LIMITS[k][0] && d[k] <= LIMITS[k][1]));
  // the same split as ONSITE.fees, worked out on the unsaved draft so the example moves as you type
  function draftFees(amount, d) {
    const f = Math.round(amount * d.fee / 100 * 100) / 100;
    const cf = d.payer === 'customer' ? f : d.payer === 'split' ? Math.round(f / 2 * 100) / 100 : 0, tf = Math.round((f - cf) * 100) / 100;
    return { fee: f, total: amount + cf, payout: amount - tf };
  }
  function settingsHTML() {
    const st = ONSITE.settings(); if (!setDraft) { setDraft = draftFrom(st); setBase = draftFrom(st); }
    const d = setDraft;
    const num = (id, k, step) => `<input class="field numf" type="number" id="${id}" data-k="${k}" value="${d[k]}" step="${step}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" inputmode="decimal">`;
    const row = (label, sub, ctl) => `<div class="setrow"><div><div class="sl">${label}</div><div class="sub">${sub}</div></div><div class="ctl">${ctl}</div></div>`;
    return `<p class="note" style="margin:0 0 26px;max-width:760px">Every figure here is a placeholder until the founders agree pricing and policy. Changes apply to new bookings only, and each save is recorded in the audit log.</p>
      <div class="setgrid"><div>
        <div class="sec-head"><h2 class="h2">Fees</h2></div>
        <div class="setrows">
          ${row('ON SITE fee', 'Taken on every booking paid through the app', `${num('s-fee', 'fee', 0.5)}<span>%</span>`)}
          ${row('Who pays the fee', 'Added to the customer\'s bill, taken from the trade\'s payout, or half each', `<div class="seg" role="radiogroup" aria-label="Who pays the fee">${[['trade', 'Trade'], ['customer', 'Customer'], ['split', 'Split 50:50']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${d.payer === v}" data-payer="${v}" class="${d.payer === v ? 'on' : ''}">${l}</button>`).join('')}</div>`)}
          <div class="example" id="s-example"></div>
        </div>
        <div class="sec-head" style="margin-top:34px"><h2 class="h2">Deposits</h2></div>
        <div class="setrows">
          ${row('Deposit from', 'Quoted jobs only. Day rate and hourly bookings are paid in full when booked', `<span>£</span>${num('s-dover', 'depOver', 50)}<span>quotes of this size or more</span>`)}
          ${row('Deposit size', 'Released to the trade when work starts, the rest at sign-off', `${num('s-dpct', 'depPct', 5)}<span>% of the quote</span>`)}
        </div>
        <div class="sec-head" style="margin-top:34px"><h2 class="h2">Cancellations</h2></div>
        <div class="setrows">
          ${row('Free cancellation', 'Customers can cancel at no cost up to this point', `<span>Up to</span>${num('s-free', 'freeH', 1)}<span>hours before the start</span>`)}
          ${row('Late cancellation', 'If the customer cancels after that, the trade keeps part of the booking', `<span>Trade keeps</span>${num('s-late', 'latePct', 5)}<span>% of the booking</span>`)}
        </div>
        <div class="sec-head" style="margin-top:34px"><h2 class="h2">Job expiry</h2></div>
        <div class="setrows">${row('Open jobs expire after', 'A job nobody is booked on closes, and the customer can repost it', `${num('s-exp', 'expiry', 1)}<span>days</span>`)}</div>
        <div class="savebar"><span class="sub" id="s-state"></span><button class="btn" id="s-undo" type="button">Undo changes</button><button class="btn primary" id="s-save" type="button">Save settings</button></div>
      </div>
      <div><div class="sec-head"><div><h2 class="h2">Trade categories</h2><div class="sub">Switched-off trades are not offered when someone posts a job</div></div><span class="sub" id="s-catcount"></span></div>
        <div class="cats" id="cats"></div></div></div>`;
  }
  function renderCats() {
    const off = ONSITE.settings().disabledTrades || [], s = S();
    $('#cats').innerHTML = ONSITE.TRADES.map((t) => { const on = !off.includes(t.id), n = s.traders.filter((x) => x.trade === t.id && x.status === 'verified').length;
      return `<div class="cat ${on ? '' : 'off'}">${I(t.icon, 16)}<span class="cn">${esc(t.name)}</span><span class="sub">${n} verified</span><button class="switch ${on ? 'on' : ''}" type="button" role="switch" aria-checked="${on}" aria-label="${esc(t.name)}" data-cat="${t.id}"><i></i></button></div>`; }).join('');
    $('#s-catcount').textContent = `${ONSITE.TRADES.length - off.length} of ${ONSITE.TRADES.length} on`;
    $$('[data-cat]').forEach((b) => b.onclick = () => {
      const cur = ONSITE.settings().disabledTrades || [], id = b.dataset.cat, wasOn = !cur.includes(id);
      ONSITE.setSettings({ disabledTrades: wasOn ? cur.concat(id) : cur.filter((x) => x !== id) }, 'Jay Ferguson');
      toast(`${ONSITE.trade(id).name} switched ${wasOn ? 'off' : 'on'}`);
    });
  }
  function updateSettingsUI() {
    const d = setDraft, bad = draftBad(d), dirty = !sameDraft(d, draftFrom(ONSITE.settings()));
    $$('.setrows [data-k]').forEach((el) => el.classList.toggle('bad', bad.includes(el.dataset.k)));
    const ex = $('#s-example');
    if (ex) ex.textContent = bad.includes('fee') ? 'Enter a fee between 0% and 30% to see a worked example.' : (() => { const f = draftFees(300, d); return `On a £300 job the customer pays ${gbp(f.total)}, ON SITE keeps ${gbp(f.fee)}, the trade receives ${gbp(f.payout)}.`; })();
    const stEl = $('#s-state');
    if (stEl) { stEl.textContent = bad.length ? 'Check the highlighted figures' : dirty ? 'Unsaved changes' : 'All changes saved'; stEl.classList.toggle('dirty', dirty || !!bad.length); }
    if ($('#s-save')) { $('#s-save').disabled = !dirty || !!bad.length; $('#s-undo').disabled = !dirty; }
  }
  function bindSettings() {
    $$('.setrows [data-k]').forEach((el) => el.oninput = () => { setDraft[el.dataset.k] = el.value === '' ? NaN : parseFloat(el.value); updateSettingsUI(); });
    $$('[data-payer]').forEach((b) => b.onclick = () => { setDraft.payer = b.dataset.payer; $$('[data-payer]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); updateSettingsUI(); });
    $('#s-undo').onclick = () => { setDraft = draftFrom(ONSITE.settings()); setBase = draftFrom(ONSITE.settings()); renderView(); };
    $('#s-save').onclick = () => {
      const d = setDraft; if (draftBad(d).length) return;
      const saved = draftFrom(ONSITE.settings()), o = {};
      const map = { fee: ['feeRate', (v) => Math.round(v * 100) / 10000], payer: ['feePayer', (v) => v], depOver: ['depositOver', Math.round], depPct: ['depositPct', (v) => Math.round(v) / 100], freeH: ['cancelFreeHours', Math.round], latePct: ['lateCancelPct', (v) => Math.round(v) / 100], expiry: ['jobExpiryDays', Math.round] };
      Object.keys(map).forEach((k) => { if (d[k] !== saved[k]) o[map[k][0]] = map[k][1](d[k]); });
      if (!Object.keys(o).length) return;
      ONSITE.setSettings(o, 'Jay Ferguson');
      setDraft = draftFrom(ONSITE.settings()); setBase = draftFrom(ONSITE.settings());
      toast('Settings saved'); renderView();
    };
    renderCats(); updateSettingsUI();
  }
  function refreshSettings() {
    const cur = draftFrom(ONSITE.settings());
    if (setDraft && sameDraft(setDraft, setBase) && !sameDraft(cur, setBase)) { setDraft = cur; setBase = cur; renderView(); return; }
    renderCats(); updateSettingsUI();
  }

  /* ---------- drawer ---------- */
  function openDrawer(kind, id, tab) { drawer = { kind, id, tab: tab || null }; renderDrawer(); $('#drawer').classList.add('on'); $('#scrim').classList.add('on'); $('#drawer').setAttribute('aria-hidden', 'false'); }
  function closeDrawer() { drawer = null; $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); }
  function threadHTML(msgs) {
    return `<div class="thread">${msgs.map((m) => m.from === 'sys' ? `<div class="bub sys">${esc(m.text)}</div>`
      : m.kind === 'quote' ? `<div class="bub quote ${m.from}"><b class="num">${ONSITE.money(m.amount)}</b>${esc(m.text)}<time>${m.accepted ? 'Accepted' : 'Quote sent'}, ${ONSITE.clock(m.at)}</time></div>`
      : `<div class="bub ${m.from}">${esc(m.text)}<time>${ONSITE.dayLabel(m.at)}, ${ONSITE.clock(m.at)}</time></div>`).join('')}</div>`;
  }
  function renderDrawer() {
    if (!drawer) return;
    const el = $('#drawer');
    if (drawer.kind === 'job') {
      const j = ONSITE.job(drawer.id); if (!j) return closeDrawer();
      const c = ONSITE.customer(j.customerId), h = j.hiredId && ONSITE.trader(j.hiredId);
      const convos = j.applications.map((a) => a.traderId).filter((tid) => ONSITE.thread(j.id, tid).length);
      if (!drawer.tab || !convos.includes(drawer.tab)) drawer.tab = (h && convos.includes(h.id)) ? h.id : convos[0];
      el.innerHTML = `<div class="dh"><div><div class="sub">${j.ref}, ${esc(ONSITE.trade(j.trade).name)}</div><h3>${esc(j.title)}</h3><div style="margin-top:8px">${state(j.status)}</div></div><button class="x" id="dx" aria-label="Close">${I('close', 16)}</button></div>
        <div class="db">
          <section><dl class="dl-grid"><dt>Customer</dt><dd>${esc(c.name)} <span class="muted">${esc(c.kind)}${c.lateCancels ? `, ${c.lateCancels} late ${c.lateCancels === 1 ? 'cancellation' : 'cancellations'}` : ''}</span></dd><dt>Where</dt><dd>${esc(j.area)}, ${esc(j.postcode)}</dd>
            <dt>Posted</dt><dd>${ONSITE.ago(j.postedAt)}</dd><dt>${j.dayRate ? 'Day rate' : 'Budget'}</dt><dd>${esc(ONSITE.priceLabel(j))}</dd>
            <dt>Start date</dt><dd>${j.start ? ONSITE.dayLabel(j.start) : esc(j.when)}</dd>${j.duration ? `<dt>Duration</dt><dd>${esc(j.duration)}</dd>` : ''}
            ${h ? `<dt>Hired</dt><dd>${esc(h.name)}, ${ONSITE.money(j.agreed)} agreed</dd>` : ''}${h && j.address ? `<dt>Address</dt><dd>${esc(j.address)}<div class="sub">Shared with the hired trade only</div></dd>` : ''}${j.scheduledFor && !['done', 'cancelled', 'expired'].includes(j.status) ? `<dt>Booked for</dt><dd>${ONSITE.dayLabel(j.scheduledFor)}, ${ONSITE.clock(j.scheduledFor)}</dd>` : ''}
            <dt>Seen by</dt><dd>${j.views} trades</dd></dl></section>
          ${j.cancel ? `<section><div class="lbl">Cancelled</div><p style="margin:0;color:var(--text-2)">By ${j.cancel.by === 'customer' ? esc(c.name) : 'the trade'}, ${lowerAgo(j.cancel.at)}${j.cancel.late ? ', inside the free cancellation window' : ''}.${j.cancel.reason ? ' Reason: ' + esc(j.cancel.reason) : ''}${j.cancel.by === 'trade' && j.status === 'open' ? ' The job is open again.' : ''}</p></section>` : ''}
          ${j.status === 'expired' ? `<section><div class="lbl">Expired</div><p style="margin:0;color:var(--text-2)">Nobody was booked within ${ONSITE.settings().jobExpiryDays} days of posting, so the job closed. The customer can repost it.</p></section>` : ''}
          ${j.pay ? `<section><div class="lbl">Payment</div><div class="payline"><span class="num">${gbp(payTotal(j.pay))}</span><span class="muted">${gbp(j.pay.fee)} fee</span>${payState(j)}<button class="linkbtn" id="openpay">View payment</button></div></section>` : ''}
          ${j.desc ? `<section><div class="lbl">Description</div><p style="margin:0;color:var(--text-2)">${esc(j.desc)}</p></section>` : ''}
          ${j.review ? `<section><div class="lbl">Review${j.review.hidden ? ', hidden by HQ' : ''}</div><div>${'★'.repeat(j.review.stars)}<span class="muted">${'★'.repeat(5 - j.review.stars)}</span></div><p style="margin:6px 0 0;color:var(--text-2)">${esc(j.review.text)}</p>${j.review.reply ? `<div class="reply"><div class="sub">Reply from ${esc(h ? h.name : 'the trade')}</div><p>${esc(j.review.reply.text)}</p></div>` : ''}</section>` : ''}
          <section><div class="lbl">${j.applications.length} ${j.applications.length === 1 ? 'application' : 'applications'}</div>
            <div class="apps">${j.applications.length ? j.applications.map((a) => { const t = ONSITE.trader(a.traderId); return `<div class="a">${av(t)}<div><div style="font-weight:500">${esc(t.name)} <span class="sub">${esc(t.business)}, ${ONSITE.milesLabel(ONSITE.miles(t.pos, j.pos))}</span></div>${a.message ? `<p>${esc(a.message)}</p>` : ''}<div class="sub" style="margin-top:4px">${ONSITE.ago(a.at)}${a.status !== 'pending' ? ', ' + a.status : ''}</div></div><div class="q num">${ONSITE.money(a.quote)}</div></div>`; }).join('') : '<p class="muted" style="margin:0">Nobody yet. Nearby trades have been told.</p>'}</div></section>
          ${convos.length ? `<section><div class="lbl">Conversations</div><div class="tabs">${convos.map((tid) => `<button data-tab="${tid}" class="${tid === drawer.tab ? 'on' : ''}">${esc(ONSITE.trader(tid).name)}</button>`).join('')}</div>${threadHTML(ONSITE.thread(j.id, drawer.tab))}</section>` : ''}
        </div>`;
      $$('[data-tab]', el).forEach((b) => b.onclick = () => { drawer.tab = b.dataset.tab; renderDrawer(); });
      const op = $('#openpay', el); if (op) op.onclick = () => openDrawer('pay', j.id);
    } else if (drawer.kind === 'pay') {
      const j = ONSITE.job(drawer.id); if (!j || !j.pay) return closeDrawer();
      const p = j.pay, c = ONSITE.customer(j.customerId), h = payTrader(j), extras = j.extras || [], total = payTotal(p), back = refundedOf(p);
      const canRefund = (p.state === 'held' || p.state === 'released') && !p.partial;
      const acts = !canRefund ? `<section style="display:flex;gap:10px"><button class="btn" id="pjob">Open the job</button></section>`
        : drawer.confirm ? `<section class="confirm"><div style="font-weight:500">Refund ${gbp(total)} to ${esc(c.name)}?</div>
            <p class="sub">The full amount goes back to ${esc(p.method)}. ${h ? esc(h.name) : 'The trade'} will not be paid for this booking${p.state === 'released' ? ', even though it has been signed off' : ''}. The refund is recorded in the audit log under your name.</p>
            <div class="acts"><button class="btn danger" id="pyes">Refund ${gbp(total)}</button><button class="btn" id="pno">Keep the payment</button></div></section>`
        : `<section style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn ghost-bad" id="prefund">Refund</button><button class="btn" id="pjob">Open the job</button></section>`;
      el.innerHTML = `<div class="dh"><div><div class="sub">${j.ref}, payment</div><h3>${esc(j.title)}</h3><div style="margin-top:8px">${payState(j)}</div></div><button class="x" id="dx" aria-label="Close">${I('close', 16)}</button></div>
        <div class="db">
          <section><dl class="dl-grid"><dt>Customer</dt><dd>${esc(c.name)} <span class="muted">${esc(c.kind)}</span></dd><dt>Trade</dt><dd>${h ? `${esc(h.name)} <span class="muted">${esc(h.business)}</span>` : 'Not set'}</dd>
            <dt>Paid with</dt><dd>${esc(p.method)}</dd>${j.hourly ? `<dt>Hourly</dt><dd class="num">${gbp(j.hourly.rate)} an hour, ${j.hourly.hours} hours</dd>` : ''}
            <dt>Work value</dt><dd class="num">${gbp(p.amount)}${extras.length ? ' <span class="muted">including extra work</span>' : ''}</dd>
            <dt>Customer paid</dt><dd class="num">${gbp(total)}${p.customerFee ? ` <span class="muted">including ${gbp(p.customerFee)} customer fee</span>` : ''}</dd>
            <dt>ON SITE fee</dt><dd class="num">${gbp(p.fee)} <span class="muted">${p.state === 'refunded' ? 'not taken, refunded' : `${feeRateOf(p)}%, ${p.customerFee && p.tradeFee ? `${gbp(p.customerFee)} from the customer, ${gbp(p.tradeFee)} from the trade` : p.customerFee ? 'paid by the customer' : 'taken from the trade payout'}`}</span></dd>
            <dt>Trade payout</dt><dd class="num">${gbp(p.payout)}${p.state === 'refunded' ? ' <span class="muted">not paid, refunded</span>' : p.partial ? ' <span class="muted">after the part refund</span>' : ''}</dd>
            ${p.deposit ? `<dt>Deposit</dt><dd class="num">${gbp(p.deposit)} <span class="muted">${p.depositReleased ? 'released when work started' : p.state === 'refunded' ? 'refunded' : 'held until work starts'}</span></dd>` : ''}
            ${back ? `<dt>Refunded</dt><dd class="num">${gbp(back)} <span class="muted">${p.partial ? 'part refund' : 'to ' + esc(p.method)}</span></dd>` : ''}
            ${p.kept ? `<dt>Kept by trade</dt><dd class="num">${gbp(p.kept)} <span class="muted">late cancellation, ${Math.round(p.kept / p.amount * 100)}% of the work</span></dd>` : ''}</dl></section>
          <section><div class="lbl">Timeline</div>${payTimeline(j)}</section>
          <section><div class="lbl">Extra work</div>${extras.length ? `<div class="tl">${extras.map((x) => `<div>${I('plus', 16)}<div><div>${esc(x.text)}</div><div class="sub">Approved by ${esc(c.name)}</div></div><span class="num">${gbp(x.amount)}</span></div>`).join('')}</div>` : '<p class="muted" style="margin:0">No extra work added to this booking.</p>'}</section>
          ${acts}
        </div>`;
      const pj = $('#pjob', el); if (pj) pj.onclick = () => openDrawer('job', j.id);
      const pr = $('#prefund', el); if (pr) pr.onclick = () => { drawer.confirm = true; renderDrawer(); };
      const pn = $('#pno', el); if (pn) pn.onclick = () => { drawer.confirm = false; renderDrawer(); };
      const py = $('#pyes', el); if (py) py.onclick = () => { drawer.confirm = false; const amt = gbp(total); ONSITE.refund(j.id, 'Jay Ferguson'); toast(`Refund of ${amt} issued on ${j.ref}`); };
    } else {
      const t = ONSITE.trader(drawer.id); if (!t) return closeDrawer();
      const work = S().jobs.filter((j) => j.hiredId === t.id).sort((a, b) => (b.doneAt || b.postedAt) - (a.doneAt || a.postedAt));
      const earned = work.filter((j) => j.status === 'done').reduce((a, j) => a + (j.agreed || 0), 0);
      el.innerHTML = `<div class="dh">${av(t, 'lg')}<div><h3>${esc(t.name)}</h3><div class="sub">${esc(t.business)}, ${esc(ONSITE.trade(t.trade).name)} in ${esc(t.area)}</div><div style="margin-top:8px">${traderState(t)}</div></div><button class="x" id="dx" aria-label="Close">${I('close', 16)}</button></div>
        <div class="db">
          <section><p style="margin:0;color:var(--text-2)">${esc(t.about)}</p></section>
          <section><dl class="dl-grid"><dt>Rating</dt><dd class="num">${ratingTxt(t)}</dd><dt>Jobs done</dt><dd class="num">${t.jobsDone}</dd><dt>Replies in</dt><dd>${t.status === 'verified' ? 'About ' + t.responseMins + ' min' : 'n/a'}</dd>
            ${t.status === 'verified' ? `<dt>Availability</dt><dd>${esc(ONSITE.availLabel(t))}</dd>` : ''}${t.tick ? `<dt>Tick</dt><dd>${tickTag(t)} <span class="muted">${t.tick === 'qualified' ? 'accreditation on file' : 'based on years in the trade'}</span></dd>` : ''}${t.business_type ? `<dt>Business</dt><dd>${esc(t.business_type)}</dd>` : ''}${t.email ? `<dt>Email</dt><dd>${esc(t.email)}</dd>` : ''}
            ${t.status === 'verified' ? `<dt>Reliability</dt><dd>${t.cancellations || 0} ${t.cancellations === 1 ? 'cancellation' : 'cancellations'}, ${t.noShows || 0} ${t.noShows === 1 ? 'no-show' : 'no-shows'}${t.repeatPct ? `<div class="sub">${t.repeatPct}% of customers book again</div>` : ''}</dd>` : ''}
            <dt>Day rate</dt><dd class="num">${ONSITE.money(t.dayRate)}</dd><dt>In the trade</dt><dd>${t.years} years</dd><dt>Joined</dt><dd>${joined(t)}</dd>${earned ? `<dt>Earned here</dt><dd class="num">${ONSITE.money(earned)} <span class="muted">no lead fees</span></dd>` : ''}</dl></section>
          <section><div class="lbl">Checks</div>${t.docs.map((d) => `<div style="display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line)">${I(d.status === 'approved' ? 'check' : d.status === 'rejected' ? 'close' : d.status === 'missing' ? 'flag' : 'clock', 16)}<div><div>${esc(d.type)}${d.status === 'missing' ? ' <span class="miss">Missing</span>' : ''}</div><div class="sub">${esc(d.detail)}</div></div></div>`).join('')}</section>
          ${work.length ? `<section><div class="lbl">Work through ON SITE</div>${work.slice(0, 6).map((j) => `<div style="display:flex;gap:12px;padding:9px 0;border-top:1px solid var(--line)"><div style="flex:1"><div>${esc(j.title)}</div><div class="sub">${esc(ONSITE.customer(j.customerId).name)}, ${esc(j.area)}</div></div><div style="text-align:right"><div class="num">${ONSITE.money(j.agreed)}</div>${state(j.status)}</div></div>`).join('')}</section>` : ''}
          <section style="display:flex;gap:10px;flex-wrap:wrap">${t.status === 'pending' ? `<a class="btn primary" href="#verification" id="goverify">Review documents</a>`
            : t.status === 'verified' ? `<button class="btn" id="toggleon">${t.online ? 'Set offline' : 'Set online'}</button>` : ''}</section>
        </div>`;
      const gv = $('#goverify', el); if (gv) gv.onclick = () => { verifySel = t.id; verifyDoc = 0; closeDrawer(); };
      const to = $('#toggleon', el); if (to) to.onclick = () => ONSITE.setOnline(t.id, !t.online);
    }
    $('#dx', el).onclick = closeDrawer;
  }

  /* ---------- router ---------- */
  function renderView() {
    const v = VIEWS.find((x) => x.id === view);
    $('#title').textContent = v.label; $('#lede').textContent = v.lede;
    document.title = (view === 'overview' ? '' : v.label + ', ') + 'ON SITE HQ';
    renderNav(); renderMeta();
    const root = $('#view');
    // keep the caret where it was when a live update redraws a view with a form in it
    const ae = document.activeElement, fid = ae && ae.id && root.contains(ae) ? ae.id : null;
    let sel = null; try { sel = fid && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null; } catch (e) { sel = null; }
    if (map && view !== 'overview') { map.remove(); map = null; }
    const html = { overview: overviewHTML, verification: verificationHTML, jobs: jobsHTML, payments: paymentsHTML, metrics: metricsHTML, trades: tradesHTML, community: communityHTML, reports: reportsHTML, areas: areasHTML, grow: growHTML, settings: settingsHTML }[view]();
    if (view === 'overview' && map) { updateOverview(); return; }
    root.innerHTML = `<div class="view ${renderView.last === view ? 'still' : ''}">${html}</div>`;
    renderView.last = view;
    if (view === 'overview') {
      renderChart.drawn = false;
      initMap(); updateOverview();
      $('#tbltoggle').onclick = (e) => { showTable = !showTable; e.target.textContent = showTable ? 'View as chart' : 'View as table'; renderChart.drawn = true; renderChart(); };
    }
    if (view === 'jobs') bindJobs();
    if (view === 'trades') bindTrades();
    if (view === 'payments') bindPayments();
    if (view === 'verification') bindVerification();
    if (view === 'reports') bindReports();
    if (view === 'grow') bindGrow();
    if (view === 'areas') bindAreas();
    if (view === 'community') bindCommunity();
    if (view === 'settings') bindSettings();
    if (fid) { const el = document.getElementById(fid); if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* number inputs */ } } }
  }
  function refresh() {
    renderNav();
    if (view === 'overview' && map) updateOverview();
    else if (view === 'jobs') renderJobRows();
    else if (view === 'trades') renderTradeRows();
    else if (view === 'payments') renderPayments();
    else if (view === 'settings') refreshSettings();
    else renderView();
    renderDrawer();
  }
  function route() {
    const [v, arg] = location.hash.replace('#', '').split('/');
    const next = VIEWS.some((x) => x.id === v) ? v : 'overview';
    if (next !== view || !$('#view').children.length) { view = next; if (map) { map.remove(); map = null; } renderView(); window.scrollTo(0, 0); }
    if (arg && next === 'jobs') { const j = S().jobs.find((x) => x.ref === arg || x.id === arg); if (j) openDrawer('job', j.id); }
    if (arg && next === 'payments') { const j = S().jobs.find((x) => (x.ref === arg || x.id === arg) && x.pay); if (j) openDrawer('pay', j.id); }
    if (arg && next === 'trades') { const t = ONSITE.trader(arg); if (t) openDrawer('trader', t.id); }
    if (arg && next === 'verification' && ONSITE.trader(arg)) { verifySel = arg; verifyDoc = 0; renderView(); }
  }

  $('#mark').innerHTML = OS_LOGO(42);
  $('#scrim').onclick = closeDrawer;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  $('#reset').onclick = () => { grow = growSeed(); saveGrow(); ONSITE.reset(); seenFeed.clear(); seenJobs.clear(); toast('Demo data reset'); };
  window.addEventListener('hashchange', route);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (view === 'overview') { renderChart.drawn = true; renderChart(); } }, 150); });
  ONSITE.on(refresh);
  setInterval(() => { renderMeta(); if (view === 'overview') renderFeed(); }, 30000);
  route();
})();
