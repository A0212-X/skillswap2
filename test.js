/* Run with:  node test.js
 * Runs the 13 self-test scenarios from the problem statement against store.js
 * using a controllable clock, and checks wallet/ledger integrity after each one. */
const Store = require('./store.js');

const HOUR = 3600 * 1000;
let T = new Date('2026-12-14T08:00:00Z').getTime();
Store.setClock(() => T);

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS  ' + name); }
  else { failed++; console.log('  FAIL  ' + name + (extra ? '  -> ' + extra : '')); }
}

function fresh() {
  T = new Date('2026-12-14T08:00:00Z').getTime();
  Store.setStorage(Store.memoryStorage());
  Store.init();
  Store.reset();
}
const offer = (id) => Store.offerById(id);
const integrity = (label) => {
  const r = Store.checkIntegrity();
  check('integrity after: ' + label, r.ok, r.problems.join('; '));
};

console.log('1. Book a 3-credit session with 10 credits');
fresh();
let o5 = offer('o5');
let r = Store.book('m2', 'o5', o5.slots[1].id);
check('booking ok', r.ok, r.error);
check('balance 7', Store.balance('m2') === 7, String(Store.balance('m2')));
check('ledger has booking entry of -3', Store.ledgerFor('m2').some((e) => e.type === 'booking' && e.amount === -3));
check('booking id present', /^BK-\d+$/.test(r.data.booking.id));
integrity('booking');

console.log('2. Book a 5-credit session with 4 credits');
fresh();
Store.book('m2', 'o5', offer('o5').slots[1].id); // 10 -> 7
Store.book('m2', 'o2', offer('o2').slots[0].id); // 7 -> 2
r = Store.book('m2', 'o10', offer('o10').slots[0].id);
check('blocked: not enough credits', !r.ok && /Not enough credits/.test(r.error), r.error);
check('balance unchanged', Store.balance('m2') === 2);
integrity('insufficient credits');

console.log('3. Book your own offer');
fresh();
r = Store.book('m5', 'o5', offer('o5').slots[1].id);
check('blocked: own offer', !r.ok && /own offer/.test(r.error), r.error);

console.log('4. Book a slot already taken');
fresh();
r = Store.book('m1', 'o15', offer('o15').slots[0].id);
check('blocked: slot unavailable', !r.ok && /no longer available/.test(r.error), r.error);
r = Store.book('m1', 'o1', offer('o1').slots[0].id);
check('blocked: past slot', !r.ok && /past/.test(r.error), r.error);
integrity('taken/past');

console.log('5. Three active bookings, try a fourth');
fresh();
check('book #1', Store.book('m4', 'o13', offer('o13').slots[0].id).ok);
check('book #2', Store.book('m4', 'o12', offer('o12').slots[0].id).ok);
check('book #3', Store.book('m4', 'o1', offer('o1').slots[1].id).ok);
r = Store.book('m4', 'o13', offer('o13').slots[1].id);
check('blocked: booking limit', !r.ok && /Booking limit/.test(r.error), r.error);
integrity('limit');

console.log('6. Overlapping sessions');
fresh();
check('first booking ok', Store.book('m1', 'o5', offer('o5').slots[1].id).ok);
r = Store.book('m1', 'o3', offer('o3').slots[1].id);
check('second blocked: overlap', !r.ok && /overlaps/.test(r.error), r.error);
integrity('overlap');

console.log('7. Cancel 5 hours before start (cost 3) -> full refund, slot reopens');
fresh();
r = Store.book('m2', 'o5', offer('o5').slots[1].id);
const b7 = r.data.booking;
T = b7.start - 5 * HOUR;
r = Store.cancel('m2', b7.id);
check('cancel ok', r.ok, r.error);
check('refund 3', r.ok && r.data.refund === 3);
check('balance back to 10', Store.balance('m2') === 10);
check('slot reopened', offer('o5').slots[1].bookedBy === null);
check('can be rebooked by someone else', Store.book('m1', 'o5', offer('o5').slots[1].id).ok);
integrity('full refund');

