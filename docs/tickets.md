# Tickets: KickAbout 3.0

Status: approved 2026-12-25.

- Law numbers refer to the IFAB Laws of the Game 2026/27.
- Mock-ups: https://claude.ai/artifact/648orsPv92z3C9EgXGuGcs
- Controls stay as they are: stick, PASS, SHOT.
- `src/sim.ts` stays deterministic: integers only, `step()` is the only mutator, new `State` fields are optional.
- `SIM_VERSION` is 3 since T2.1. Group 2 was released on its own (2.6.1), so group 3 started with 4 (released as 2.7.0) and group 4 starts with 5. Every release that changes the course of a match needs a new number, client and server at the same time. Older apps are refused online and must update.
- Every ticket: lint, build and the full test suite pass before its commit.

## Baseline (measured on 2.5.0)

| What | Today |
|---|---|
| Kick-off taker runs on with the ball alone | 200 of 200 |
| Free kicks taken with an opponent closer than 9.15 m | 1233 of 1278 |
| Penalties with players encroaching | 35 of 37 |
| CPU substitutions | 0 in 260 matches |
| Red cards per 20-minute match | 2.62 |
| 15 m/s ground pass on normal grass stops after | 12.2 m |
| Time from standing to full speed | 1 tick (1/60 s) |
| Outfield players overlapping (< 0.4 m) | 6.1% of play |
| Centre-back in his own goal area, ball within 35 m | 72.0% |
| Centre-back behind his own keeper, ball within 35 m | 6.9% |
| Attackers within 25 m of goal with nobody inside 4 m | 55.9% |
| Goals per 5-minute CPU match | about 1.6-1.7 |

## Group 1: Server stability and dependencies (branch: fix/server-hardening, base: 98a8aca)

