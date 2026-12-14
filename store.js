/* SkillSwap - business rules (single source of truth).
 *
 * Every rule (book, cancel, complete, rate, create offer) lives in this file.
 * The UI only calls these functions and renders what they return:
 *   { ok: true, data }  or  { ok: false, error, errors }
 *
 * A member's balance is NEVER stored. It is always computed as
 *   START_CREDITS + sum(ledger entries of that member)
 * so the wallet and the ledger can never disagree.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'skillswap.state.v1';
  const START_CREDITS = 10;
  const MAX_ACTIVE = 3;
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const FULL_REFUND_WINDOW = 2 * HOUR;
  const CATEGORIES = ['Programming', 'Languages', 'Music', 'Design', 'Academics', 'Wellness'];
  const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
  const DURATIONS = [30, 60];
  const REFERRER_REWARD = 2;
  const REFERRAL_CODES = {
    SWAP5: { bonus: 5, label: 'Welcome Promo (+5 credits)' },
    WELCOME3: { bonus: 3, label: 'Starter Promo (+3 credits)' },
    SKILLUP5: { bonus: 5, label: 'Peer Invite (+5 credits)' }
  };

  let clock = () => Date.now();
  let storage = null;
  let state = null;

  /* ---------- infrastructure ---------- */

  function memoryStorage() {
    const m = {};
    return {
      getItem: (k) => (k in m ? m[k] : null),
      setItem: (k, v) => { m[k] = String(v); },
      removeItem: (k) => { delete m[k]; }
    };
  }

  function pickStorage() {
    try {
      if (typeof localStorage !== 'undefined') {
        const probe = '__skillswap_probe__';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (e) { /* fall through to memory */ }
    return memoryStorage();
  }

  const ok = (data) => ({ ok: true, data });
  const fail = (error, errors) => ({ ok: false, error, errors: errors || [error] });

  function persist() {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  function validShape(s) {
    return !!s && s.version === 1 &&
      Array.isArray(s.members) && Array.isArray(s.offers) &&
      Array.isArray(s.bookings) && Array.isArray(s.ledger) &&
      s.seq && typeof s.seq.booking === 'number';
  }

  function load() {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (validShape(s)) return s;
      }
    } catch (e) { /* corrupt data -> reseed */ }
    return null;
  }

  function init() {
    if (!storage) storage = pickStorage();
    state = load() || seedState();
    persist();
    return state;
  }

  function ensure() {
    if (!state) init();
    return state;
  }

  function reset() {
    if (!storage) storage = pickStorage();
    state = seedState();
    persist();
    return ok(state);
  }

  /* ---------- low-level mutations (used by seed AND real actions) ---------- */

  function addLedger(s, memberId, type, amount, booking, description, ts) {
    const entry = {
      id: 'L-' + (s.seq.ledger++),
      memberId, type, amount,
      bookingId: booking.id,
      offerId: booking.offerId,
      title: booking.title,
      description, ts
    };
    s.ledger.push(entry);
    return entry;
  }

  function addBooking(s, offer, slot, learnerId, createdAt) {
    const id = 'BK-' + (s.seq.booking++);
    const b = {
      id,
      offerId: offer.id,
      slotId: slot.id,
      title: offer.title,
      learnerId,
      mentorId: offer.mentorId,
      start: slot.start,
      end: slot.start + offer.duration * MIN,
      cost: offer.cost,
      status: 'Booked',
      rating: null,
      createdAt
    };
    slot.bookedBy = learnerId;
    slot.bookingId = id;
    s.bookings.push(b);
    addLedger(s, learnerId, 'booking', -offer.cost, b, 'Booked "' + offer.title + '"', createdAt);
    return b;
  }

  function completeInternal(s, b, ts) {
    b.status = 'Completed';
    b.completedAt = ts;
    addLedger(s, b.mentorId, 'earning', b.cost, b, 'Earned from teaching "' + b.title + '"', ts);
  }

  /* ---------- seed data ---------- */

  function seedState() {
    const now = clock();
    const base = Math.ceil(now / (30 * MIN)) * (30 * MIN); // next half hour
    const at = (hours) => base + Math.round(hours * 2) * 30 * MIN;

    const members = [
      { id: 'm1', name: 'Aarav Nair', email: 'aarav.nair@gmail.com', bio: 'CS undergrad who loves chemistry and interview prep.' },
      { id: 'm2', name: 'Meera Iyer', email: 'meera.iyer@gmail.com', bio: 'Pianist and Python tutor.' },
      { id: 'm3', name: 'Rohan Das', email: 'rohan.das@gmail.com', bio: 'Front-end developer and maths nerd.' },
      { id: 'm4', name: 'Priya Menon', email: 'priya.menon@gmail.com', bio: 'Polyglot and UI designer.' },
      { id: 'm5', name: 'Kabir Singh', email: 'kabir.singh@gmail.com', bio: 'Guitarist, git wizard and illustrator.' }
    ];

    const s = {
      version: 1,
      members,
      offers: [],
      bookings: [],
      ledger: [],
      seq: { booking: 1001, ledger: 1, offer: 15, slot: 0, member: 5 }
    };

    const mk = (id, title, mentorId, category, level, duration, cost, ratings, hours, description) => ({
      id, title, mentorId, category, level, duration, cost,
      ratings: ratings.slice(),
      description,
      slots: hours.map((h, i) => ({ id: id + '-s' + (i + 1), start: at(h), bookedBy: null, bookingId: null }))
    });

    s.offers = [
      mk('o1', 'Python for Absolute Beginners', 'm2', 'Programming', 'Beginner', 60, 2, [5, 4, 5, 5], [-3, 26, 50, 98], 'Variables, loops and your first real script.'),
      mk('o2', 'React Hooks Deep Dive', 'm3', 'Programming', 'Advanced', 60, 5, [5, 5, 4], [30, 72, 120], 'useEffect, useMemo and custom hooks without the confusion.'),
      mk('o3', 'Conversational Spanish', 'm4', 'Languages', 'Beginner', 30, 1, [4, 4, 5], [5.5, 27.5, 76], 'Greetings, ordering food and small talk.'),
      mk('o4', 'French Pronunciation Clinic', 'm1', 'Languages', 'Intermediate', 30, 2, [4, 5], [-26, 52, 100], 'Fix the sounds that give learners away.'),
      mk('o5', 'Guitar Basics: First Chords', 'm5', 'Music', 'Beginner', 60, 3, [5, 5, 5, 4, 4], [1, 27, 75], 'Open chords and a strumming pattern for three songs.'),
      mk('o6', 'Piano Sight-Reading', 'm2', 'Music', 'Intermediate', 60, 4, [4, 5], [8, 33, 102], 'Read faster and stop counting lines on the staff.'),
      mk('o7', 'Figma UI Crash Course', 'm4', 'Design', 'Beginner', 60, 3, [5, 4, 4], [6, 55, 130], 'Frames, auto-layout and components in one hour.'),
      mk('o8', 'Logo Design with Illustrator', 'm5', 'Design', 'Intermediate', 60, 4, [], [29, 81], 'From sketch to a clean vector logo.'),
      mk('o9', 'Calculus: Limits & Derivatives', 'm3', 'Academics', 'Intermediate', 60, 3, [4, 4, 3], [-2, 34, 100], 'Intuition first, then the rules.'),
      mk('o10', 'Organic Chemistry Mechanisms', 'm1', 'Academics', 'Advanced', 60, 5, [5, 4], [31, 79], 'Arrow pushing that finally makes sense.'),
      mk('o11', 'Data Structures Interview Prep', 'm1', 'Programming', 'Advanced', 60, 4, [5, 5, 4, 5], [11, 57, 105], 'Trees, graphs and how to talk through them.'),
      mk('o12', 'Mindfulness & Study Focus', 'm2', 'Wellness', 'Beginner', 30, 1, [5, 4], [7, 32, 58], 'A 30-minute reset for exam season.'),
      mk('o13', 'Excel Formulas for Students', 'm3', 'Academics', 'Beginner', 30, 1, [4, 5, 4], [10, 35, 85], 'XLOOKUP, SUMIFS and pivot tables.'),
      mk('o14', 'Sketching Fundamentals', 'm4', 'Design', 'Beginner', 30, 2, [4], [12, 36, 60], 'Shapes, shading and perspective basics.'),
      mk('o15', 'Intro to Git & GitHub', 'm5', 'Programming', 'Beginner', 30, 2, [5, 5], [20], 'Commit, branch, merge, undo. (Single slot.)')
    ];

    const offer = (id) => s.offers.find((o) => o.id === id);

    // BK-1001: Aarav booked Meera's Python session, which already started -> mentor can complete it.
    addBooking(s, offer('o1'), offer('o1').slots[0], 'm1', at(-30));

    // BK-1002: Priya's session with Aarav is already Completed -> Priya can rate it once.
    const b2 = addBooking(s, offer('o4'), offer('o4').slots[0], 'm4', at(-50));
    completeInternal(s, b2, at(-25));

    // BK-1003: Rohan holds the only slot of "Intro to Git & GitHub" -> shows Fully Booked.
    addBooking(s, offer('o15'), offer('o15').slots[0], 'm3', at(-4));

    // BK-1004: Kabir booked Rohan's Calculus session, which already started.
    addBooking(s, offer('o9'), offer('o9').slots[0], 'm5', at(-20));

    return s;
  }

  /* ---------- queries ---------- */

  const now = () => clock();
  const memberById = (id) => ensure().members.find((m) => m.id === id) || null;
  const memberByEmail = (email) => {
    const clean = String(email == null ? '' : email).trim().toLowerCase();
    if (!clean) return null;
    return ensure().members.find((m) => m.email && m.email.toLowerCase() === clean) || null;
  };
  const offerById = (id) => ensure().offers.find((o) => o.id === id) || null;
  const bookingById = (id) => ensure().bookings.find((b) => b.id === id) || null;

  function ledgerFor(memberId) {
    return ensure().ledger
      .filter((e) => e.memberId === memberId)
      .sort((a, b) => (b.ts - a.ts) || (seqOf(b.id) - seqOf(a.id)));
  }
  const seqOf = (id) => parseInt(String(id).split('-')[1], 10) || 0;

  function balance(memberId) {
    return START_CREDITS + ensure().ledger
      .filter((e) => e.memberId === memberId)
      .reduce((sum, e) => sum + e.amount, 0);
  }

  function reconcile(memberId) {
    const parts = { booking: 0, refund: 0, earning: 0, bonus: 0 };
    ensure().ledger.filter((e) => e.memberId === memberId).forEach((e) => {
      if (parts[e.type] === undefined) parts[e.type] = 0;
      parts[e.type] += e.amount;
    });
    const total = START_CREDITS + parts.booking + parts.refund + parts.earning + parts.bonus;
    return { start: START_CREDITS, parts, balance: balance(memberId), ok: total === balance(memberId) };
  }

  function openSlots(offer) {
    const t = clock();
    return offer.slots.filter((sl) => !sl.bookedBy && sl.start > t);
  }

  function avgRating(offer) {
    if (!offer.ratings.length) return null;
    const sum = offer.ratings.reduce((a, b) => a + b, 0);
    return Math.round((sum / offer.ratings.length) * 10) / 10;
  }

  const activeBookings = (memberId) => ensure().bookings.filter((b) => b.learnerId === memberId && b.status === 'Booked');
  const bookingsForLearner = (memberId) => ensure().bookings.filter((b) => b.learnerId === memberId).sort((a, b) => a.start - b.start);
  const bookingsForMentor = (memberId) => ensure().bookings.filter((b) => b.mentorId === memberId).sort((a, b) => a.start - b.start);

  function refundFor(b, t) {
    return (b.start - t >= FULL_REFUND_WINDOW) ? b.cost : Math.floor(b.cost * 0.5);
  }

  function refundPreview(bookingId) {
    const b = bookingById(bookingId);
    if (!b) return null;
    const t = clock();
    const canCancel = b.status === 'Booked' && b.start > t;
    return {
      canCancel,
      full: b.start - t >= FULL_REFUND_WINDOW,
      refund: canCancel ? refundFor(b, t) : 0,
      msUntilStart: b.start - t
    };
  }

  function refundReceived(bookingId) {
    const e = ensure().ledger.find((x) => x.bookingId === bookingId && x.type === 'refund');
    return e ? e.amount : null;
  }

  function leaderboard() {
    const s = ensure();
    return s.members.map((m) => ({
      memberId: m.id,
      name: m.name,
      completed: s.bookings.filter((b) => b.mentorId === m.id && b.status === 'Completed').length,
      earned: s.ledger.filter((e) => e.memberId === m.id && e.type === 'earning').reduce((a, e) => a + e.amount, 0)
    })).sort((a, b) => (b.completed - a.completed) || (b.earned - a.earned) || a.name.localeCompare(b.name));
  }

  function recommendations(memberId, max) {
    const s = ensure();
    const member = memberById(memberId);
    const counts = {};
    s.bookings.filter((b) => b.learnerId === memberId && b.status !== 'Cancelled').forEach((b) => {
      const o = offerById(b.offerId);
      if (o) counts[o.category] = (counts[o.category] || 0) + 2;
    });
    if (member && Array.isArray(member.skillsToLearn)) {
      member.skillsToLearn.forEach((cat) => {
        if (CATEGORIES.includes(cat)) counts[cat] = (counts[cat] || 0) + 1;
      });
    }
    const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    if (!cats.length) return { categories: [], offers: [] };
    const offers = s.offers
      .filter((o) => cats.includes(o.category) && o.mentorId !== memberId && openSlots(o).length > 0)
      .sort((a, b) => (counts[b.category] - counts[a.category]) || ((avgRating(b) || 0) - (avgRating(a) || 0)))
      .slice(0, max || 3);
    return { categories: cats, offers };
  }

  /* ---------- actions ---------- */

  function book(memberId, offerId, slotId) {
    const s = ensure();
    const t = clock();
    const member = memberById(memberId);
    if (!member) return fail('Unknown member.');
    const offer = offerById(offerId);
    if (!offer) return fail('This offer no longer exists.');
    const slot = offer.slots.find((x) => x.id === slotId);
    if (!slot) return fail('Please choose a time slot.');

    if (offer.mentorId === memberId) return fail('You cannot book your own offer.');
    if (slot.start <= t) return fail('This slot is in the past and cannot be booked.');
    if (slot.bookedBy) return fail('This slot is no longer available. Someone has already booked it.');

    const active = activeBookings(memberId);
    if (active.length >= MAX_ACTIVE) {
      return fail('Booking limit reached: you already have ' + MAX_ACTIVE + ' active bookings. Complete or cancel one first.');
    }

    const end = slot.start + offer.duration * MIN;
    const clash = active.find((b) => slot.start < b.end && end > b.start);
    if (clash) {
      return fail('This overlaps with another session you have booked ("' + clash.title + '", ' + clash.id + ') at the same time.');
    }

    const bal = balance(memberId);
    if (bal < offer.cost) {
      return fail('Not enough credits. This session costs ' + offer.cost + ' but you have ' + bal + '.');
    }

    const b = addBooking(s, offer, slot, memberId, t);
    persist();
    return ok({ booking: b, balance: balance(memberId) });
  }

  function cancel(memberId, bookingId) {
    const s = ensure();
    const t = clock();
    const b = bookingById(bookingId);
    if (!b) return fail('Booking not found.');
    if (b.learnerId !== memberId) return fail('Only the learner who made this booking can cancel it.');
    if (b.status === 'Completed') return fail('Completed sessions cannot be cancelled.');
    if (b.status === 'Cancelled') return fail('This booking is already cancelled.');
    if (b.start <= t) return fail('This session has already started, so it can no longer be cancelled.');

    const full = b.start - t >= FULL_REFUND_WINDOW;
    const refund = refundFor(b, t);
    b.status = 'Cancelled';
    b.cancelledAt = t;

    const offer = offerById(b.offerId);
    const slot = offer && offer.slots.find((x) => x.id === b.slotId);
    if (slot && slot.bookingId === b.id) { slot.bookedBy = null; slot.bookingId = null; }

    addLedger(s, memberId, 'refund', refund, b,
      (full ? 'Full refund' : '50% refund (rounded down)') + ' for cancelling "' + b.title + '"', t);
    persist();
    return ok({ booking: b, refund, full, balance: balance(memberId) });
  }

  function complete(mentorId, bookingId) {
    const s = ensure();
    const t = clock();
    const b = bookingById(bookingId);
    if (!b) return fail('Booking not found.');
    if (b.mentorId !== mentorId) return fail('Only the mentor of this session can mark it as completed.');
    if (b.status === 'Cancelled') return fail('A cancelled session cannot be marked as completed.');
    if (b.status === 'Completed') return fail('This session is already completed.');
    if (t < b.start) return fail('This session has not started yet. You can mark it completed after it starts.');

    completeInternal(s, b, t);
    persist();
    return ok({ booking: b, earned: b.cost, balance: balance(mentorId) });
  }

  function rate(memberId, bookingId, value) {
    const b = bookingById(bookingId);
    if (!b) return fail('Booking not found.');
    if (b.learnerId !== memberId) return fail('Only the learner can rate this session.');
    if (b.status !== 'Completed') return fail('You can only rate a session after it is completed.');
    if (b.rating !== null && b.rating !== undefined) return fail('You have already rated this session. Only one rating is allowed.');
    const v = Number(value);
    if (!Number.isInteger(v) || v < 1 || v > 5) return fail('Rating must be a whole number from 1 to 5.');

    const offer = offerById(b.offerId);
    b.rating = v;
    if (offer) offer.ratings.push(v);
    persist();
    return ok({ booking: b, average: offer ? avgRating(offer) : v });
  }

  function createOffer(mentorId, input) {
    const s = ensure();
    const t = clock();
    const errors = [];
    if (!memberById(mentorId)) return fail('Unknown member.');
    input = input || {};

    const title = String(input.title == null ? '' : input.title).trim();
    if (!title) errors.push('Title is required.');
    else if (title.length < 3) errors.push('Title must be at least 3 characters.');
    else if (title.length > 60) errors.push('Title must be 60 characters or fewer.');

    if (!CATEGORIES.includes(input.category)) errors.push('Please choose a category.');
    if (!LEVELS.includes(input.level)) errors.push('Please choose a level (Beginner, Intermediate or Advanced).');

    const duration = Number(input.duration);
    if (!DURATIONS.includes(duration)) errors.push('Duration must be 30 or 60 minutes.');

    const costRaw = input.cost;
    const cost = Number(costRaw);
    if (costRaw === '' || costRaw == null || !Number.isInteger(cost) || cost < 1 || cost > 5) {
      errors.push('Credit cost must be a whole number from 1 to 5.');
    }

    const slots = Array.isArray(input.slots) ? input.slots.map(Number) : [];
    if (!slots.length) {
      errors.push('Add at least one time slot.');
    } else {
      if (slots.some((x) => !Number.isFinite(x))) errors.push('One or more time slots are invalid.');
      else {
        if (slots.some((x) => x <= t)) errors.push('Time slots must be in the future.');
        const sorted = slots.slice().sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i] === sorted[i - 1]) { errors.push('Duplicate time slots are not allowed.'); break; }
        }
        if (DURATIONS.includes(duration)) {
          for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] !== sorted[i - 1] && sorted[i] - sorted[i - 1] < duration * MIN) {
              errors.push('Time slots overlap: leave at least ' + duration + ' minutes between slots.');
              break;
            }
          }
        }
      }
    }

    if (errors.length) return fail(errors.join(' '), errors);

    const id = 'o' + (++s.seq.offer);
    const sorted = slots.slice().sort((a, b) => a - b);
    const offer = {
      id, title, mentorId,
      category: input.category,
      level: input.level,
      duration, cost,
      ratings: [],
      description: String(input.description || '').trim().slice(0, 140),
      slots: sorted.map((start, i) => ({ id: id + '-s' + (i + 1), start, bookedBy: null, bookingId: null }))
    };
    s.offers.push(offer);
    persist();
    return ok({ offer });
  }

  /* ---------- onboarding & referrals ---------- */

  function referralCode(memberId) {
    return memberId ? 'REF-' + String(memberId).toUpperCase() : '';
  }

  function validateReferral(rawCode, excludeMemberId) {
    const s = ensure();
    const code = String(rawCode == null ? '' : rawCode).trim().toUpperCase();
    if (!code) return fail('Enter a referral code.');
    if (REFERRAL_CODES[code]) {
      return ok({ code, bonus: REFERRAL_CODES[code].bonus, referrerId: null, label: REFERRAL_CODES[code].label });
    }
    const referrer = s.members.find((m) => referralCode(m.id) === code);
    if (referrer) {
      if (excludeMemberId && referrer.id === excludeMemberId) {
        return fail('You cannot use your own referral code.');
      }
      return ok({ code, bonus: 5, referrerId: referrer.id, label: 'Invited by ' + referrer.name + ' (+5 credits)' });
    }
    return fail('Invalid referral code. Try SWAP5, WELCOME3, or a peer code like REF-M1.');
  }

  function applyReferralBonus(s, member, refData, ts) {
    const refBooking = { id: 'REF-' + refData.code, offerId: null, title: 'Referral Bonus' };
    addLedger(s, member.id, 'bonus', refData.bonus, refBooking, 'Referral code ' + refData.code + ' applied', ts);
    member.referralCodeUsed = refData.code;
    member.referredBy = refData.referrerId || null;
    if (refData.referrerId) {
      addLedger(s, refData.referrerId, 'bonus', REFERRER_REWARD, refBooking, 'Peer referral reward for inviting ' + member.name, ts);
    }
  }

  function registerMember(input) {
    const s = ensure();
    const t = clock();
    const errors = [];
    input = input || {};

    const name = String(input.name == null ? '' : input.name).trim();
    if (!name) errors.push('Full name is required.');
    else if (name.length < 2) errors.push('Name must be at least 2 characters.');
    else if (name.length > 40) errors.push('Name must be 40 characters or fewer.');

    const email = String(input.email == null ? '' : input.email).trim();
    if (!email) errors.push('Email address is required.');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');
    else if (s.members.some((m) => m.email && m.email.toLowerCase() === email.toLowerCase())) {
      errors.push('An account with this email already exists. Please sign in instead.');
    }

    const rollNo = String(input.rollNo == null ? '' : input.rollNo).trim().slice(0, 24);
    const bio = String(input.bio == null ? '' : input.bio).trim().slice(0, 140);

    const skillsKnown = Array.isArray(input.skillsKnown)
      ? input.skillsKnown.filter((c) => CATEGORIES.includes(c))
      : [];
    const skillsKnownNote = String(input.skillsKnownNote == null ? '' : input.skillsKnownNote).trim().slice(0, 80);
    if (!skillsKnown.length && !skillsKnownNote) {
      errors.push('Select or enter at least one skill you know.');
    }

    const skillsToLearn = Array.isArray(input.skillsToLearn)
      ? input.skillsToLearn.filter((c) => CATEGORIES.includes(c))
      : [];
    const skillsToLearnNote = String(input.skillsToLearnNote == null ? '' : input.skillsToLearnNote).trim().slice(0, 80);
    if (!skillsToLearn.length && !skillsToLearnNote) {
      errors.push('Select or enter at least one skill you want to learn.');
    }

    const rawRef = String(input.referralCode == null ? '' : input.referralCode).trim();
    let refData = null;
    if (rawRef) {
      const vr = validateReferral(rawRef);
      if (!vr.ok) errors.push(vr.error);
      else refData = vr.data;
    }

    if (errors.length) return fail(errors.join(' '), errors);

    if (typeof s.seq.member !== 'number') s.seq.member = s.members.length;
    const id = 'm' + (++s.seq.member);
    const member = {
      id,
      name,
      email,
      rollNo,
      bio: bio || (skillsKnownNote ? 'Knows ' + skillsKnownNote : 'New SkillSwap member.'),
      skillsKnown,
      skillsKnownNote,
      skillsToLearn,
      skillsToLearnNote,
      authProvider: input.authProvider === 'google' ? 'google' : 'local',
      referredBy: null,
      referralCodeUsed: null,
      createdAt: t
    };
    s.members.push(member);

    if (refData) applyReferralBonus(s, member, refData, t);

    persist();
    return ok({
      member,
      balance: balance(id),
      bonus: refData ? refData.bonus : 0,
      referrerReward: refData && refData.referrerId ? REFERRER_REWARD : 0
    });
  }

  function redeemReferral(memberId, rawCode) {
    const s = ensure();
    const t = clock();
    const member = memberById(memberId);
    if (!member) return fail('Unknown member.');
    if (member.referralCodeUsed) {
      return fail('You have already redeemed referral code ' + member.referralCodeUsed + '.');
    }
    const vr = validateReferral(rawCode, memberId);
    if (!vr.ok) return vr;
    applyReferralBonus(s, member, vr.data, t);
    persist();
    return ok({
      code: vr.data.code,
      bonus: vr.data.bonus,
      balance: balance(memberId),
      label: vr.data.label
    });
  }

  /* ---------- integrity ---------- */

  function checkIntegrity() {
    const s = ensure();
    const problems = [];
    let balances = 0;
    s.members.forEach((m) => {
      const r = reconcile(m.id);
      if (!r.ok) problems.push(m.name + ': balance does not match ledger');
      if (r.balance < 0) problems.push(m.name + ': negative balance');
      balances += r.balance;
    });
    let escrow = 0;
    let forfeited = 0;
    s.bookings.forEach((b) => {
      const entries = s.ledger.filter((e) => e.bookingId === b.id);
      const booked = entries.filter((e) => e.type === 'booking');
      const refunds = entries.filter((e) => e.type === 'refund');
      const earns = entries.filter((e) => e.type === 'earning');
      if (booked.length !== 1 || booked[0].amount !== -b.cost) problems.push(b.id + ': booking entry wrong');
      if (b.status === 'Booked') { escrow += b.cost; if (refunds.length || earns.length) problems.push(b.id + ': unexpected entries'); }
      if (b.status === 'Completed' && (earns.length !== 1 || earns[0].amount !== b.cost || refunds.length)) problems.push(b.id + ': completion entries wrong');
      if (b.status === 'Cancelled') {
        if (refunds.length !== 1 || refunds[0].amount > b.cost || refunds[0].amount < 0 || earns.length) problems.push(b.id + ': refund entries wrong');
        else forfeited += b.cost - refunds[0].amount;
      }
    });
    const bonusTotal = s.ledger.filter((e) => e.type === 'bonus').reduce((acc, e) => acc + e.amount, 0);
    const expected = s.members.length * START_CREDITS + bonusTotal;
    if (balances + escrow + forfeited !== expected) problems.push('Credit conservation failed');
    return { ok: problems.length === 0, problems, balances, escrow, forfeited, expected };
  }

  const api = {
    START_CREDITS, MAX_ACTIVE, FULL_REFUND_WINDOW, CATEGORIES, LEVELS, DURATIONS,
    init, reset, getState: ensure, now,
    setClock: (fn) => { clock = fn || (() => Date.now()); },
    setStorage: (st) => { storage = st; },
    memoryStorage,
    memberById, memberByEmail, offerById, bookingById,
    balance, ledgerFor, reconcile, openSlots, avgRating,
    activeBookings, bookingsForLearner, bookingsForMentor,
    refundPreview, refundReceived, leaderboard, recommendations,
    book, cancel, complete, rate, createOffer,
    REFERRAL_CODES, REFERRER_REWARD, referralCode, validateReferral, registerMember, redeemReferral,
    checkIntegrity
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Store = api;
})(typeof window !== 'undefined' ? window : globalThis);
