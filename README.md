# The Stand-In

**Rehearse the hard conversation before it costs you.**

The Stand-In is a personal rehearsal agent for the conversations people
lose money in: a landlord holding a deposit, a manager adding unpaid
work, a clinic bill above the quote. It plays the other side, presses
back with real tactics, catches the exact sentence where you give away
more than your own boundary allows, lets you rewind and try a stronger
line, and turns the rehearsal into a follow-up letter and commitment
list. Built for Fly.io Hack-mas 2026. It runs on a Sprite and uses
Sprites connectors, so no API key ever enters the box.

Live demo, open as guest with no login:
https://the-stand-in-catza.sprites.app

## The 60 second demo

1. Pick **Landlord will not return my deposit**. Your floor is $800.
2. Say or type: `I can accept half today.`
3. The scoreboard flags the boundary breach, names the $200 concession,
   the counterpart pockets it and presses for less, and the knitted
   sweater status board loses stitches.
4. Hit **Rewind**, then say: `Please return $800 by Friday. The lease
   allows deductions only for documented damage.`
5. Score jumps, the counterpart agrees with a date, and the follow-up
   letter is ready to download or file to Box.

## What is real

- **Counterpart tactics.** Pocketing concessions, deadline pressure on
  delay, fact challenges, partial offers, guilt, paperwork threats, and
  wriggling on dates. The tactic is chosen from what you actually did,
  and the transcript labels it.
- **Deterministic scoring.** Clear ask, fact used from the brief,
  boundary kept or breached, next step with owner and date, concession
  value. Every mark shows its reason and the exact sentence that caused
  it. Same sentence, same mark, every time.
- **Rewind branches.** Return to before any line and try another. The
  original branch stays in history; both scores stay visible.
- **Sweater status board.** A knitted SVG panel whose stitches encode
  score, boundary, facts, and concessions live. It is the status board,
  not a costume. Every scenario knits a completely different ugly
  sweater model: landlord in indigo with a reindeer and custom in bright
  violet with a star wear the Fly.io x Christmas theme, with Fly balloons,
  snowflakes, and a garland knitted in. Manager keeps its original navy
  turtleneck with argyle, clinic its original cream and teal. Christmas
  lights follow your score. Dress it up to
  taste: swap a Santa hat, scarf, garland, bells, candy canes, star,
  snowflake brooch, and wings, plus scarf and light colours. Choices
  persist and ride along in the downloadable sweater card.
- **Letter and commitments.** Generated from the real transcript:
  your asks, the facts you used, dated commitments, and an honest
  correction if you floated a number below your floor.
- **Custom briefs.** Your counterpart, goal, facts, and floor build a
  counterpart whose tactics reference your words. The three built-in
  scenarios are labelled demo briefs.
- **Ask the brief.** Answers cite a brief fact or refuse. With Pinecone
  connected, local deterministic vectors (hashing TF, 384 dimensions,
  computed in process with the standard library) are stored and
  searched in Pinecone through the gateway, with an evidence floor.
  The connector does not support hosted Pinecone embedding, so vectors
  are never computed by Pinecone. Without it, the same contract runs
  locally and every answer is labelled LOCAL.
- **Roles.** Guest rehearses with no login. Viewer is read-only. Coach
  adds notes. Owner files to Box and runs the nightly drill. Roles are
  enforced server-side on every request. WorkOS (staging, through a
  Sprites custom_api connector) provides the private room sign-in link;
  the guest demo never waits behind it.
- **Nightly drill.** `POST /api/automation/drill` reviews recent
  sessions, picks the weakest skill, opens a drill session, and records
  the run. A Sprite automation named `nightly-drill` calls it every
  night at 21:00 Asia/Jakarta, even while the Sprite sleeps, and the
  Proof page shows the last run. A Sprite checkpoint captures the live
  filesystem so the demo can be restored as proven.
- **Published eval.** 36 labelled turns across the three scenarios,
  scored live by the same engine, with precision and recall for breach,
  clear ask, and fact use, plus scoring latency.

## Connector architecture

Every provider call goes through the Sprites connector gateway:

```
browser -> this app (Sprite) -> http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path>
```

- The gateway base URL comes from discovery
  (`sprite-env connectors find <provider>` or a `STANDIN_GATEWAY_<PROVIDER>`
  env override for local testing). It is never hardcoded by generation.
- **No Authorization header is sent from the Sprite.** The gateway holds
  the credential and attaches it. There are no keys in this repo, in the
  environment, or on the disk.