- [x] T1.1: Malformed requests never stop the API. Catch errors at the two entry points (HTTP handler, WebSocket message); ignore JSON that is not an object; a broken cookie means signed out; a bad URL is a 400. Files: `server/server.ts`, `server/accounts.ts`, `test/server.test.ts`, `test/accounts.test.ts`. Done when: WebSocket `null`, cookie `sid=%`, `GET //` and an object as a team name each have a test, and the server still answers `/healthz` afterwards.
- [x] T1.6: Fan zone and match server limits (added after the security review of T1.1; fits the group's goal). One socket has one role: player, waiting or spectator, so repeated `watch` messages cannot fill the memory (today 2800 small messages kill a 256 MB server) or leave ghost spectators; state hashes are only accepted for frames already played; the API's error log never contains a request body. Files: `server/live.ts`, `server/server.ts`, `server/accounts.ts`, `test/server.test.ts`. Done when: each case has a test that fails without the fix.
- [x] T1.2: Account deleted during a club match. No reward for a user that no longer exists; the other player is still paid. Files: `server/clubs.ts`, `test/clubs.test.ts`. Done when: a test deletes one account mid-match and the match ends normally.
- [x] T1.3: Update vulnerable packages: `ws` to 8.23.4 or newer, `vite` past 8.3.6, and transitive `tar`, `cross-spawn`, `minimatch`, `glob`. Files: `package.json`, `package-lock.json`. Done when: `npm audit` reports 0, and the tests, build and API image smoke test pass.
- [x] T1.4: Type-check the server and tests in CI. New dev dependency: `@types/ws` (DefinitelyTyped, MIT, 8.18.2; types only, not shipped). Files: `tsconfig.json` or a second config, `package.json`, `.github/workflows/release.yml`, `server/server.ts`. Done when: a deliberate type error in `server/` fails the check.
- [x] T1.5: The service worker caches only the game's own files, never API answers, and drops old caches. Files: `public/sw.js`. Done when: offline the game starts, and "My club" reports no connection instead of old data.

## Group 2: Restarts (branch: feature/match-engine-3, base: c104881)

- [x] T2.1: Version guards and `SIM_VERSION` 3. Prize matches and the fan zone check the version like online play; highlights store it, and those from another version are marked as not playable. Files: `src/sim.ts`, `src/store.ts`, `src/match.ts`, `src/screens.ts`, `src/clubScreens.ts`, `src/net.ts`, `server/clubs.ts`, `server/server.ts`, tests. Done when: an old client is refused with "update the game" and an old highlight does not crash.
- [x] T2.2: No second touch at any restart (Laws 8, 13-17). The taker stands at the ball: the stick aims, a short press passes, a long press shoots. He may not play the ball again until someone else touches it. After 5 s without input the ball is passed automatically. The clock stands still until the kick. The CPU learns to restart. The fouler's slide ends at the whistle. Files: `src/sim.ts`, `src/ai.ts`, `test/sim.test.ts`. Done when: over 200 seeds no taker carries the ball or touches it twice, and an idle match still ends.
- [x] T2.3: Legal distances: 9.15 m (kick-off, free kick), 9.15 m from the corner arc, 2 m (throw-in), outside the area (goal kick, free kick in the defenders' area). Files: `src/sim.ts`, tests. Done when: every opponent is at a legal distance at the moment of every restart in 100 matches.
- [x] T2.4: Penalties (Law 14): other players outside the area, behind the spot, 9.15 m away; a half never ends during a penalty; no backward kick; penalty goals are recorded as penalties; no own goal by a keeper facing his net. Files: `src/sim.ts`, tests. Done when: a test covers each point over 100 seeds.
- [x] T2.5: Throw-ins by hand (Law 15) and no direct goal from a throw-in. Files: `src/sim.ts`, `src/render.ts`, `src/screens.ts`, `src/lang.ts`, tests. Done when: a direct goal gives a goal kick, and a screenshot shows the ball in the hands.

## Group 3: Ball, offside, fouls (branch: feature/match-engine-3, base: ee091d0)

- [x] T3.1: The whole ball must cross the line for a goal or out (Laws 9, 10), using the drawn ball size. Files: `src/sim.ts`, tests. Done when: centre over the line is play on, whole ball over is a goal or out.
- [x] T3.2: Back-pass (Law 12): the keeper plays it with his feet, can be challenged and releases it quickly. Hands stay allowed after a header. Files: `src/sim.ts`, tests. Done when: both cases are tested.
- [x] T3.3: Forwards hold the offside line by themselves, because the player cannot steer them. Files: `src/sim.ts`, tests. Done when: a very attacking custom tactic gives about 0 offside receptions in 100 matches (today 178).
- [x] T3.4: Offside (Law 11) with an indirect free kick, a whistle and the one-word label from T7.5. Files: `src/sim.ts`, `src/ai.ts`, `src/match.ts`, `src/i18n.ts`, `src/lang.ts`, tests. Done when: tests cover offside, level, own half, throw-in, corner, goal kick and a rebound off the keeper. Needs T2.2, T3.3.
- [x] T3.5: Slides on a player without the ball, or on the keeper, are fouls (Law 12). Files: `src/sim.ts`, tests. Done when: both cases give a foul, and fouls per match stay near today's 6.6.
- [x] T3.6: Cards depend on the foul: red for stopping a clear chance outside the area, yellow inside it; otherwise reds are rare. Files: `src/sim.ts`, tests. Done when: both cases are tested, and there are at most 0.5 reds per 20-minute match.
- [x] T3.7: (brought forward to 2.6.0: the crash could stop the server) A team with fewer than seven players loses the match 0:3 (Law 3). Files: `src/sim.ts`, `src/screens.ts`, `src/lang.ts`, tests. Done when: the fifth red card ends the match, and the crash with only a keeper left is gone.

## Group 4: Substitutions, shoot-out, competitions (branch: feature/match-engine-3, base: ed2c50a)

- [x] T4.1: The CPU makes substitutions. Files: `src/ai.ts`, tests. Done when: CPU teams make at least one change in a normal match.
- [x] T4.2: Substitutions only at a stoppage (Law 3) and none for the shoot-out. One made during play waits for the next stoppage, and the menu says so. Files: `src/sim.ts`, `src/screens.ts`, `src/lang.ts`, tests. Done when: both cases are tested.
- [x] T4.3: Shoot-out order (Law 10): equal numbers, and everyone including the keeper kicks before anyone kicks twice. Files: `src/sim.ts`, tests. Done when: 11 v 10 gives ten different takers per side.
- [x] T4.4: Cup ties are never decided by home advantage: still level after extra time means penalties. Files: `src/compScreens.ts`, `src/competition.ts`, tests. Done when: extra time on with penalties off ends in a shoot-out.
- [x] T4.5: Away goals off by default (the option stays); continental finals are one match. Files: `src/competition.ts`, `src/compScreens.ts`, tests. Done when: preset tests pass with a one-leg final.

## Group 5: Physics (branch: feature/match-engine-3, base: e703095)

- [x] T5.1: Fix the rounding that slows the ball. Integer truncation takes at least 1 unit per tick, so a lob loses about half its speed before the first bounce instead of about 20%. Files: `src/sim.ts`, tests. Done when: measured drag matches the configured 0.2% per tick within 2%.
- [x] T5.2: Natural roll: steady deceleration per surface instead of a sudden stop. Pass strength is recalibrated to it. Files: `src/sim.ts`, tests. Done when: a 15 m/s pass on normal grass rolls 25-30 m, surfaces keep their order (frozen longest, muddy shortest), and a pass to a mate still arrives at a playable speed. Needs T5.1.
- [x] T5.3: Posts and crossbar. The ball bounces off the frame, with a sound. Files: `src/sim.ts`, `src/match.ts`, `src/audio.ts`, tests. Done when: shots at the post and the bar rebound (today they pass straight through).
- [x] T5.4: First touch. A fast ball bounces off the foot or body, depending on the control skill, instead of stopping dead. Files: `src/sim.ts`, tests. Done when: no ball faster than 15 m/s is stopped in one tick (today 216 in 10 matches), and a skilled player controls it better.
- [x] T5.5: Players accelerate, brake and turn with weight. Full speed in about 0.35 s, but the first movement on the next tick, so the touch controls stay quick. Files: `src/sim.ts`, `src/ai.ts`, tests. Done when: the times are tested and the manual phone test feels responsive.
- [x] T5.6: Players do not run through each other. Files: `src/sim.ts`, tests. Done when: overlap is under 0.5% of play and nobody gets stuck.
- [x] T5.7: Dribbling with visible touches: the ball rolls ahead of the foot, further at speed and with weaker control. Files: `src/sim.ts`, tests. Done when: the distance grows with speed, and CPU goals per match stay between 1.2 and 2.5.

## Group 6: AI (branch: feature/match-engine-3, base: 78551c2)

- [x] T6.1: Defensive line. Centre-backs stay in front of the keeper, step up when the ball is far away and drop goal-side when it comes closer. The cause today: near our goal the formula in `home()` places them 3 m from the line while the keeper comes out up to 6 m. Files: `src/sim.ts`, tests. Done when: with the ball within 35 m a centre-back is behind the keeper in 0% of play (goal-line scrambles excepted) and in the goal area under 20%.
- [x] T6.2: Marking. Defenders pick up attackers near the goal, each a different one, on the goal side. Files: `src/sim.ts`, tests. Done when: unmarked attackers within 25 m drop from 55.9% to under 30%. Needs T6.1.
- [x] T6.3: Pressing with cover. One player presses, the second covers the pass or the way to goal instead of both chasing the ball. Files: `src/sim.ts`, tests. Done when: a test shows the second player goal-side of the ball.
- [x] T6.4: Support in attack. Team-mates move into free space and make runs, within T3.3's offside line. Files: `src/sim.ts`, `src/ai.ts`, tests. Done when: the ball holder has a free team-mate within 25 m in at least 80% of possession (baseline measured first).
- [x] T6.5: Balance after groups 2-6. Files: constants in `src/sim.ts`, `src/ai.ts`. Done when: over 200 CPU matches there are 1.2-2.5 goals per 5-minute match, the stronger team wins more often, and no match hangs.

## Group 7: Mobile look and menu (branch: feature/match-engine-3, base: 3b0d414^)

Follows the approved mock-ups. Works from 360 x 640, in portrait and landscape, inside the safe areas.

- [x] T7.1: Players and ball: heads show hair and skin only, no eyes or other facial features (the current faces are removed); bigger heads and bodies, dark outline, shorts and socks in kit colours, ring under the controlled player, ring under the pass target, larger ball. Drawing only, sizes in the simulation stay. Files: `src/render.ts`. Done when: screenshots at 360 px and 412 px match the mock-up, and drawing holds 60 fps on the emulator.
- [x] T7.2: Pitch surroundings: crowd, boards and goal net as in the mock-up, on all seven surfaces. Files: `src/render.ts`. Done when: there are screenshots of every surface.
- [x] T7.3: Kits that never look alike. Compare colours by difference, not by exact value (today `#dc2626` against `#b91c1c` counts as different). Files: `src/data.ts`, tests. Done when: no pairing of built-in teams falls below the threshold.
- [x] T7.4: Less on the pitch. During play the screen shows only the score with the time, pause, stick and two buttons. Buttons are slightly see-through and carry icons instead of words, with names kept for screen readers. The ball holder's name line and the control hints leave the pitch; the ring and the shirt number show who has the ball. Files: `src/render.ts`, `src/input.ts`. Done when: a screenshot of open play has no text except the scoreboard, and touch areas are at least 48 px.
- [x] T7.5: Rules shown by drawing, not by text. A restart shows an aiming arrow; offside shows a line on the pitch. The only text is one word under the scoreboard (for example "Spalony") for about 1.5 s; no banners or cards over the pitch except a goal. Files: `src/render.ts`, `src/lang.ts`. Done when: no message covers the middle of the pitch, the ball or the buttons.
- [x] T7.6: Main menu from the mock-up, and one shared style for all other screens. Font: Saira (OFL), bundled as local files so the app works offline; no npm dependency. Files: `index.html`, `src/screens.ts`, `src/ui.ts`, `public/fonts/`, `src/lang.ts`. Done when: the main menu fits 360 x 640 without scrolling, and text contrast is at least 4.5:1.
- [x] T7.7: Substitutions on a pitch view: tap a player, then a substitute. Files: `src/screens.ts`, `index.html`, `src/lang.ts`. Done when: a change takes three taps and works in both orientations.

## Group 8: Release documents (branch: feature/match-engine-3)

- [x] T8.1: Documentation: the new rules and new screenshots. Files: `README.md`, `docs/*.md`, `docs/pl/*.md`, `docs/screenshots/`. Done when: every statement matches the code, in both languages.

## Group 9: Computer levels (branch: feature/difficulty-levels, base: 359df04)

Easy, normal and hard, chosen once in Options. Only `src/ai.ts` changes how the computer plays: normal stays exactly as in 3.0.0, `src/sim.ts` and `SIM_VERSION` do not change, so 3.0.0 still plays online with the new version. Prize matches, online play and computer v computer stay at normal. Nothing new on the match screen.

| Parameter | Easy | Normal | Hard | Meaning |
|---|---|---|---|---|
| `rest` | yes | no | no | lets go of the stick every third frame while running: slower to start and turn |
| `hold` | 10 | 13 | 13 | frames a shot is charged (never below 9, or it becomes a pass) |
| `bend` | no | yes | yes | curls its own shots |
| `ahead` | -8 m | -8 m | 5 m | passes only to a team-mate at least this far in front |

- [x] T9.1: Fixed record of the computer at normal. Files: `test/sim.test.ts`. Done when: a hash of every `cpuInput` word over a few fixed-seed matches (several pitches, extra time, penalties), taken from the unchanged `src/ai.ts`, passes, and fails if any normal parameter is altered.
- [x] T9.2: Levels in the computer player. Files: `src/ai.ts`, `test/sim.test.ts`. Done when: the T9.1 hash is unchanged; over fixed seeds with sides swapped hard outscores normal and normal outscores easy; every match ends; a kick once started stays the same kick on all three levels. Needs T9.1.
- [x] T9.3: One choice in Options. Files: `src/store.ts`, `src/match.ts`, `src/screens.ts`, `src/clubScreens.ts`, `src/lang.ts`, `test/highlights.test.ts`. Done when: the choice is saved, and options from older versions load as normal; tests show that the level reaches the computer only against a human side and that a prize match is at normal whatever the option; translations are complete; a 412 px screenshot of Options is readable. Needs T9.2.
- [x] T9.4: Documentation. Files: `docs/game.md`, `docs/pl/game.md`. Done when: both say where to set the level and which matches it applies to. Needs T9.3.

## Group 10: Sound (branch: feature/sound, base: 5997c75)

Everything is triggered in `src/match.ts` from the state the game already has: `src/sim.ts`, `src/ai.ts`, `server/` and `SIM_VERSION` do not change, so 3.0.0 and 3.1.0 still play online with the new version. No new text on the match screen, no new option (the existing Sound switch covers all of it), no commentator, no new dependency. New recordings are CC0 only, listed in `public/audio/CREDITS.md`, 150 KB together at most; without a file the game stays silent or uses its present synthetic sound.

- [x] T10.1: The crowd is heard only in a match. Today it goes on in the menu, also with music off. Files: `src/audio.ts`, `src/main.ts`, new `test/audio.test.ts`. Done when: a test shows the crowd at zero before the first match, after leaving one and after full time, and back in the next match.
- [x] T10.2: No loud hiss on a slow connection. When the match starts before `crowd.ogg` arrives, the synthetic noise stays for good and becomes about 8 dB louder than the recording. Files: `src/audio.ts`, `test/audio.test.ts`. Done when: a test shows the noise replaced by the recording once it arrives, and the noise never at the recording's level.
- [x] T10.3: Silence in the background. Sound stops when the game is minimised or the phone is locked, and returns with the game; voice chat is not affected. Files: `src/audio.ts`, `test/audio.test.ts`. Done when: tests pass, and on the emulator the sound stops after Home and returns after coming back.
- [x] T10.4: Four new sounds: slide on grass, ball in the net, keeper's catch, and a real groan in place of the slowed-down cheer. Files: `public/audio/`, `src/audio.ts`, `src/match.ts`, `test/audio.test.ts`. Done when: a test shows each sound once per slide, goal, catch and miss, none of them in a paused match; the user has listened to them. Candidates (CC0 checked on each page, freesound.org/s/<number>): net 813410, groan 619007, slide 530467, catch 514989 or 425254.
- [x] T10.5: Chants now and then: quietly, with the ball in midfield, at least 40 s apart, never over a goal or a whistle. No recognisable song and no name of a real club. Files: `public/audio/`, `src/audio.ts`, `src/match.ts`, `test/audio.test.ts`. Done when: a test checks the gaps and the conditions; the user has listened to it. Chosen after a check of the recordings: 424793, rhythmic clapping without words (588617: words not verifiable, 733614: a song about a real player).
- [x] T10.6: Credits and documentation. Files: `public/audio/CREDITS.md`, `docs/game.md`, `docs/pl/game.md`. Done when: every file in `public/audio/` has its source, author and licence, and both languages describe the sounds. Needs T10.4 and T10.5.

## Decisions

| Question | Default in this plan |
|---|---|
| Fewer than seven players | Match ends 0:3 |
| Suspensions between matches (competition rule, not a Law) | Left out |
| Head-to-head as the first tie-break in groups | Left out; FIFA regulations not verified |
| Handball, advantage, dropped ball, VAR, offside without touching the ball | Left out: the game has no such concept or needs a referee's judgement |
| Delay at throw-ins and goal kicks (5 s countdown) | Restart is taken automatically, so the offence cannot occur |
