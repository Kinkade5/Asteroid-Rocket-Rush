# Rocket Rush — production access application (third attempt)

Draft answers for Play Console → **Apply for production access**, plus what
to do *before* pressing Apply. Companion to `play-store-phase-d.md`.

**Read this first**

- Everything in `[BRACKETS]` is a fact only Brent knows. Fill each one in
  with the real number or the real story. Do not submit a bracket, and do
  not round a number up — the reviewer can see the tester count and the
  install/open data, so an answer that disagrees with the console is worse
  than a modest one.
- The question wording below is from Google's published form as of the last
  attempt. If the form in the console reads differently, answer the form.
- The free-text boxes are short (roughly 300 characters each). Every answer
  here is written to fit; the character count is noted beside each. If a
  box allows more, the "if there's room" lines are what to add.
- Paste the two denial emails into the next session before submitting —
  these answers were drafted without seeing the stated reasons.

---

## 0. Before applying — the part that probably caused the denials

The answers matter less than what the console shows. My read of the two
denials: **Play Console has seen one upload and nothing since.** Every fix
from v0.28.1 to v0.44.0 shipped through Netlify, which the installed app
picks up silently — great for testers, invisible to Google. From the
reviewer's side this looks like an app that was uploaded once and left
alone for 14 days, which is the exact pattern the closed-test requirement
exists to reject.

Do these during the next 14-day window, not after it:

1. **Upload a new AAB to the closed track at least twice**, a week apart,
   with real release notes. Nothing in the wrapper has to change except
   `versionCode` (4, then 5) and `versionName`. The release notes are the
   point: they are the visible record that testing led to changes. Suggested:
   - *Release 1:* "Fixes from tester reports: music no longer keeps playing
     after the app is closed; ending a run from the pause menu now keeps
     your coins; two-finger play no longer cuts thrust. New: tutorial, and a
     Send Feedback button in Settings."
   - *Release 2:* whatever the testers report after release 1.