console.log('8. Cancel 1 hour before start (cost 3) -> 1 credit');
fresh();
r = Store.book('m2', 'o5', offer('o5').slots[1].id);
const b8 = r.data.booking;
T = b8.start - 1 * HOUR;
r = Store.cancel('m2', b8.id);
check('refund 1 (50% rounded down)', r.ok && r.data.refund === 1, JSON.stringify(r));
check('balance 8', Store.balance('m2') === 8);
check('slot reopened', offer('o5').slots[1].bookedBy === null);
integrity('50% refund');
fresh();
r = Store.book('m2', 'o3', offer('o3').slots[0].id); // cost 1
T = r.data.booking.start - 30 * 60 * 1000;
r = Store.cancel('m2', r.data.booking.id);
check('cost 1 inside 2h -> refund 0', r.ok && r.data.refund === 0);
integrity('cost-1 late cancel');
fresh();
r = Store.book('m2', 'o5', offer('o5').slots[1].id);
T = r.data.booking.start - 2 * HOUR;
r = Store.cancel('m2', r.data.booking.id);
check('exactly 2h before -> full refund', r.ok && r.data.full && r.data.refund === 3);

console.log('9. Cancel a Completed session');
fresh();
r = Store.cancel('m4', 'BK-1002');
check('blocked', !r.ok && /Completed/.test(r.error), r.error);
r = Store.cancel('m1', 'BK-1001');
check('started session cannot be cancelled', !r.ok, r.error);

console.log('10. Mentor completes before / after start');
fresh();
r = Store.book('m2', 'o5', offer('o5').slots[1].id);
const b10 = r.data.booking;
const mentorBefore = Store.balance('m5');
r = Store.complete('m5', b10.id);
check('blocked before start', !r.ok && /not started/.test(r.error), r.error);
check('mentor wallet unchanged on booking', Store.balance('m5') === mentorBefore);
T = b10.start + 60 * 1000;
r = Store.complete('m5', b10.id);
check('completes after start', r.ok, r.error);
check('mentor wallet +3', Store.balance('m5') === mentorBefore + 3);
check('earning ledger entry', Store.ledgerFor('m5').some((e) => e.type === 'earning' && e.bookingId === b10.id && e.amount === 3));
check('wrong mentor blocked', !Store.complete('m1', 'BK-1001').ok);
r = Store.complete('m2', 'BK-1001');
check('seeded past session can be completed by its mentor', r.ok, r.error);
integrity('completion');
fresh();
r = Store.book('m2', 'o5', offer('o5').slots[1].id);
T = r.data.booking.start - 5 * HOUR;
Store.cancel('m2', r.data.booking.id);
T = r.data.booking.start + HOUR;
check('cancelled session cannot be completed', !Store.complete('m5', r.data.booking.id).ok);
integrity('cancelled completion blocked');

console.log('11. Rate a completed session twice');
fresh();
const before = Store.avgRating(offer('o4'));
r = Store.rate('m4', 'BK-1002', 5);
check('first rating ok', r.ok, r.error);
check('average updates', Store.avgRating(offer('o4')) !== before, before + ' -> ' + Store.avgRating(offer('o4')));
r = Store.rate('m4', 'BK-1002', 3);
check('second rating blocked', !r.ok && /already rated/.test(r.error), r.error);
check('cannot rate a Booked session', !Store.rate('m1', 'BK-1001', 5).ok);
check('rating out of range blocked', (Store.complete('m2', 'BK-1001'), !Store.rate('m1', 'BK-1001', 6).ok));

console.log('12. Create offer validation');
fresh();
const good = { title: 'Intro to SQL', category: 'Programming', level: 'Beginner', duration: 30, cost: 2, slots: [T + 24 * HOUR] };
r = Store.createOffer('m1', Object.assign({}, good, { slots: [] }));
check('no slot rejected', !r.ok && /time slot/.test(r.error), r.error);
check('empty title rejected', !Store.createOffer('m1', Object.assign({}, good, { title: '  ' })).ok);
check('cost 0 rejected', !Store.createOffer('m1', Object.assign({}, good, { cost: 0 })).ok);
check('cost 6 rejected', !Store.createOffer('m1', Object.assign({}, good, { cost: 6 })).ok);
check('cost 2.5 rejected', !Store.createOffer('m1', Object.assign({}, good, { cost: 2.5 })).ok);
check('bad duration rejected', !Store.createOffer('m1', Object.assign({}, good, { duration: 45 })).ok);
check('past slot rejected', !Store.createOffer('m1', Object.assign({}, good, { slots: [T - HOUR] })).ok);
check('duplicate slots rejected', !Store.createOffer('m1', Object.assign({}, good, { slots: [T + 24 * HOUR, T + 24 * HOUR] })).ok);
check('no category rejected', !Store.createOffer('m1', Object.assign({}, good, { category: '' })).ok);
r = Store.createOffer('m1', good);
check('valid offer created', r.ok, r.error);
check('new offer bookable by another member', Store.book('m3', r.data.offer.id, r.data.offer.slots[0].id).ok);
integrity('offer + booking');