- Status in the Proof page is whatever a real probe returned:
  CONNECTED with HTTP code and latency, ERROR, or NOT CONNECTED.
  Nothing is faked, and every call is logged for the proof panel.

All five connectors are CONNECTED on the live Sprite, each proven by
a real call through the gateway, not by a settings screenshot:

| Connector | Job in the product | Live probe |
|---|---|---|
| Deepgram | Voice in (Nova-3) and counterpart voice out (Aura-2) | `POST /v1/speak`, audio bytes returned |
| Box | File the follow-up letter and scorecard, list the folder | `GET /2.0/folders/0/items`, uploads land in the folder |
| Pinecone | Store and search local deterministic vectors of brief facts, citations and refusal | `GET /indexes`, index `stand-in-briefs` Ready |
| WorkOS | Private room sign-in for owner, coach, viewer, via a Sprites custom_api connector to api.workos.com | `GET /user_management/users` |
| GitHub | Eligibility anchor and public proof | `GET /user` |

Text mode is fully equal to voice. If Deepgram is not connected, the
mic and speak buttons say NOT CONNECTED and typing loses nothing.

## Ready now / Proof

| Claim | Proof |
|---|---|
| Breach detection catches "accept half" against an $800 floor | Stage demo above; `tests/test_engine.py::test_landlord_breach_half` |
| Counterpart reacts to concession, delay, fact, clear ask | Tactic label on every counterpart turn; `TacticTests` |
| Rewind keeps both branches | Branch box on Stage; `test_full_demo_flow_breach_rewind_accept` |
| Letter comes from the transcript | Download after any session; `LetterTests` |
| Ask-the-brief cites or refuses | Brief page; `RetrievalTests` |
| Eval numbers are computed, not typed | Eval page, Run button; `EvalTests` |
| Connector status is honest | Proof page probes; `test_connectors_honest_not_connected` |
| Roles are enforced server-side | Viewer gets HTTP 403 on turns; `test_viewer_is_read_only` |
| Nightly drill records its run | Proof page last run; `test_eval_and_drill_and_proof` |

## Honest limitations

- The counterpart is a deterministic tactic engine, not a language
  model. It will not improvise beyond its tactic lines, by design: the
  scoring and the eval stay provable, and the demo never depends on a
  model call or its bill.
- Scoring reads explicit signals: amounts, hours, ask verbs, brief
  keywords, owners, and dates. A beautifully implied boundary with no
  number in it earns no boundary mark.
- Pinecone vectors are local and deterministic (hashing TF, 384
  dimensions), because the Sprites gateway does not expose hosted
  Pinecone embedding. Matching is lexical, so a paraphrase with no
  shared keywords can fall under the evidence floor and refuse. That
  refusal is honest, and the citation shows its score.
- WorkOS runs on a staging environment through a custom_api connector,
  since Fly has no native WorkOS provider. The secret key lives only
  in that connector. Role permissions are enforced by this server on
  every request; WorkOS provides the sign-in door, not the permission
  check. Guest access stays open by design.
- If a connector is ever disconnected, its surface reports NOT
  CONNECTED and the local fallback is labelled as local. Nothing
  silently pretends.
- The three scenarios are demo briefs with illustrative facts. Your own
  conversation is built from your own brief.
- This is rehearsal, not legal advice. The letter says edit before
  sending, and it means it.

## Run locally

Python 3 standard library only. No pip, no build step.

```sh
python3 server.py            # PORT env, default 8080
python3 -m unittest discover -s tests -v
```

State lives in `data/standin.db` (SQLite on the local disk).

## Run on a Sprite

```sh
# inside the Sprite, from this directory
sprite-env service register http --port 8080 -- python3 server.py
```

Then make only the `http` service public, connect the five connectors
in the Fly dashboard (WorkOS through a custom_api connector to
api.workos.com with Bearer auth), grant each one to this Sprite, and
check the Proof page: every probe should read CONNECTED. The nightly
drill is a Sprite automation on a 21:00 Asia/Jakarta cron that runs
`curl -fsS -X POST http://127.0.0.1:8080/api/automation/drill` with
the owner role header, then lets the Sprite sleep again. Take a
checkpoint once the probes are green.

Optional env: `PORT`, `STANDIN_DB`, `STANDIN_PINECONE_INDEX`,
`STANDIN_WORKOS_CLIENT_ID`, `STANDIN_WORKOS_REDIRECT_URI`,
`STANDIN_DRILL_TOKEN`, `STANDIN_GATEWAY_<PROVIDER>` overrides.