2. **Get testers opening the app, not just enrolled.** Google measures
   engagement. Ask each tester for a few sessions spread across the two
   weeks rather than one long one on day 1. A message mid-window ("new build
   is up, the tutorial is new — tell me where you got stuck") does more than
   any reminder to "keep it installed".
3. **Recruit past the minimum.** 12 is the floor and people drop out; a
   tester who opts out on day 9 can reset the clock. Aim for
   `[15–20]` enrolled.
4. **Ask for feedback through the new button** (Settings → ✉ SEND FEEDBACK)
   so there is a countable inbox of reports to describe in section 1.
   Keep the emails.
5. **Keep a log** as you go — date, tester, what they said, what changed.
   Section 3 is just that log, summarised.
6. **Fix the listing contradiction before production**: the description says
   "Free. No ads. No in-app purchases." That is true today and should stay
   true through the review; do not flip `AD_REWARDS_ENABLED` until after
   approval, and change the listing first if it ever goes live.

---

## 1. About your closed test

### How did you recruit users for your closed test?

> I recruited `[N]` testers from `[friends, family and coworkers / a
> Discord community / r/… ]`, invited through a Google Group attached to
> the closed track. Each joined the group, opted in and installed from
> Play on their own Android phone. `[N]` of them have played regularly
> across the test.

*(~290 chars once filled in. If any testers came from a paid or
tester-exchange service, say so plainly — Google asks, and they can tell.)*

### How easy was it to recruit testers for your app?

Pick the honest option on the scale. If it was hard, say so — "difficult"
is a normal answer for a solo developer and does not count against you.

### Describe the engagement you received from testers during your closed test

> Testers played `[N]` sessions over `[N]` days on `[N]` different phone
> models. Most runs were on Beginner and Intermediate; `[N]` testers
> reached the upgrade shop and `[N]` unlocked Expert. The global
> leaderboard received `[N]` scores from testers. Testers used
> `[which features: shop, tutorial, leaderboard, settings]`.

*(~300 chars. The leaderboard count is checkable — read it off the live
board rather than estimating. If engagement was thin early and improved
after you started nudging, say that; a true arc reads better than a flat
claim.)*

### Provide a summary of the feedback you received from testers. Include how you collected the feedback.

> Feedback came by `[text/Discord/email]` and through the in-app Send
> Feedback button (Settings), which emails me the report with the app
> version and device. Reports: music kept playing after closing the app;
> music didn't start until a second tap; `[tutorial too hard / died before
> learning anything]`; `[others]`. All but the second were fixed.

*(~300 chars. Only mention the button as a source if reports actually
arrived through it this cycle — which is what step 4 above is for. The two
audio reports are real and came from closed testers; the tutorial items in
the changelog came from Brent's own play sessions unless a tester also
raised them, so word that one accurately.)*

---

## 2. About your app or game

### Who is the intended audience of your app or game?

> Casual mobile players aged 13+ who want a quick one-thumb arcade game
> for short breaks: a run lasts one to three minutes. It suits players who
> like flappy-style skill games but want lasting progression — upgrades,
> harder tiers and a global leaderboard — rather than a single high score.

*(~290 chars. Check the age against the IARC rating and target-audience
answers in `play-store-phase-d.md`; the three must agree.)*

### Describe how your app or game provides value to users

> A skill game that respects the player: free, no ads, no purchases, no
> account, and it works offline. One-finger controls with real depth —
> 14 upgrades, four difficulty tiers, risk-reward coin placement and a
> global leaderboard. A guided tutorial and accessibility options
> (reduce motion, audio toggles) make it easy to start.

*(~300 chars. "No ads, no purchases" is the strongest line here, which is
one more reason to keep the rewarded-ad prototype dormant.)*

### How many installs do you expect in your first year?

Pick the lowest honest band (likely `[0–10K]`). A modest number is
credible for a solo first release; an ambitious one invites scrutiny.

---

## 3. Production readiness

### What changes did you make to your app based on what you learned during your closed test?

> `[N]` updates shipped during testing. From tester reports: stopped music
> playing after the app is closed; made the first touch reliably start
> audio. From watching testers play: added a tutorial, made it forgiving,
> softened the opening drop on easy tiers, made quitting a run keep its
> coins, fixed two-finger input, and added in-app feedback.

*(~300 chars. Every item is real and in the changelog:)*

| Change | Version | Source |
|---|---|---|
| Music kept playing after app closed/backgrounded | v0.28.1 | first closed-testing bug report |
| Music not starting until touched / needing two taps | v0.28.2 – v0.28.7 | second closed-testing report (first-touch start is now reliable; a residual two-tap on some devices is a known minor issue — don't claim it as fully fixed) |
| Tap-to-start gate before the countdown | v0.34.0 | play observation |
| Tutorial added, then lesson read-time, softer opening drop, unlimited shields and a safe floor in the tutorial | v0.36.0, v0.37.0, v0.42.0 | Brent's phone playtests `[+ any tester who said the same]` |
| First-upgrade coach after the tutorial | v0.41.0 | play observation |
| END RUN banks coins; pause no longer burns shield protection; two-thumb thrust; keyboard/space bugs; storage-blocked boot | v0.43.0 | full review + repro |
| Send Feedback button | v0.44.0 | to give testers a channel |

*If there's room:* "Each change was reproduced before fixing and re-checked
after; the two largest fixes were re-tested on a tester's phone."
`[only if true]`

### How did you decide that your app is ready for production?

> Every bug reported in testing is fixed or documented as minor, and the
> last `[N]` days produced no new crash or blocker reports across `[N]`
> devices. New players now finish the tutorial and reach the shop
> unaided. Data safety, privacy policy and content rating are complete,
> and I can ship fixes within a day of a report.

*(~300 chars. "Finish the tutorial unaided" should be something you have
actually watched at least one tester do after v0.42.0 — ask one or two
people who haven't played yet to try it cold and tell you where they got
stuck. That observation is the best single sentence in this application.)*

---

## 4. Facts to collect before submitting

- [ ] Tester count enrolled / count who actually played
- [ ] Where testers came from, in one honest phrase
- [ ] Days in the window, number of closed-track releases uploaded
- [ ] Number of distinct phone models (ask testers; Console → Statistics
      also shows device breakdown)
- [ ] Leaderboard submissions from testers
- [ ] Count and gist of feedback emails received via the button
- [ ] At least one cold tutorial run observed after v0.42.0
- [ ] The stated reasons from both denial emails
