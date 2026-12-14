# SkillSwap - Peer Skill Exchange & Time-Credit Platform

Students teach skills and pay each other in **time credits** instead of money.
Static single-page app: plain HTML, CSS and JavaScript. No backend required — all data persists in the browser's `localStorage`.

**Configuration (`config.js`):**
- `rollNo`: currently set to `2601010001` (shown at the top-left of the landing hero banner and in the footer).
- `googleClientId`: optional Google OAuth 2.0 Web Client ID for live Google Identity Services sign-in (defaults to `''`, which uses the built-in local Google account picker).

## Run locally
Open `index.html` in a browser, or serve the folder:
```
npx serve .        # or: python3 -m http.server 8000
```

## Deploy (static hosting, no build step needed)
- **Netlify:** drag the project folder onto https://app.netlify.com/drop.
- **Vercel:** `npx vercel --prod` from this folder (framework: "Other", no build command).
- **GitHub Pages:** push the files, then Settings -> Pages -> deploy from the main branch.

Verify after deploying: open the live link in an incognito window, confirm `Roll No: 2601010001` appears, test creating a new user with a referral code (e.g. `SWAP5`), book a session, refresh, and confirm data persists in `localStorage`.

## Files
| File | Purpose |
|---|---|
| `store.js` | **All business rules** as pure functions returning `{ok, data}` / `{ok:false, error}`. Seed data, ledger, referrals, persistence. |
| `app.js` | UI only. Calls `Store.*` and renders views, modals, and toasts. |
| `index.html`, `styles.css` | Layout and responsive, accessible styling (Day / Night modes). |
| `config.js` | Roll number and optional `googleClientId`. |
| `test.js` | Node script running all 14 self-test scenarios (`node test.js`). |

## Key design decisions
- **Wallet balance is never stored.** It is always `10 + sum(ledger entries)`, so the wallet and ledger cannot disagree. The Credit Wallet page shows this reconciliation.
- **Real time.** All past/future checks and the 2-hour refund window use `Date.now()`.
- **Credits move only at the right moments.** Learner is charged at booking; mentor is paid only when the mentor marks the session completed (after it starts).
- **Booking validation order** (each with its own message): own offer, past slot, slot taken, 3-active limit, overlap, insufficient credits.
- **Cancellation:** at least 2 hours before start = full refund; under 2 hours = `floor(cost x 0.5)`; the slot reopens. Completed/Cancelled/started sessions cannot be cancelled.
- **Ratings:** only on Completed sessions, once per booking, 1-5; the offer average updates immediately.
- **Onboarding & referrals:** New users can register with basic details, skills they know, skills they want to learn (which feed Marketplace recommendations), optional Google sign-in, and a referral code (`SWAP5`, `WELCOME3`, `SKILLUP5`, or peer codes like `REF-M1`) recorded as `'bonus'` ledger entries.
- **Demo seed data** is generated relative to the current time: a slot about 1 hour away (test the 50% refund), slots 5+ hours away (full refund), sessions that have already started (mentors can complete them), a completed session ready to rate, and one Fully Booked offer.

## Completed features
- **Marketplace:** search, category filter pills, level filter, sort by cost/rating, open-slot counts, Fully Booked state, empty state, and personalized recommendations.
- **Credit Wallet:** computed balance, ledger reconciliation, CSV export, shareable referral code (`REF-M*`), and one-time referral code redemption.
- **Session Booking & My Sessions:** slot picker modal, six booking validations, confirmation with booking ID, cancel with refund preview, single rating per completed session, status filter.
- **Mentor Desk, Calendar & Leaderboard:** validated offer creation with multiple slots, bookings sorted by start time, Mark Completed, chronological learning/teaching Calendar, and ranked Leaderboard.
- **Join / Login:** New user registration with skill profiling, referral bonus preview, existing member sign-in, and **Continue with Google** (live GIS when `googleClientId` is set, or local demo Google picker).
- **Polish:** member switcher with live balances, Day / Night mode toggle, toasts, inline form errors, responsive layout, keyboard-accessible controls, and "Reset Demo Data".

## Testing
`node test.js` runs all 14 test scenarios (83 assertions) including edge cases (exactly 2 hours, cost-1 late cancel -> 0 refund, wrong mentor, cancelled completion, registration validation, and referral bonuses) and checks `balance === 10 + sum(ledger)` and credit conservation after each.

## AI tools used
Built with Antigravity / Gemini and Claude (Anthropic).

## Known issues / limitations
- Data lives in one browser's `localStorage`; it is not shared between devices or users.
- A 30-minute late cancellation of a 1-credit session refunds 0 credits (50% rounded down), per the rules.
- Seed slots are relative to the first visit; use "Reset Demo Data" if they have all passed.
- Google Sign-In uses a local demo account picker until `googleClientId` is configured in `config.js` for a deployed origin.
