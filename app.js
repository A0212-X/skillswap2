/* SkillSwap UI. All rules live in store.js; this file only renders and calls Store.* */
(function () {
  'use strict';

  const S = window.Store;
  const CFG = window.SKILLSWAP_CONFIG || { rollNo: 'YOUR ROLL NUMBER' };
  const $ = (sel, root) => (root || document).querySelector(sel);

  const MEMBER_KEY = 'skillswap.member';
  const THEME_KEY = 'skillswap.theme';

  const ui = {
    view: 'market',
    memberId: null,
    authMode: 'register',
    reg: {
      name: '',
      email: '',
      rollNo: '',
      bio: '',
      skillsKnown: [],
      skillsKnownNote: '',
      skillsToLearn: [],
      skillsToLearnNote: '',
      referralCode: '',
      authProvider: 'local'
    },
    filters: { q: '', cat: 'all', level: 'all', sort: 'default' },
    sessionFilter: 'all',
    draftSlots: [],
    lastFocus: null
  };

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  /* ---------- helpers ---------- */

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const fmtDT = (ts) => new Date(ts).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const fmtFull = (ts) => new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const fmtRange = (s, e) => fmtDT(s) + ' - ' + fmtTime(e);
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '\u2212' + Math.abs(n) : '0');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const mentorName = (id) => (S.memberById(id) || { name: 'Unknown' }).name;

  function fmtSpan(ms) {
    const totalMin = Math.max(0, Math.round(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h >= 48) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
    if (h > 0) return h + 'h ' + m + 'm';
    return m + 'm';
  }

  function localInputValue(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function dayLabel(ts) {
    const d = new Date(ts);
    const today = new Date(S.now());
    const startOf = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    const diffDays = Math.round((startOf(d) - startOf(today)) / 86400000);
    if (diffDays === 0) return 'Today \u00b7 ' + d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    if (diffDays === 1) return 'Tomorrow \u00b7 ' + d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    if (diffDays === -1) return 'Yesterday \u00b7 ' + d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  }

  function ratingHtml(offer) {
    const avg = S.avgRating(offer);
    if (avg === null) return '<span class="muted">No ratings yet</span>';
    return '<span class="stars" aria-label="Average rating ' + avg + ' out of 5">\u2605 ' + avg.toFixed(1) + '</span> <span class="muted">(' + offer.ratings.length + ')</span>';
  }

  function statusBadge(status) {
    const cls = status === 'Completed' ? 'ok' : status === 'Cancelled' ? 'danger' : 'warn';
    return '<span class="badge ' + cls + '">' + esc(status) + '</span>';
  }

  function emptyState(title, text) {
    return '<div class="empty"><strong>' + esc(title) + '</strong>' + esc(text) + '</div>';
  }

  /* ---------- toasts & modal ---------- */

  function toast(msg, type) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.remove(); }, type === 'error' ? 6000 : 4000);
  }

  function openModal(html) {
    ui.lastFocus = document.activeElement;
    $('#modal-root').innerHTML =
      '<div class="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">' + html + '</div></div>';
    const first = $('#modal-root .modal-close');
    if (first) first.focus();
  }

  function closeModal() {
    $('#modal-root').innerHTML = '';
    if (ui.lastFocus && ui.lastFocus.focus && document.contains(ui.lastFocus)) ui.lastFocus.focus();
    ui.lastFocus = null;
  }

  const modalOpen = () => !!$('#modal-root .modal');

  function modalHead(title) {
    return '<div class="modal-head"><h2 id="m-title">' + esc(title) + '</h2>' +
      '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close dialog">\u00d7</button></div>';
  }

  function setModalMsg(msg) {
    const el = $('#modal-msg');
    if (el) el.innerHTML = msg ? '<div class="errors" role="alert">' + esc(msg) + '</div>' : '';
  }

  /* ---------- shell ---------- */

  const WALLET_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>';
  const MOON_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  const SUN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  const SEARCH_ICON = '<svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
  const SPARKLE_ICON = '<svg class="recs-sparkle" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>';
  const GOOGLE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.28 14.26A7.2 7.2 0 0 1 4.9 12c0-.78.14-1.54.38-2.26V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.99-3.11Z"/><path fill="#EA4335" d="M12 4.78c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.3 0 3.24 2.7 1.29 6.63l3.99 3.11c.95-2.85 3.6-4.96 6.72-4.96Z"/></svg>';

  function renderHeader() {
    const st = S.getState();
    $('#member-select').innerHTML = st.members.map((m) =>
      '<option value="' + m.id + '"' + (m.id === ui.memberId ? ' selected' : '') + '>' + esc(m.name) + ' (' + S.balance(m.id) + ' cr)</option>'
    ).join('');
    $('#balance-chip').innerHTML = WALLET_ICON + '<span>' + S.balance(ui.memberId) + ' cr</span>';
    document.querySelectorAll('#nav button').forEach((b) => {
      if (b.dataset.view === ui.view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const loginBtn = $('#login-nav-btn');
    if (loginBtn) loginBtn.classList.toggle('active-nav', ui.view === 'login');
    document.querySelectorAll('.js-roll').forEach((el) => { el.textContent = CFG.rollNo; });
  }

  function renderHero() {
    const slot = $('#hero-slot');
    if (!slot) return;
    if (ui.view !== 'market') {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML =
      '<section class="hero-band" aria-label="SkillSwap overview">' +
      '<div class="wrap hero-inner">' +
      '<div class="hero-copy">' +
      '<div class="hero-top-meta"><span class="roll-badge">Roll No: <strong class="js-roll">' + esc(CFG.rollNo) + '</strong></span></div>' +
      '<p class="hero-eyebrow">Peer Skill Exchange &amp; Time-Credit Platform</p>' +
      '<h2>Teach one hour. Learn one hour.<br>Keep every credit honest.</h2>' +
      '<div class="hero-sub-row">' +
      '<p class="hero-sub">Welcome back, ' + esc(mentorName(ui.memberId)) + '.</p>' +
      '<button type="button" class="hero-link" data-action="nav" data-view="login">New user? Register &amp; claim free credits &rarr;</button>' +
      '</div></div></div></section>';
  }

  const VIEWS = {
    market: renderMarket,
    wallet: renderWallet,
    sessions: renderSessions,
    mentor: renderMentor,
    calendar: renderCalendar,
    leaderboard: renderLeaderboard,
    login: renderLogin
  };

  function render() {
    renderHeader();
    renderHero();
    VIEWS[ui.view]();
    document.querySelectorAll('.js-roll').forEach((el) => { el.textContent = CFG.rollNo; });
  }

  // Re-render after a state change without wiping typed text in forms/filters.
  function refresh() {
    renderHeader();
    renderHero();
    if (ui.view === 'market') { renderMarketMeta(); renderResults(); renderRecs(); }
    else if (ui.view === 'sessions') renderSessionList();
    else if (ui.view === 'mentor') renderMentorLists();
    else if (ui.view === 'calendar') renderCalendar();
    else if (ui.view === 'leaderboard') renderLeaderboard();
    else if (ui.view === 'wallet') renderWallet();
  }

  function go(view) {
    if (!VIEWS[view]) return;
    ui.view = view;
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- Marketplace ---------- */

  function visibleOffers() {
    const f = ui.filters;
    const q = f.q.trim().toLowerCase();
    let list = S.getState().offers.filter((o) => {
      if (q && !(o.title.toLowerCase().includes(q) || mentorName(o.mentorId).toLowerCase().includes(q))) return false;
      if (f.cat !== 'all' && o.category !== f.cat) return false;
      if (f.level !== 'all' && o.level !== f.level) return false;
      return true;
    });
    const avg = (o) => S.avgRating(o);
    const byTitle = (a, b) => a.title.localeCompare(b.title);
    if (f.sort === 'cost-asc') list.sort((a, b) => (a.cost - b.cost) || byTitle(a, b));
    else if (f.sort === 'cost-desc') list.sort((a, b) => (b.cost - a.cost) || byTitle(a, b));
    else if (f.sort === 'rating-desc' || f.sort === 'rating-asc') {
      const dir = f.sort === 'rating-desc' ? -1 : 1;
      list.sort((a, b) => {
        const ra = avg(a), rb = avg(b);
        if (ra === null && rb === null) return byTitle(a, b);
        if (ra === null) return 1;   // unrated offers always last
        if (rb === null) return -1;
        return (ra - rb) * dir || byTitle(a, b);
      });
    }
    return list;
  }

  function offerCard(o) {
    const open = S.openSlots(o).length;
    const mine = o.mentorId === ui.memberId;
    let btn;
    if (open === 0) btn = '<button type="button" class="btn small" disabled aria-disabled="true">Fully Booked</button>';
    else if (mine) btn = '<button type="button" class="btn ghost small" data-action="book-open" data-offer="' + o.id + '" title="You cannot book your own offer">Your offer</button>';
    else btn = '<button type="button" class="btn soft small" data-action="book-open" data-offer="' + o.id + '">Book slot</button>';
    return '<article class="card offer">' +
      '<div class="offer-head"><div><h3>' + esc(o.title) + '</h3>' +
      '<p class="by">by ' + esc(mentorName(o.mentorId)) + (mine ? ' (you)' : '') + '</p></div>' +
      (open === 0 ? '<span class="badge danger">Fully Booked</span>' : '') + '</div>' +
      '<div class="badges"><span class="badge cat">' + esc(o.category) + '</span><span class="badge">' + esc(o.level) + '</span><span class="badge">' + o.duration + ' min</span></div>' +
      (o.description ? '<p class="desc">' + esc(o.description) + '</p>' : '') +
      '<div class="offer-foot">' +
      '<div class="offer-price"><span class="cost">' + plural(o.cost, 'credit') + '</span>' +
      '<span class="sub-meta">' + ratingHtml(o) + ' &middot; ' + plural(open, 'slot') + '</span></div>' +
      btn + '</div></article>';
  }

  function renderMarketMeta() {
    const sub = $('#market-sub');
    if (sub) {
      const total = S.getState().offers.length;
      const bal = S.balance(ui.memberId);
      sub.textContent = plural(total, 'offer') + ' from your peers \u00b7 you have ' + plural(bal, 'credit');
    }
  }

  function renderCatPills() {
    const el = $('#cat-pills');
    if (!el) return;
    const cats = ['all'].concat(S.CATEGORIES);
    el.innerHTML = cats.map((c) => {
      const label = c === 'all' ? 'All' : c;
      const active = ui.filters.cat === c;
      return '<button type="button" class="pill-btn' + (active ? ' active' : '') + '" data-action="filter-cat" data-cat="' + esc(c) + '" aria-pressed="' + active + '">' + esc(label) + '</button>';
    }).join('');
  }

  function renderMarket() {
    const f = ui.filters;
    const opt = (v, label, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>';
    $('#view').innerHTML =
      '<div class="page-head">' +
      '<h2 class="page-title">Skill Marketplace</h2>' +
      '<p class="page-sub" id="market-sub"></p>' +
      '</div>' +
      '<div id="expired"></div>' +
      '<div id="recs"></div>' +
      '<section class="market-toolbar" aria-label="Search, filter and sort">' +
      '<div class="search-row">' +
      '<div class="search-input-wrap">' + SEARCH_ICON +
      '<input id="f-q" type="search" aria-label="Search by title or mentor" placeholder="Search by title or mentor..." value="' + esc(f.q) + '" autocomplete="off">' +
      '</div>' +
      '<select id="f-level" class="filter-select" aria-label="Filter by level">' + opt('all', 'All levels', f.level) + S.LEVELS.map((c) => opt(c, c, f.level)).join('') + '</select>' +
      '<select id="f-sort" class="filter-select" aria-label="Sort offers">' +
      opt('default', 'Sort: Default', f.sort) + opt('cost-asc', 'Credit cost: low to high', f.sort) + opt('cost-desc', 'Credit cost: high to low', f.sort) +
      opt('rating-desc', 'Rating: high to low', f.sort) + opt('rating-asc', 'Rating: low to high', f.sort) + '</select>' +
      '<button type="button" class="btn outline small" id="clear-filters-btn" data-action="clear-filters" style="display:none">Clear</button>' +
      '</div>' +
      '<div id="cat-pills" class="cat-pills" role="group" aria-label="Filter by category"></div>' +
      '</section>' +
      '<p id="result-count" class="muted" aria-live="polite" style="margin-bottom:12px;font-size:.88rem"></p>' +
      '<div id="results" class="grid"></div>';
    renderMarketMeta();
    renderCatPills();
    renderRecs();
    renderResults();
  }

  function renderResults() {
    const list = visibleOffers();
    const res = $('#results');
    if (!res) return;
    const f = ui.filters;
    const hasFilter = !!(f.q.trim() || f.cat !== 'all' || f.level !== 'all' || f.sort !== 'default');
    const clearBtn = $('#clear-filters-btn');
    if (clearBtn) clearBtn.style.display = hasFilter ? 'inline-flex' : 'none';

    const anyOpen = S.getState().offers.some((o) => S.openSlots(o).length > 0);
    $('#expired').innerHTML = anyOpen ? '' :
      '<div class="notice"><span>All demo time slots are in the past.</span><button type="button" class="btn small" data-action="reset-demo">Reset demo data</button></div>';
    $('#result-count').textContent = hasFilter ? plural(list.length, 'matching offer') : '';
    res.innerHTML = list.length ? list.map(offerCard).join('') :
      '<div style="grid-column:1/-1">' + emptyState('No offers match your search', 'Try a different keyword or clear the filters.') + '</div>';
  }

  function renderRecs() {
    const el = $('#recs');
    if (!el) return;
    const r = S.recommendations(ui.memberId, 4);
    if (!r.offers.length) { el.innerHTML = ''; return; }
    el.innerHTML =
      '<section class="recs-box" aria-label="Recommended for you">' +
      '<div class="recs-head">' +
      '<h3 class="recs-title">' + SPARKLE_ICON + '<span>Recommended for you</span></h3>' +
      (r.categories.length ? '<span class="muted" style="font-size:.8rem">Based on ' + esc(r.categories.slice(0, 2).join(' & ')) + '</span>' : '') +
      '</div>' +
      '<div class="recs-grid">' +
      r.offers.map((o) =>
        '<button type="button" class="rec-card" data-action="book-open" data-offer="' + o.id + '">' +
        '<span class="rec-card-title">' + esc(o.title) + '</span>' +
        '<span class="rec-card-meta">' + esc(mentorName(o.mentorId)) + ' \u00b7 ' + esc(o.category) + ' \u00b7 ' + o.cost + ' cr</span>' +
        '</button>'
      ).join('') +
      '</div></section>';
  }

  /* ---------- Booking ---------- */

  function openBook(offerId) {
    const o = S.offerById(offerId);
    if (!o) return;
    if (o.mentorId === ui.memberId) {
      const r = S.book(ui.memberId, o.id, o.slots[0] ? o.slots[0].id : '');
      toast(r.ok ? 'Unexpected result.' : r.error, 'error');
      return;
    }
    renderBookModal(o);
  }

  function renderBookModal(o) {
    const t = S.now();
    const slots = o.slots.slice().sort((a, b) => a.start - b.start);
    const rows = slots.map((sl) => {
      const past = sl.start <= t;
      const mine = sl.bookedBy === ui.memberId;
      const taken = !!sl.bookedBy;
      const state = past ? 'Past' : mine ? 'Booked by you' : taken ? 'Taken' : 'Available';
      const unavailable = past || taken;
      return '<li class="' + (unavailable ? 'unavailable' : '') + '"><span><strong>' + esc(fmtRange(sl.start, sl.start + o.duration * 60000)) + '</strong><br>' +
        '<span class="muted">' + state + '</span></span>' +
        '<button type="button" class="btn' + (unavailable ? ' ghost' : '') + ' small" data-action="book-slot" data-offer="' + o.id + '" data-slot="' + sl.id + '" ' +
        'aria-label="' + (unavailable ? 'Try to book' : 'Book') + ' slot ' + esc(fmtDT(sl.start)) + '">' + (unavailable ? state : 'Book for ' + o.cost + ' cr') + '</button></li>';
    }).join('');
    openModal(modalHead('Book: ' + o.title) +
      '<p class="muted">with ' + esc(mentorName(o.mentorId)) + ' &middot; ' + o.duration + ' min &middot; ' + o.cost + ' credits &middot; you have <strong>' + S.balance(ui.memberId) + '</strong> credits</p>' +
      '<div id="modal-msg" class="inline-msg" role="alert"></div>' +
      '<ul class="slot-list">' + rows + '</ul>');
  }

  function doBook(offerId, slotId) {
    const r = S.book(ui.memberId, offerId, slotId);
    if (!r.ok) {
      setModalMsg(r.error);
      toast(r.error, 'error');
      const o = S.offerById(offerId);
      if (o && /no longer available|in the past/.test(r.error)) { renderBookModal(o); setModalMsg(r.error); }
      return;
    }
    const b = r.data.booking;
    openModal(modalHead('Booking confirmed') +
      '<div class="confirm-box"><div class="tick" aria-hidden="true">\u2714</div>' +
      '<div>Your booking ID</div><div class="confirm-id mono">' + esc(b.id) + '</div>' +
      '<dl><dt>Skill</dt><dd>' + esc(b.title) + '</dd><dt>Mentor</dt><dd>' + esc(mentorName(b.mentorId)) + '</dd>' +
      '<dt>When</dt><dd>' + esc(fmtRange(b.start, b.end)) + '</dd><dt>Cost</dt><dd>' + b.cost + ' credits</dd>' +
      '<dt>New balance</dt><dd>' + r.data.balance + ' credits</dd></dl>' +
      '<div class="actions" style="justify-content:center"><button type="button" class="btn" data-action="goto-sessions">View My Sessions</button>' +
      '<button type="button" class="btn ghost" data-action="close-modal">Keep browsing</button></div></div>');
    toast('Booked ' + b.title + ' (' + b.id + '). ' + b.cost + ' credits deducted.', 'success');
    refresh();
  }

  /* ---------- Wallet ---------- */

  function renderWallet() {
    const rec = S.reconcile(ui.memberId);
    const entries = S.ledgerFor(ui.memberId);
    const member = S.memberById(ui.memberId);
    const rows = entries.map((e) =>
      '<tr><td>' + esc(fmtFull(e.ts)) + '</td><td><span class="badge ' + (e.type === 'booking' ? 'warn' : 'ok') + '">' + esc(e.type) + '</span></td>' +
      '<td class="num ' + (e.amount > 0 ? 'amt-pos' : e.amount < 0 ? 'amt-neg' : '') + '">' + signed(e.amount) + '</td>' +
      '<td><span class="mono">' + esc(e.bookingId) + '</span><br>' + esc(e.title) + '</td><td>' + esc(e.description) + '</td></tr>'
    ).join('');
    const bonusPart = rec.parts.bonus ? ' ' + signed(rec.parts.bonus) + ' bonus' : '';
    const refCode = S.referralCode(ui.memberId);
    const refBox = member.referralCodeUsed
      ? '<div><h3 style="font-size:1.02rem;margin-bottom:4px">Referral bonus</h3><p class="muted" style="font-size:.88rem">You redeemed code <strong class="mono">' + esc(member.referralCodeUsed) + '</strong>. <span class="good">\u2714 Claimed</span></p></div>'
      : '<div><h3 style="font-size:1.02rem;margin-bottom:4px">Redeem a referral code</h3>' +
        '<p class="muted" style="font-size:.86rem;margin-bottom:8px">Have an invite or promo code? Claim free credits once.</p>' +
        '<div class="referral-row"><input id="wallet-ref-input" type="text" placeholder="e.g. SWAP5 or REF-M1" autocomplete="off">' +
        '<button type="button" class="btn small" data-action="redeem-ref">Claim credits</button></div>' +
        '<div id="wallet-ref-msg" class="ref-status"></div></div>';

    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">Credit Wallet</h2><p class="page-sub">' + esc(member.name) + '</p></div>' +
      '<section class="card balance-card"><div><div class="muted">Current balance</div><div class="balance-big">' + rec.balance + ' <span style="font-size:1rem;font-family:var(--font-sans)">credits</span></div></div>' +
      '<div class="recon"><div>' + rec.start + ' starting credits' + bonusPart + ' ' + signed(rec.parts.earning) + ' earned ' + signed(rec.parts.refund) + ' refunded ' + signed(rec.parts.booking) + ' booked</div>' +
      '<div>= <strong>' + rec.balance + '</strong> <span class="good">' + (rec.ok ? '\u2714 matches ledger' : '\u2718 mismatch') + '</span></div></div>' +
      '<button type="button" class="btn outline" data-action="export-csv">Export ledger (CSV)</button></section>' +
      '<section class="card wallet-ref-card">' +
      '<div><h3 style="font-size:1.02rem;margin-bottom:4px">Your referral code</h3>' +
      '<p class="muted" style="font-size:.86rem">Share with new peers: they get +5 credits and you earn +' + S.REFERRER_REWARD + ' credits when they join.</p>' +
      '<div class="ref-code-pill"><strong class="mono">' + esc(refCode) + '</strong>' +
      '<button type="button" class="btn soft small" data-action="copy-ref" data-code="' + esc(refCode) + '">Copy code</button></div></div>' +
      refBox + '</section>' +
      '<h3 class="section-title">Transaction ledger</h3>' +
      (entries.length ?
        '<div class="card table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th class="num">Amount</th><th>Session</th><th>Details</th></tr></thead><tbody>' + rows + '</tbody></table></div>' :
        emptyState('No transactions yet', 'Book a session from the Marketplace or teach one from the Mentor Desk and it will appear here.'));
  }

  function exportCsv() {
    const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const lines = ['Date,Type,Amount,Booking ID,Session,Details'];
    S.ledgerFor(ui.memberId).slice().reverse().forEach((e) => {
      lines.push([q(new Date(e.ts).toISOString()), q(e.type), e.amount, q(e.bookingId), q(e.title), q(e.description)].join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'skillswap-ledger-' + ui.memberId + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Ledger exported.', 'success');
  }

  /* ---------- My Sessions ---------- */

  function renderSessions() {
    const f = ui.sessionFilter;
    const opt = (v, label) => '<option value="' + v + '"' + (v === f ? ' selected' : '') + '>' + label + '</option>';
    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">My Sessions</h2>' +
      '<p class="page-sub" id="active-count"></p></div>' +
      '<div class="controls"><div class="field"><label for="f-status">Show</label><select id="f-status">' +
      opt('all', 'All sessions') + opt('Booked', 'Booked') + opt('Completed', 'Completed') + opt('Cancelled', 'Cancelled') + '</select></div></div>' +
      '<div id="session-list" class="stack"></div>';
    renderSessionList();
  }

  function sessionCard(b) {
    const prev = S.refundPreview(b.id);
    let actions = '';
    if (b.status === 'Booked') {
      const hint = prev.canCancel
        ? 'Cancel now for a ' + (prev.full ? 'full' : '50%') + ' refund of ' + prev.refund + ' credit' + (prev.refund === 1 ? '' : 's') + '.'
        : 'This session has started. Waiting for your mentor to mark it completed.';
      actions = '<div class="actions"><button type="button" class="btn danger small" data-action="cancel-open" data-id="' + b.id + '">Cancel booking</button><span class="muted" style="font-size:.85rem">' + hint + '</span></div>';
    } else if (b.status === 'Completed') {
      if (b.rating) actions = '<div>Your rating: <span class="stars">' + '\u2605'.repeat(b.rating) + '</span> (' + b.rating + '/5)</div>';
      else actions = '<div class="rate-row"><label for="rate-' + b.id + '" style="margin:0">Rate this session (once)</label>' +
        '<select id="rate-' + b.id + '"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Okay</option><option value="2">2 - Poor</option><option value="1">1 - Bad</option></select>' +
        '<button type="button" class="btn small" data-action="rate" data-id="' + b.id + '">Submit rating</button></div>';
    } else {
      const refunded = S.refundReceived(b.id);
      actions = '<div class="muted">Refunded ' + (refunded == null ? 0 : refunded) + ' of ' + b.cost + ' credits.</div>';
    }
    return '<article class="card session"><div class="session-top"><h3>' + esc(b.title) + '</h3>' + statusBadge(b.status) + '</div>' +
      '<dl class="kv"><div><dt>Booking ID</dt><dd class="mono">' + esc(b.id) + '</dd></div><div><dt>Mentor</dt><dd>' + esc(mentorName(b.mentorId)) + '</dd></div>' +
      '<div><dt>Time</dt><dd>' + esc(fmtRange(b.start, b.end)) + '</dd></div><div><dt>Credits</dt><dd>' + b.cost + '</dd></div></dl>' + actions + '</article>';
  }

  function renderSessionList() {
    const box = $('#session-list');
    if (!box) return;
    const all = S.bookingsForLearner(ui.memberId);
    const active = S.activeBookings(ui.memberId).length;
    const ac = $('#active-count');
    if (ac) ac.textContent = 'Active bookings: ' + active + ' of ' + S.MAX_ACTIVE + ' allowed.';
    const list = all.filter((b) => ui.sessionFilter === 'all' || b.status === ui.sessionFilter);
    box.innerHTML = list.length ? list.map(sessionCard).join('') :
      emptyState(all.length ? 'No sessions with this status' : 'No sessions yet', all.length ? 'Choose a different filter.' : 'Head to the Marketplace to book your first session.');
  }

  function openCancel(id) {
    const b = S.bookingById(id);
    const p = S.refundPreview(id);
    if (!b) return;
    if (!p.canCancel) {
      const r = S.cancel(ui.memberId, id);
      toast(r.ok ? 'Cancelled.' : r.error, r.ok ? 'success' : 'error');
      refresh();
      return;
    }
    openModal(modalHead('Cancel ' + b.id + '?') +
      '<p><strong>' + esc(b.title) + '</strong><br><span class="muted">' + esc(fmtRange(b.start, b.end)) + ' (starts in ' + fmtSpan(p.msUntilStart) + ')</span></p>' +
      '<p style="margin-top:10px">' + (p.full
        ? 'It starts at least 2 hours from now, so you get a <strong>full refund of ' + p.refund + ' credit' + (p.refund === 1 ? '' : 's') + '</strong>.'
        : 'It starts in less than 2 hours, so you get a <strong>50% refund of ' + p.refund + ' credit' + (p.refund === 1 ? '' : 's') + '</strong> (rounded down) out of ' + b.cost + '.') + '</p>' +
      '<div class="actions" style="margin-top:16px"><button type="button" class="btn danger" data-action="cancel-confirm" data-id="' + b.id + '">Yes, cancel booking</button>' +
      '<button type="button" class="btn ghost" data-action="close-modal">Keep session</button></div>');
  }

  function doCancel(id) {
    const r = S.cancel(ui.memberId, id);
    closeModal();
    if (!r.ok) toast(r.error, 'error');
    else toast('Cancelled ' + id + '. Refunded ' + r.data.refund + ' credit' + (r.data.refund === 1 ? '' : 's') + (r.data.full ? ' (full refund).' : ' (50%, rounded down).') + ' The slot is open again.', 'success');
    refresh();
  }

  function doRate(id) {
    const sel = $('#rate-' + id);
    const r = S.rate(ui.memberId, id, sel ? sel.value : 0);
    if (!r.ok) toast(r.error, 'error');
    else toast('Thanks! Rating saved. The offer average is now ' + r.data.average.toFixed(1) + '.', 'success');
    refresh();
  }

  /* ---------- Mentor Desk ---------- */

  function renderMentor() {
    const opt = (v, l) => '<option value="' + esc(v) + '">' + esc(l == null ? v : l) + '</option>';
    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">Mentor Desk</h2><p class="page-sub">Create offers, see who booked, and complete sessions to earn credits.</p></div>' +
      '<div class="two-col"><div>' +
      '<form id="offer-form" class="card stack" novalidate aria-label="Create a new offer"><h3>Create an offer</h3>' +
      '<div class="form-grid">' +
      '<div class="field wide"><label for="of-title">Title</label><input id="of-title" name="title" type="text" maxlength="60" placeholder="e.g. Intro to SQL" autocomplete="off"></div>' +
      '<div class="field"><label for="of-cat">Category</label><select id="of-cat" name="category"><option value="">Choose...</option>' + S.CATEGORIES.map((c) => opt(c)).join('') + '</select></div>' +
      '<div class="field"><label for="of-level">Level</label><select id="of-level" name="level"><option value="">Choose...</option>' + S.LEVELS.map((c) => opt(c)).join('') + '</select></div>' +
      '<div class="field"><label for="of-dur">Duration</label><select id="of-dur" name="duration">' + opt('30', '30 minutes') + opt('60', '60 minutes') + '</select></div>' +
      '<div class="field"><label for="of-cost">Credit cost (1-5)</label><input id="of-cost" name="cost" type="number" min="1" max="5" step="1" inputmode="numeric" placeholder="1-5"></div>' +
      '</div>' +
      '<div><label for="of-slot">Time slots (at least one)</label><div class="slot-add"><div class="field"><input id="of-slot" type="datetime-local" min="' + localInputValue(S.now()) + '"></div>' +
      '<button type="button" class="btn outline" data-action="add-slot">Add slot</button></div><div id="slot-chips" class="chips" aria-live="polite"></div></div>' +
      '<div id="offer-errors" role="alert"></div>' +
      '<button type="submit" class="btn">Publish offer</button></form>' +
      '</div>' +
      '<div><div id="mentor-bookings"></div><div id="mentor-offers"></div></div></div>';
    renderSlotChips();
    renderMentorLists();
  }

  function renderSlotChips() {
    const el = $('#slot-chips');
    if (!el) return;
    const sorted = ui.draftSlots.slice().sort((a, b) => a - b);
    el.innerHTML = sorted.length ? sorted.map((ts) =>
      '<span class="chip">' + esc(fmtDT(ts)) + '<button type="button" data-action="remove-slot" data-ts="' + ts + '" aria-label="Remove slot ' + esc(fmtDT(ts)) + '">\u00d7</button></span>'
    ).join('') : '<span class="hint">No slots added yet.</span>';
  }

  function renderMentorLists() {
    const t = S.now();
    const bookings = S.bookingsForMentor(ui.memberId);
    const bEl = $('#mentor-bookings');
    if (!bEl) return;
    const rows = bookings.map((b) => {
      const learner = (S.memberById(b.learnerId) || {}).name;
      let action;
      if (b.status === 'Completed') action = '<span class="badge ok">Done</span>';
      else action = '<button type="button" class="btn small" data-action="complete" data-id="' + b.id + '">Mark Completed</button>';
      const started = b.start <= t;
      return '<article class="card session"><div class="session-top"><h3>' + esc(b.title) + '</h3>' + statusBadge(b.status) + '</div>' +
        '<dl class="kv"><div><dt>Booking ID</dt><dd class="mono">' + esc(b.id) + '</dd></div><div><dt>Learner</dt><dd>' + esc(learner) + '</dd></div>' +
        '<div><dt>Starts</dt><dd>' + esc(fmtRange(b.start, b.end)) + '</dd></div><div><dt>You earn</dt><dd>' + b.cost + ' cr</dd></div></dl>' +
        '<div class="actions">' + action + (b.status === 'Booked' ? '<span class="muted" style="font-size:.85rem">' + (started ? 'Started. Ready to complete.' : 'Starts in ' + fmtSpan(b.start - t) + '.') + '</span>' : '') + '</div></article>';
    }).join('');
    bEl.innerHTML = '<h3 class="section-title" style="margin-top:0">Bookings on your offers (by start time)</h3>' +
      (bookings.length ? '<div class="stack">' + rows + '</div>' : emptyState('No bookings yet', 'When a learner books one of your slots, it shows up here.'));

    const offers = S.getState().offers.filter((o) => o.mentorId === ui.memberId);
    $('#mentor-offers').innerHTML = '<h3 class="section-title">Your offers</h3>' + (offers.length ?
      '<div class="card table-wrap"><table><thead><tr><th>Offer</th><th>Level</th><th class="num">Cost</th><th class="num">Open slots</th><th>Rating</th></tr></thead><tbody>' +
      offers.map((o) => '<tr><td>' + esc(o.title) + '<br><span class="muted">' + esc(o.category) + ' &middot; ' + o.duration + ' min</span></td><td>' + esc(o.level) + '</td><td class="num">' + o.cost + ' cr</td>' +
        '<td class="num">' + S.openSlots(o).length + ' / ' + o.slots.length + '</td><td>' + ratingHtml(o) + '</td></tr>').join('') + '</tbody></table></div>' :
      emptyState('You have no offers yet', 'Use the form to publish your first skill.'));
  }

  function addSlot() {
    const input = $('#of-slot');
    const err = $('#offer-errors');
    if (!input || !input.value) {
      err.innerHTML = '<div class="errors">Pick a date and time first, then press Add slot.</div>';
      return;
    }
    const ts = new Date(input.value).getTime();
    if (!Number.isFinite(ts)) { err.innerHTML = '<div class="errors">That date and time is not valid.</div>'; return; }
    if (ts <= S.now()) { err.innerHTML = '<div class="errors">Time slots must be in the future.</div>'; return; }
    if (ui.draftSlots.includes(ts)) { err.innerHTML = '<div class="errors">You already added that time slot.</div>'; return; }
    ui.draftSlots.push(ts);
    err.innerHTML = '';
    input.value = '';
    renderSlotChips();
  }

  function submitOffer(form) {
    const fd = new FormData(form);
    const r = S.createOffer(ui.memberId, {
      title: fd.get('title'),
      category: fd.get('category'),
      level: fd.get('level'),
      duration: fd.get('duration'),
      cost: fd.get('cost'),
      slots: ui.draftSlots.slice()
    });
    const err = $('#offer-errors');
    if (!r.ok) {
      err.innerHTML = '<div class="errors"><strong>Please fix the following:</strong><ul>' + r.errors.map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
      toast('Offer not created. ' + r.errors.length + ' problem' + (r.errors.length === 1 ? '' : 's') + ' to fix.', 'error');
      return;
    }
    ui.draftSlots = [];
    toast('Offer "' + r.data.offer.title + '" published with ' + plural(r.data.offer.slots.length, 'slot') + '.', 'success');
    render();
  }

  function doComplete(id) {
    const r = S.complete(ui.memberId, id);
    if (!r.ok) toast(r.error, 'error');
    else toast('Completed ' + id + '. You earned ' + r.data.earned + ' credit' + (r.data.earned === 1 ? '' : 's') + '.', 'success');
    refresh();
  }

  /* ---------- Calendar ---------- */

  function renderCalendar() {
    const learnerItems = S.bookingsForLearner(ui.memberId).map((b) => ({ b, role: 'Learning' }));
    const mentorItems = S.bookingsForMentor(ui.memberId).map((b) => ({ b, role: 'Teaching' }));
    const all = learnerItems.concat(mentorItems)
      .filter((x) => x.b.status !== 'Cancelled')
      .sort((a, b) => a.b.start - b.b.start);

    const groups = new Map();
    all.forEach((item) => {
      const label = dayLabel(item.b.start);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    });

    const t = S.now();
    let body = '';
    if (!all.length) {
      body = emptyState('Your schedule is clear', 'Book a session in the Marketplace or accept bookings on your Mentor Desk to see them here.');
    } else {
      groups.forEach((items, label) => {
        body += '<section class="cal-day"><h3 class="cal-day-head">' + esc(label) + '</h3><div class="stack">' +
          items.map(({ b, role }) => {
            const partner = role === 'Learning' ? 'with ' + mentorName(b.mentorId) : 'Learner: ' + mentorName(b.learnerId);
            let act = '';
            if (b.status === 'Booked' && role === 'Teaching' && b.start <= t) {
              act = '<button type="button" class="btn small" data-action="complete" data-id="' + b.id + '">Mark Completed</button>';
            } else if (b.status === 'Booked' && role === 'Learning' && S.refundPreview(b.id).canCancel) {
              act = '<button type="button" class="btn outline small" data-action="cancel-open" data-id="' + b.id + '">Cancel</button>';
            }
            return '<article class="card cal-item">' +
              '<div class="cal-time">' + esc(fmtTime(b.start)) + ' &ndash; ' + esc(fmtTime(b.end)) + '</div>' +
              '<div class="cal-main"><strong>' + esc(b.title) + '</strong><span class="muted" style="font-size:.86rem">' + esc(partner) + ' &middot; ' + b.cost + ' cr</span></div>' +
              '<div class="badges"><span class="badge ' + (role === 'Teaching' ? 'cat' : '') + '">' + role + '</span>' + statusBadge(b.status) + '</div>' +
              act + '</article>';
          }).join('') + '</div></section>';
      });
    }

    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">Calendar</h2>' +
      '<p class="page-sub">Upcoming and completed sessions across learning and teaching.</p></div>' + body;
  }

  /* ---------- Leaderboard ---------- */

  function renderLeaderboard() {
    const st = S.getState();
    const lb = S.leaderboard();
    const completedTotal = st.bookings.filter((b) => b.status === 'Completed').length;
    const activeOffers = st.offers.filter((o) => S.openSlots(o).length > 0).length;
    const totalCredits = st.members.reduce((acc, m) => acc + S.balance(m.id), 0);

    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">Leaderboard</h2>' +
      '<p class="page-sub">Top peer mentors ranked by sessions completed and time credits earned.</p></div>' +
      '<div class="stats-row">' +
      '<div class="card stat-card"><span class="muted" style="font-size:.84rem">Completed sessions</span><div class="stat-num">' + completedTotal + '</div></div>' +
      '<div class="card stat-card"><span class="muted" style="font-size:.84rem">Offers with open slots</span><div class="stat-num">' + activeOffers + '</div></div>' +
      '<div class="card stat-card"><span class="muted" style="font-size:.84rem">Member wallet credits</span><div class="stat-num">' + totalCredits + '</div></div>' +
      '</div>' +
      '<div class="card table-wrap"><table><thead><tr><th>Rank</th><th>Mentor</th><th class="num">Sessions Completed</th><th class="num">Credits Earned</th></tr></thead><tbody>' +
      lb.map((r, i) =>
        '<tr><td class="rank">#' + (i + 1) + '</td><td>' + esc(r.name) + (r.memberId === ui.memberId ? ' <span class="badge cat">You</span>' : '') + '</td>' +
        '<td class="num">' + r.completed + '</td><td class="num amt-pos">+' + r.earned + ' cr</td></tr>'
      ).join('') +
      '</tbody></table></div>';
  }

  /* ---------- Login & New User Onboarding ---------- */

  function decodeJwtPayload(token) {
    try {
      const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(atob(part).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      return JSON.parse(json);
    } catch (e) {
      return null;
    }
  }

  function applyGoogleProfile(name, email) {
    const cleanEmail = String(email || '').trim();
    const cleanName = String(name || '').trim() || cleanEmail.split('@')[0];
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setModalMsg('Please enter a valid Google email address.');
      return;
    }
    const existing = S.memberByEmail(cleanEmail);
    closeModal();
    if (existing) {
      ui.memberId = existing.id;
      lsSet(MEMBER_KEY, ui.memberId);
      ui.draftSlots = [];
      toast('Signed in with Google as ' + existing.name + '.', 'success');
      go('market');
      return;
    }
    ui.authMode = 'register';
    ui.reg.name = cleanName;
    ui.reg.email = cleanEmail;
    ui.reg.authProvider = 'google';
    renderLogin();
    toast('Google connected (' + cleanEmail + '). Pick your skills and optional referral code to finish!', 'info');
  }

  function openGooglePickerModal() {
    const presets = [
      { name: 'Ananya Verma', email: 'ananya.verma@gmail.com', hint: 'New Google user' },
      { name: 'Aarav Nair', email: 'aarav.nair@gmail.com', hint: 'Existing member' },
      { name: 'Meera Iyer', email: 'meera.iyer@gmail.com', hint: 'Existing member' }
    ];
    openModal(
      modalHead('Continue with Google') +
      '<p class="muted" style="font-size:.88rem">Choose a Google account to sign in or prefill your new SkillSwap profile.</p>' +
      '<div id="modal-msg" class="inline-msg" role="alert"></div>' +
      '<div class="google-account-list">' +
      presets.map((p) => {
        const existing = S.memberByEmail(p.email);
        const label = existing ? 'Existing member (' + S.balance(existing.id) + ' cr)' : p.hint;
        return '<button type="button" class="google-account-row" data-action="google-pick" data-name="' + esc(p.name) + '" data-email="' + esc(p.email) + '">' +
          '<span class="google-avatar" aria-hidden="true">' + esc(p.name.charAt(0)) + '</span>' +
          '<span class="google-account-info"><strong>' + esc(p.name) + '</strong><span>' + esc(p.email) + ' &middot; ' + esc(label) + '</span></span>' +
          '<span class="badge">Continue</span></button>';
      }).join('') +
      '</div>' +
      '<form id="google-custom-form" class="stack" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)" novalidate>' +
      '<div style="font-size:.84rem;font-weight:600">Or use another Google account</div>' +
      '<div class="form-grid">' +
      '<div class="field"><label for="g-name">Full name</label><input id="g-name" type="text" placeholder="e.g. Rohan Sharma"></div>' +
      '<div class="field"><label for="g-email">Google email</label><input id="g-email" type="email" placeholder="you@gmail.com"></div>' +
      '</div>' +
      '<button type="submit" class="btn small">Continue with this Google account</button>' +
      '</form>' +
      '<p class="muted" style="font-size:.76rem;margin-top:12px">Running in local demo mode. To enable live Google OAuth, add your <span class="mono">googleClientId</span> in <span class="mono">config.js</span>.</p>'
    );
  }

  function startGoogleSignIn() {
    const cid = CFG.googleClientId && String(CFG.googleClientId).trim();
    if (cid && window.google && window.google.accounts && window.google.accounts.id) {
      window.google.accounts.id.initialize({
        client_id: cid,
        callback: (resp) => {
          const payload = decodeJwtPayload(resp && resp.credential);
          if (payload && payload.email) applyGoogleProfile(payload.name, payload.email);
          else toast('Could not verify Google sign-in response.', 'error');
        }
      });
      window.google.accounts.id.prompt((notification) => {
        if (notification && (notification.isNotDisplayed() || notification.isSkippedMoment())) {
          openGooglePickerModal();
        }
      });
      return;
    }
    openGooglePickerModal();
  }

  function renderSkillPills(listKey, selected) {
    return S.CATEGORIES.map((c) => {
      const on = selected.includes(c);
      return '<button type="button" class="skill-toggle' + (on ? ' selected' : '') + '" data-action="toggle-skill" data-list="' + listKey + '" data-cat="' + esc(c) + '" aria-pressed="' + on + '">' + esc(c) + '</button>';
    }).join('');
  }

  function updateRefPreview() {
    const el = $('#ref-preview');
    const totalEl = $('#reg-credit-total');
    if (!el) return;
    const raw = (ui.reg.referralCode || '').trim();
    if (!raw) {
      el.className = 'ref-status muted';
      el.textContent = 'Optional: apply a referral code to start with extra free credits.';
      if (totalEl) totalEl.textContent = S.START_CREDITS + ' starting credits';
      return;
    }
    const vr = S.validateReferral(raw);
    if (vr.ok) {
      el.className = 'ref-status ok';
      el.textContent = '\u2714 ' + vr.data.label;
      if (totalEl) totalEl.textContent = S.START_CREDITS + ' + ' + vr.data.bonus + ' bonus = ' + (S.START_CREDITS + vr.data.bonus) + ' credits';
    } else {
      el.className = 'ref-status err';
      el.textContent = vr.error;
      if (totalEl) totalEl.textContent = S.START_CREDITS + ' starting credits';
    }
  }

  function renderLogin() {
    const st = S.getState();
    const isReg = ui.authMode !== 'signin';
    const r = ui.reg;

    const googleBanner = (r.authProvider === 'google' && r.email)
      ? '<div class="google-connected-banner">' +
        '<span>' + GOOGLE_ICON + ' Connected with Google (<strong>' + esc(r.email) + '</strong>) &check;</span>' +
        '<button type="button" class="btn outline small" data-action="disconnect-google">Change</button>' +
        '</div>'
      : '';

    const regForm =
      googleBanner +
      '<form id="register-form" class="stack" novalidate>' +
      '<div><div class="form-section-label">1. Basic details</div>' +
      '<div class="form-grid">' +
      '<div class="field"><label for="reg-name">Full name</label><input id="reg-name" type="text" maxlength="40" placeholder="e.g. Ananya Verma" value="' + esc(r.name) + '" autocomplete="name"></div>' +
      '<div class="field"><label for="reg-email">Email address</label><input id="reg-email" type="email" placeholder="e.g. ananya@college.edu" value="' + esc(r.email) + '" autocomplete="email"' + (r.authProvider === 'google' ? ' readonly' : '') + '></div>' +
      '<div class="field"><label for="reg-roll">Roll No (optional)</label><input id="reg-roll" type="text" maxlength="24" placeholder="e.g. ' + esc(CFG.rollNo) + '" value="' + esc(r.rollNo) + '"></div>' +
      '<div class="field"><label for="reg-bio">Short bio (optional)</label><input id="reg-bio" type="text" maxlength="140" placeholder="e.g. CS student &amp; guitar learner" value="' + esc(r.bio) + '"></div>' +
      '</div></div>' +
      '<div><div class="form-section-label">2. Skills you know (can teach)</div>' +
      '<div class="skill-picker" id="known-pills" role="group" aria-label="Skills you know">' + renderSkillPills('known', r.skillsKnown) + '</div>' +
      '<div class="field"><label for="reg-known-note" class="sr-only">Specific skills you know</label>' +
      '<input id="reg-known-note" type="text" maxlength="80" placeholder="Specific topics (e.g. Python, SQL, Acoustic Guitar)" value="' + esc(r.skillsKnownNote) + '"></div></div>' +
      '<div><div class="form-section-label">3. Skills you want to learn</div>' +
      '<div class="skill-picker" id="learn-pills" role="group" aria-label="Skills you want to learn">' + renderSkillPills('learn', r.skillsToLearn) + '</div>' +
      '<div class="field"><label for="reg-learn-note" class="sr-only">Specific skills you want to learn</label>' +
      '<input id="reg-learn-note" type="text" maxlength="80" placeholder="Topics you want to learn (e.g. Figma UI, Conversational Spanish)" value="' + esc(r.skillsToLearnNote) + '"></div></div>' +
      '<div class="referral-box">' +
      '<div class="form-section-label" style="margin-bottom:4px">4. Referral code &mdash; get free credits</div>' +
      '<p class="muted" style="font-size:.84rem;margin-bottom:10px">Starting balance: <strong id="reg-credit-total">' + S.START_CREDITS + ' starting credits</strong></p>' +
      '<div class="referral-row">' +
      '<input id="reg-ref" type="text" maxlength="20" placeholder="Enter referral code (e.g. SWAP5)" value="' + esc(r.referralCode) + '" autocomplete="off">' +
      '</div>' +
      '<div id="ref-preview" class="ref-status muted"></div>' +
      '<div class="ref-chips"><span class="muted" style="font-size:.78rem">Try a code:</span>' +
      '<button type="button" class="ref-chip-btn" data-action="pick-ref" data-code="SWAP5">SWAP5 (+5 cr)</button>' +
      '<button type="button" class="ref-chip-btn" data-action="pick-ref" data-code="WELCOME3">WELCOME3 (+3 cr)</button>' +
      '<button type="button" class="ref-chip-btn" data-action="pick-ref" data-code="REF-M1">REF-M1 (+5 cr)</button>' +
      '</div></div>' +
      '<div id="auth-errors" role="alert"></div>' +
      '<button type="submit" class="btn">Create Account &amp; Start Swapping</button>' +
      '</form>';

    const signInForm =
      '<form id="signin-form" class="stack" novalidate>' +
      '<div class="field"><label for="signin-member">Choose your account</label>' +
      '<select id="signin-member">' + st.members.map((m) =>
        '<option value="' + m.id + '"' + (m.id === ui.memberId ? ' selected' : '') + '>' + esc(m.name) + (m.email ? ' (' + esc(m.email) + ')' : '') + ' &mdash; ' + S.balance(m.id) + ' cr</option>'
      ).join('') + '</select></div>' +
      '<p class="muted" style="font-size:.86rem">New to SkillSwap? Switch to <strong>New User Registration</strong> above to create a profile and redeem a referral code.</p>' +
      '<button type="submit" class="btn">Sign In &amp; Open Marketplace</button>' +
      '</form>';

    $('#view').innerHTML =
      '<div class="page-head"><h2 class="page-title">' + (isReg ? 'Create your SkillSwap account' : 'Sign in to SkillSwap') + '</h2>' +
      '<p class="page-sub">Join the peer time-credit community, personalize your skill interests, and claim referral credits.</p></div>' +
      '<div class="auth-layout">' +
      '<section class="card">' +
      '<div class="auth-tabs" role="tablist">' +
      '<button type="button" class="auth-tab' + (isReg ? ' active' : '') + '" data-action="auth-tab" data-mode="register" role="tab" aria-selected="' + isReg + '">New User Registration</button>' +
      '<button type="button" class="auth-tab' + (!isReg ? ' active' : '') + '" data-action="auth-tab" data-mode="signin" role="tab" aria-selected="' + (!isReg) + '">Existing Member Sign In</button>' +
      '</div>' +
      '<button type="button" class="google-btn" data-action="google-signin">' + GOOGLE_ICON + '<span>Continue with Google</span></button>' +
      '<div class="auth-divider"><span>or</span></div>' +
      (isReg ? regForm : signInForm) +
      '</section>' +
      '<aside class="auth-aside">' +
      '<div class="card">' +
      '<h3 style="font-size:1.06rem">How credits &amp; referrals work</h3>' +
      '<ul class="perk-list">' +
      '<li><span class="perk-dot">1</span><span>Every new member starts with <strong>' + S.START_CREDITS + ' free time credits</strong> to book peer sessions right away.</span></li>' +
      '<li><span class="perk-dot">2</span><span>Enter a referral code at signup to unlock up to <strong>+5 extra bonus credits</strong> immediately.</span></li>' +
      '<li><span class="perk-dot">3</span><span>Your <strong>skills you want to learn</strong> tailor your Marketplace recommendations from day one.</span></li>' +
      '<li><span class="perk-dot">4</span><span>Once registered, you get your own referral code (e.g. <span class="mono">REF-M6</span>) and earn <strong>+' + S.REFERRER_REWARD + ' credits</strong> for each peer who joins.</span></li>' +
      '</ul></div>' +
      '<div class="card">' +
      '<h3 style="font-size:1.02rem;margin-bottom:4px">Currently viewing as</h3>' +
      '<p class="muted" style="font-size:.88rem"><strong>' + esc(mentorName(ui.memberId)) + '</strong> &middot; ' + S.balance(ui.memberId) + ' credits</p>' +
      '<button type="button" class="btn outline small" style="margin-top:12px" data-action="nav" data-view="market">Back to Marketplace</button>' +
      '</div></aside></div>';

    if (isReg) updateRefPreview();
  }

  function submitRegister() {
    const res = S.registerMember({
      name: ui.reg.name,
      email: ui.reg.email,
      rollNo: ui.reg.rollNo,
      bio: ui.reg.bio,
      skillsKnown: ui.reg.skillsKnown.slice(),
      skillsKnownNote: ui.reg.skillsKnownNote,
      skillsToLearn: ui.reg.skillsToLearn.slice(),
      skillsToLearnNote: ui.reg.skillsToLearnNote,
      referralCode: ui.reg.referralCode,
      authProvider: ui.reg.authProvider
    });
    const err = $('#auth-errors');
    if (!res.ok) {
      if (err) err.innerHTML = '<div class="errors"><strong>Please check the following:</strong><ul>' + res.errors.map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
      toast('Could not create account. Please review the form.', 'error');
      return;
    }
    ui.memberId = res.data.member.id;
    lsSet(MEMBER_KEY, ui.memberId);
    ui.draftSlots = [];
    ui.reg = { name: '', email: '', rollNo: '', bio: '', skillsKnown: [], skillsKnownNote: '', skillsToLearn: [], skillsToLearnNote: '', referralCode: '', authProvider: 'local' };
    const bonusMsg = res.data.bonus ? ' (+' + res.data.bonus + ' referral bonus)' : '';
    toast('Welcome, ' + res.data.member.name + '! Signed in with ' + res.data.balance + ' credits' + bonusMsg + '.', 'success');
    go('market');
  }

  function submitSignIn() {
    const sel = $('#signin-member');
    if (!sel || !S.memberById(sel.value)) return;
    ui.memberId = sel.value;
    lsSet(MEMBER_KEY, ui.memberId);
    ui.draftSlots = [];
    toast('Signed in as ' + mentorName(ui.memberId) + '.', 'success');
    go('market');
  }

  function redeemWalletReferral() {
    const input = $('#wallet-ref-input');
    const msg = $('#wallet-ref-msg');
    if (!input) return;
    const r = S.redeemReferral(ui.memberId, input.value);
    if (!r.ok) {
      if (msg) { msg.className = 'ref-status err'; msg.textContent = r.error; }
      toast(r.error, 'error');
      return;
    }
    toast('Referral code ' + r.data.code + ' applied! +' + r.data.bonus + ' credits added.', 'success');
    refresh();
  }

  function copyReferralCode(code) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(
        () => toast('Copied referral code ' + code + '.', 'success'),
        () => toast('Your referral code is ' + code + '.', 'info')
      );
    } else {
      toast('Your referral code is ' + code + '.', 'info');
    }
  }

  /* ---------- theme & reset ---------- */

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = $('#theme-btn');
    if (btn) {
      btn.innerHTML = theme === 'dark' ? SUN_ICON : MOON_ICON;
      btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btn.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    }
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    lsSet(THEME_KEY, next);
    applyTheme(next);
  }

  function resetDemo() {
    if (!window.confirm('Reset all demo data? Bookings, ledgers, ratings and new offers will be restored to the starting data.')) return;
    S.reset();
    if (!S.memberById(ui.memberId)) {
      ui.memberId = S.getState().members[0].id;
      lsSet(MEMBER_KEY, ui.memberId);
    }
    ui.draftSlots = [];
    closeModal();
    render();
    toast('Demo data reset to the starting state.', 'success');
  }

  /* ---------- events ---------- */

  document.addEventListener('click', (e) => {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) { closeModal(); return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const d = t.dataset;
    switch (d.action) {
      case 'nav': go(d.view); break;
      case 'auth-tab': ui.authMode = d.mode; renderLogin(); break;
      case 'google-signin': startGoogleSignIn(); break;
      case 'google-pick': applyGoogleProfile(d.name, d.email); break;
      case 'disconnect-google': ui.reg.authProvider = 'local'; ui.reg.email = ''; renderLogin(); break;
      case 'toggle-skill': {
        const arr = d.list === 'known' ? ui.reg.skillsKnown : ui.reg.skillsToLearn;
        const idx = arr.indexOf(d.cat);
        if (idx >= 0) arr.splice(idx, 1);
        else arr.push(d.cat);
        t.classList.toggle('selected', idx < 0);
        t.setAttribute('aria-pressed', String(idx < 0));
        break;
      }
      case 'pick-ref': {
        ui.reg.referralCode = d.code;
        const inp = $('#reg-ref');
        if (inp) inp.value = d.code;
        updateRefPreview();
        break;
      }
      case 'redeem-ref': redeemWalletReferral(); break;
      case 'copy-ref': copyReferralCode(d.code); break;
      case 'filter-cat': ui.filters.cat = d.cat; renderCatPills(); renderResults(); break;
      case 'book-open': openBook(d.offer); break;
      case 'book-slot': doBook(d.offer, d.slot); break;
      case 'close-modal': closeModal(); break;
      case 'goto-sessions': closeModal(); go('sessions'); break;
      case 'cancel-open': openCancel(d.id); break;
      case 'cancel-confirm': doCancel(d.id); break;
      case 'complete': doComplete(d.id); break;
      case 'rate': doRate(d.id); break;
      case 'add-slot': addSlot(); break;
      case 'remove-slot': ui.draftSlots = ui.draftSlots.filter((x) => String(x) !== d.ts); renderSlotChips(); break;
      case 'clear-filters': ui.filters = { q: '', cat: 'all', level: 'all', sort: 'default' }; renderMarket(); break;
      case 'reset-demo': resetDemo(); break;
      case 'export-csv': exportCsv(); break;
      case 'toggle-theme': toggleTheme(); break;
      default: break;
    }
  });

  document.addEventListener('input', (e) => {
    const id = e.target.id;
    if (id === 'f-q') { ui.filters.q = e.target.value; renderResults(); }
    else if (id === 'reg-name') ui.reg.name = e.target.value;
    else if (id === 'reg-email') ui.reg.email = e.target.value;
    else if (id === 'reg-roll') ui.reg.rollNo = e.target.value;
    else if (id === 'reg-bio') ui.reg.bio = e.target.value;
    else if (id === 'reg-known-note') ui.reg.skillsKnownNote = e.target.value;
    else if (id === 'reg-learn-note') ui.reg.skillsToLearnNote = e.target.value;
    else if (id === 'reg-ref') { ui.reg.referralCode = e.target.value; updateRefPreview(); }
  });

  document.addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'member-select') {
      ui.memberId = e.target.value;
      lsSet(MEMBER_KEY, ui.memberId);
      ui.draftSlots = [];
      closeModal();
      render();
      toast('Now acting as ' + mentorName(ui.memberId) + '.', 'info');
    } else if (id === 'f-level') { ui.filters.level = e.target.value; renderResults(); }
    else if (id === 'f-sort') { ui.filters.sort = e.target.value; renderResults(); }
    else if (id === 'f-status') { ui.sessionFilter = e.target.value; renderSessionList(); }
  });

  document.addEventListener('submit', (e) => {
    if (e.target.id === 'offer-form') { e.preventDefault(); submitOffer(e.target); }
    else if (e.target.id === 'register-form') { e.preventDefault(); submitRegister(); }
    else if (e.target.id === 'signin-form') { e.preventDefault(); submitSignIn(); }
    else if (e.target.id === 'google-custom-form') {
      e.preventDefault();
      const gn = $('#g-name');
      const ge = $('#g-email');
      applyGoogleProfile(gn ? gn.value : '', ge ? ge.value : '');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOpen()) closeModal();
  });

  /* ---------- start ---------- */

  S.init();
  const saved = lsGet(MEMBER_KEY);
  ui.memberId = S.getState().members.some((m) => m.id === saved) ? saved : S.getState().members[0].id;
  const savedTheme = lsGet(THEME_KEY);
  applyTheme(savedTheme || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  render();

  // keep "open slots", past/future checks and countdowns fresh without disturbing typing
  setInterval(() => {
    const a = document.activeElement;
    const typing = a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName);
    if (!modalOpen() && !typing) refresh();
  }, 60000);
})();