console.log('13. Persistence across reload');
fresh();
const shared = Store.memoryStorage();
Store.setStorage(shared);
Store.reset();
Store.book('m2', 'o5', offer('o5').slots[1].id);
Store.rate('m4', 'BK-1002', 4);
Store.createOffer('m3', { title: 'Persistent Offer', category: 'Music', level: 'Beginner', duration: 60, cost: 3, slots: [T + 30 * HOUR] });
const snap = { bal: Store.balance('m2'), ledger: Store.getState().ledger.length, offers: Store.getState().offers.length, rating: Store.getState().bookings.find((b) => b.id === 'BK-1002').rating };
Store.init(); // simulates page reload: re-read from storage
check('balance survives reload', Store.balance('m2') === snap.bal);
check('ledger survives reload', Store.getState().ledger.length === snap.ledger);
check('offers survive reload', Store.getState().offers.length === snap.offers);
check('rating survives reload', Store.getState().bookings.find((b) => b.id === 'BK-1002').rating === snap.rating);
integrity('reload');

console.log('Extra: seed data');
fresh();
const st = Store.getState();
check('at least 12 offers', st.offers.length >= 12, String(st.offers.length));
check('all balances reconcile on fresh seed', Store.checkIntegrity().ok, Store.checkIntegrity().problems.join('; '));
check('Fully Booked offer exists', st.offers.some((o) => Store.openSlots(o).length === 0));
check('costs within 1-5', st.offers.every((o) => o.cost >= 1 && o.cost <= 5));
check('has a slot ~1h away and one 5h+ away', st.offers.some((o) => o.slots.some((s) => s.start - T > 0 && s.start - T < 2 * HOUR)) && st.offers.some((o) => o.slots.some((s) => s.start - T >= 5 * HOUR)));

console.log('14. New user registration & referral credits');
fresh();
check('invalid registration rejected', !Store.registerMember({ name: '', email: 'bad', skillsKnown: [], skillsToLearn: [] }).ok);
check('bad referral code rejected', !Store.registerMember({ name: 'Ananya', email: 'ananya@college.edu', skillsKnown: ['Programming'], skillsToLearn: ['Design'], referralCode: 'NOPE' }).ok);
r = Store.registerMember({
  name: 'Ananya Verma',
  email: 'ananya@college.edu',
  rollNo: '2601010001',
  skillsKnown: ['Programming'],
  skillsToLearn: ['Design'],
  referralCode: 'ref-m1',
  authProvider: 'google'
});
check('new user registered with peer referral', r.ok, r.error);
check('memberByEmail finds Google user', Store.memberByEmail('ANANYA@COLLEGE.EDU') && Store.memberByEmail('ANANYA@COLLEGE.EDU').authProvider === 'google');
check('new user starts with 15 credits (10 + 5)', r.ok && r.data.balance === 15 && Store.balance(r.data.member.id) === 15);
check('referrer earned +2 bonus credits', Store.balance('m1') === 12); // m1 seeded at 10 (booked -2, completed +2), +2 referral = 12
check('new user gets recommendations from skillsToLearn', r.ok && Store.recommendations(r.data.member.id, 4).offers.some((o) => o.category === 'Design'));
check('double referral claim blocked', r.ok && !Store.redeemReferral(r.data.member.id, 'SWAP5').ok);
check('self referral blocked', !Store.redeemReferral('m2', 'REF-M2').ok);
check('existing member can claim referral once', Store.redeemReferral('m2', 'SWAP5').ok && Store.balance('m2') === 15);
integrity('registration + referrals');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
