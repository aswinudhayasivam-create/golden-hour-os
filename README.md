**Live demo: https://golden-hour-os-hywk.onrender.com** — press **Replay** on the Dispatch screen first; the app opens on an empty Dispatch screen, and the Hospital console and Admin views read the incident Replay loads.

# Golden Hour OS — backend (and the page it serves)

Scan. Guide. Route. Save. Emergency care that saves crash victims.

This is the Node 22 + Express 4 + `node:sqlite` backend for the master specification,
built to the Section 11 API contract with the Section 13 schema and seed data. The
frontend in `public/` is the team's page with one layer changed: its API client now
speaks this contract instead of the old Flask service. The layout, the triage flow and
the router screens are unchanged; the only other edits are seven display strings and the
tab title, which still read "Golden Hour OS".

## Theme and problem

Theme 3, Emergency Care that Saves Crash Victims, Road Safety Innovation Challenge and
Hackathon 2027, IIT Madras. Three delays cost lives after a crash: a bystander who does
not know what to report, an ambulance routed to the nearest hospital rather than one
that can treat the injury, and a receiving team that learns the condition when the
doors open. MoRTH reports 4,87,707 road accidents and 1,77,175 deaths in India in 2024,
a severity of 36.3 deaths per 100 accidents. Tamil Nadu recorded 67,526 accidents and
18,449 deaths, the highest accident count of any State for the sixth year running.

## What it does and who uses it

A decision chain, not an SOS app. A bystander scans a QR sticker on the vehicle,
answers four observable questions in Tamil or English, and the system computes a
severity score, sends an ambulance to the scene, and picks a destination gated on
hospital capability rather than distance. The receiving hospital gets an ATMIST card
before the ambulance arrives and can acknowledge it. Four roles, four views of one
incident: bystander (no login), dispatcher (control room), hospital staff (bound to one
facility), admin. It strengthens 112 and 108 and does not replace them; a human
dispatcher can always override with a recorded reason.

On novelty, stated plainly: CarediiumX Response is already in early access and puts the
crew's condition, vitals and ETA on an ER dashboard with a named acknowledgement, and
RESQ holds Indian patent application IN202641135387A (filed 12 Nov 2026) for matching
specialised beds and locking admission. This build does not claim that pattern is new.
What it adds is the dated, sourced capability record and the gate that decides from it.

## How it works

One API, responses shaped per role on the server. React 18 front end, Node 22 and
Express 4, SQLite via `node:sqlite`, JWT HS256 with scrypt. The router scores each
hospital on surgeon, CT, ICU, ventilator, blood stock and ETA, then applies the
freshness rule and the CRITICAL hard gate. Every score, gate, override, reroute and
acknowledgement goes to the audit log.

The path through it: the QR page opens an incident, which stamps detection; the four
answers go to `POST /incidents/current/triage`, which clamps them, computes E+V+M and
the severity band (severe bleeding or breathing difficulty forces CRITICAL), records
the guidance time and runs the router. The router filters by the hard gate for
CRITICAL, scores every hospital, ranks, and either sets a destination and sends the
ATMIST pre-alert or leaves the destination PENDING with a blocked reason. The hospital
console reads the same incident through its own role-shaped snapshot and
`POST /pre-alerts/:id/acknowledge` closes the loop. A capability edit re-runs the router
at once and cancels any pre-alert that no longer applies. A blocked case can be
escalated; on the deadline the supervisor alarm fires and the nearest fresh hospital is
taken as a labelled stabilise-then-transfer default. Every transition lands in the
audit log with a timestamp.

## Replay results

The app's worked scenario is one synthetic incident at NH-48 km 112, with the four real
facilities and their sourced capability rows. Press **Replay** on the Dispatch screen. The
gate selects CMC Vellore Ranipet at the seeded 14 minutes, the only row whose surgeon and CT
are both evidenced; Sriperumbudur is nearest at the seeded 8 minutes and fails the gate on
both fields, Kalaignar fails on the surgeon row, and Walajah is excluded because the demo
stamps its row 7.5 hours old.

A distance-only rule would send that patient to Sriperumbudur, the nearest facility. This is a
replay on the seeded capability rows and the seed's fixed minutes, not a field measurement and
not a road-time comparison; the road-time comparison is the corridor run below.

## Corridor run: real road times, seeded capability

To test the router against real geography instead of the demo's fixed minutes, we sampled
crash points along NH-48 between Guindy (Chennai) and Walajapet and routed each one to the
four seed hospitals with the public OSRM demo server (`router.project-osrm.org`, driving
profile, `/table` with duration and distance) on 20 December 2026. The demo server does not
expose a version endpoint, so the engine version could not be recorded; the run is
reproducible with the three scripts below.

- **120 crash points**, placed on the OSRM road polyline rather than on a straight line,
  about 0.85 km apart over 102.1 km of road, with the spacing jittered by a seeded PRNG
  (mulberry32, seed 20261220) so the same command always produces the same 120 points.
- **4 facilities**, anchored to real corridor town coordinates from OpenStreetMap
  (Nominatim): Chennai Guindy, Sriperumbudur, Ranipet and Walajapet, listed in
  `data/corridor_facilities.csv`. The seed's hospital names are demo institutions, so these
  are real town coordinates on the corridor, not surveyed hospital addresses.
- **Results** in `data/osrm_duration_matrix.csv` (seconds and metres, every point to every
  facility) and `data/corridor_gate_comparison.csv` (nearest by road time against the app's
  own gate, scored by `src/logic.js` itself).

What it shows. By road time the nearest facility was City General at 15 of the 120 points,
Metro Multispeciality at 61 and District Govt at 44; Arogya was never the nearest. On the
seeded capability rows only Arogya passes the CRITICAL hard gate, because District's row is
7.5 h old and the six hour rule excludes it. So the gate destination differs from the
nearest facility at all 120 points, and at 76 of them (63%) the nearest facility has
neither a trauma surgeon nor a CT. The gate's detour past the nearest facility has a median
of 22.3 minutes and a maximum of 74.7. If District's row were fresh the gate would agree
with the nearest facility at 44 points and the median detour would fall to 20.3 minutes.

**What the routing saves.** Where the gate sends the patient somewhere other than the
nearest hospital, what is that worth? Modelled on the same OSRM times: at each point, the
nearest hospital first and a transfer from there to the gate hospital, against going
straight to the gate hospital. Every leg is a real OSRM road time, including the four
facility-to-facility legs. The handover wait at the first hospital is an assumption, so it
is kept out of the figures rather than folded into them, and it enters linearly: each
minute of wait adds a minute to the nearest-then-transfer arm. At zero wait our routing
reaches definitive treatment sooner at all 120 points and later at none, by a median of
3.7 minutes over all points and 13.4 minutes over the 76 where the nearest hospital has
neither a surgeon nor a CT, with a maximum of 46.5. A 15 minute handover makes those
medians 18.7 and 28.4. Where the nearest hospital could actually treat, the 44 western
points nearest District Govt, the difference is under four minutes, so the saving sits
where the nearest hospital cannot treat the injury.

This models the routing rule, not the clinical outcome. It gives the nearest-then-transfer
arm the benefit of the doubt: it charges only the road legs plus the stated wait, and
nothing for a hospital without a surgeon or a CT failing to stabilise the patient, which is
the harm the minutes do not capture.

Read this with two caveats. The capability fields are still the seed's: only the travel
times are real, and they are free-flow OSRM times with no traffic model. And this is the run
that first showed the need for an ETA ceiling, now in the router at 45 minutes for CRITICAL:
at the Chennai end the gate sent a CRITICAL patient 79 minutes down the corridor, past three
nearer hospitals, which is why the ceiling exists.

Reproduce:

```bash
node scripts/sample_crash_points.js   # 120 points -> data/crash_points.csv
node scripts/osrm_matrix.js           # OSRM durations -> data/osrm_duration_matrix.csv
node scripts/analyze_corridor.js      # nearest vs gate -> data/corridor_gate_comparison.csv
node scripts/transfer_arm.js          # nearest-then-transfer vs direct -> data/corridor_transfer_arm.csv
```

## Demo and pitch links

- Repository (source of this README): https://github.com/aswinudhayasivam-create/golden-hour-os
- Live demo (Render, free tier: the first load after idle takes about 30 seconds): https://golden-hour-os-hywk.onrender.com
  - On the Dispatch screen press **Replay** to load the worked scenario. The Hospital console and Admin views read that same incident, so open them after it; sign in with a demo login below if you want the JWT path instead of the demo header.
- Demo video, 2:21, 1920x1080, narrated, with burned-in captions so it also reads with sound off: `golden-hour-os-demo-v5.mp4`, linked from the submission entry (sha256 cef37061450619a04ff9aa9c0f83381c4e4abd842ce6e2955d65a9df25eab10d). An earlier silent 1:58 cut exists and should not be used; it shows the old build with the fixture hospitals.
- Pitch deck, 13 slides: `WizTech_GoldenHourOS_PitchDeck_v5.pdf` and `.pptx`, in this folder. This is the current deck.
- Idea submission deck, the earlier round, unchanged: https://drive.google.com/file/d/1ZqK2RxZuqT7qDwjlyob2B0YdkIOl24Tp/view
- Submission folder: https://drive.google.com/drive/folders/1bG2WqgYCFTl1R0blY0iaSEXisi3Jlthd

## Team

Wiz Tech, Madras Institute of Technology, Anna University: Aswin Udhaya Sivam,
Anbuselvan R, Manoj P, Monish N. The front end in `public/team/` is the team's React
build. Its source was recovered from the team's own shipped bundle into `frontend/` (see
below), and the only behaviour changes are its API client and the display strings above. The
backend in this repository was built to the team's master specification.

## Run it

```bash
npm install
npm test              # 42 tests: Section 17 checkboxes as automated tests, plus exact-boundary guards
npm start             # http://localhost:4000  (app + API on the same origin)
```

Environment (see `.env.example`): `PORT`, `JWT_SECRET`, `ALLOW_DEMO_ROLE_HEADER`,
`ESCALATION_DEADLINE_MS`, `DB_PATH`. Defaults are demo-safe; set a real `JWT_SECRET`
and `ALLOW_DEMO_ROLE_HEADER=false` for anything real.

## What is served

| Path | What |
| --- | --- |
| `/`, `/#/dispatch`, `/#/hospital`, `/#/admin`, `/#/qr/:token` | the team's React build (`public/team/`), hash routing |
| `/assets/*` | that build's JS and CSS |
| `/api/*` | the Section 11 contract, exactly as the team frontend calls it |
| `/*` | the same contract at the root, for the tests and our own page |
| `/app/` | our own page, kept separately (`public/app/`), with `/app/qr/:token` |

The canonical submission is the team's build at `/` (`public/team/`); `/app/` is our own
page, kept for the fixture replay and not part of the demo path. Both mounts answer the
same contract, so a judge can call either.

`ALLOW_DEMO_ROLE_HEADER=true` is set only so the no-login demo works on the free tier;
with it off, every staff call needs a JWT and the bystander page still works.

`GET /api/health` and `GET /health` both answer. The team's client sends `X-Role`
(plus `X-Hospital-Id` for the hospital role) and `Authorization: Bearer` when it has
signed in; both are honoured.

## Fixtures for our page

`node scripts/record-fixtures.js` drives the service through seven demo steps and
records every role's snapshot into `public/app/fixtures.js`. Opening our page with
`?mock=1` replays them behind the identical adapter with a SIMULATED banner. Re-record
after any change to the API or the seed.

## Demo users

| user | password | role |
| --- | --- | --- |
| dispatch | `GoldenHour!Dispatch1` | dispatch |
| hospital | `GoldenHour!Hospital1` | hospital (CMC Vellore Ranipet Campus) |
| admin | `GoldenHour!Admin1` | admin |

Passwords live here only; change them before any real deployment. With
`ALLOW_DEMO_ROLE_HEADER=true` the page's `X-Role` header is accepted so the no-login
demo works; set it to `false` and unauthenticated staff calls return 403.

## Demo status on the deployed instance

Each visitor gets a fresh session: a cookie and an in-memory database seeded on first request, reset after 20 idle minutes and evicted after 60, capped at 150. So the router table is fresh when a judge opens it, and one visitor's incident is never another's. The six-hour freshness rule still applies inside a session: keep one alive for more than six hours and every row ages out, the router blocks rather than selecting a hospital, and a re-confirm in the Hospital console (any edit resets that row's freshness) brings the table back. That is the rule doing its job, not a fault.

## What is real and what is simulated

Real: the service, the SQLite database, the triage maths, the router, the ATMIST
pre-alert and acknowledgement, role-shaped responses, the audit log, idempotent
alerts, the escalation timer.

Real, in the corridor run only: the road times and crash-point positions in `data/`, from
OSRM on the public demo server, 20 December 2026.

Simulated and labelled: crash detection, GPS, the hospital and ambulance seed data,
family SMS, volunteer alerts, the district reply, the schematic map, Medical ID
contents. Severity is a GCS-style triage screen, not a diagnosis. Nothing contacts
112/108.

## Capability data

`data/capability_seed.csv` is the master specification's fixture seed: City General, Metro
Multispeciality, Arogya Trauma Centre and District Govt. None of the four is a real facility.
It is kept only so `scripts/analyze_corridor.js` can reproduce the earlier comparison run. The
app's real seed is `src/db.js`, and its per-hospital view is
`data/capability_seed_sourced.csv`.
Freshness is stored as an age in hours because the seed stamps it relative to database
creation; a production feed would carry an absolute confirmation timestamp.

## Known limits

- A hospital row with no ETA would produce a NaN score and scramble the ranking.
  It is unreachable: `eta_minutes` is `NOT NULL` in the schema, the seed always
  supplies it, and the capability endpoint never touches it. It is recorded here
  rather than guarded, because defaulting a missing ETA would silently rank a
  hospital the router knows nothing about. If ETA ever becomes editable or
  importable, guard it at that boundary.
- The demo clock and ETAs run at x30. Metrics are measured in real seconds from
  event timestamps, so a slow, human-paced run reports larger numbers than a
  scripted one.
- Multiple patients requests a second ambulance and records it: the incident carries
  `extraAmbulance` and `extraAmbulanceId`, and an `extra_ambulance` alert plus an audit
  line record the request, or record honestly that no unit was free. That unit is not
  separately routed: it has no destination and no ATMIST of its own. It is a request
  for another unit to the same scene, not a parallel incident.
- The ETA ceiling is a hard stop, and it is blunt. A CRITICAL patient whose best eligible
 destination is more than 45 minutes away (60 for SERIOUS, 90 for MINOR) is left PENDING
 for a dispatcher rather than routed. The ceiling does not fall back to a nearer eligible
 hospital inside the limit; it stops and names that nearer hospital in the blocked reason.
 Sending the choice to a human with the reason on screen is deliberate, but falling back to
 the nearest in-ceiling hospital would be a defensible default too, and is not implemented.

## Contract

Section 11 of the master specification. `GET /state?role=` returns a full role-shaped
snapshot; every action returns one too. Bystander responses carry no blood group or
stock, no ATMIST, no routing breakdown and no log — enforced server-side and covered
by a test. The bystander page is a hash route, `/#/qr/:token`. The server also answers
`/qr/:token`, `/dispatch`, `/hospital` and `/admin` with the same app shell, so a printed
sticker or a bookmark does not 404, but the app reads `location.hash`: a bare path such as
`/qr/demo-tn-048` renders the home screen, and the working URL is `/#/qr/demo-tn-048`.

## Deploy (Render, free tier)

The repository root must be this folder: `package.json`, `src/`, `public/`, `schema.sql`,
`render.yaml` and `tests/` sit at the top level. `render.yaml` is the source of truth for
the deploy settings:

| Setting | Value |
| --- | --- |
| runtime / plan | node / free |
| build command | `npm install --omit=dev` |
| start command | `node src/server.js` |
| health check path | `/health` |
| `NODE_VERSION` | `22.24.0` |
| `JWT_SECRET` | generated by Render |
| `ALLOW_DEMO_ROLE_HEADER` | `true` (demo bridge for the no-login page; `false` in production) |
| `ESCALATION_DEADLINE_MS` | `20000` (10 demo-minutes at the page's x30 clock) |
| `DB_PATH` | `/tmp/golden-hour.db` |

Steps: this folder is the repository `aswinudhayasivam-create/golden-hour-os`, so in Render
choose **New → Blueprint** and pick that repo (or a Web Service with the settings above).
Free tier has no persistent disk, so the SQLite file is rebuilt from the seed on every
restart, and the service sleeps after about 15 minutes idle: open the URL once before a
demo, because the first load takes roughly 30 seconds to wake.

## Evidence, weights and the real corridor (21 December 2026)

The seeded capability table is a specification fixture, not evidence: none of the four seed
institutions is a real facility on this corridor, and the people named as confirmers are
fixtures too. What replaces it is in `data/sources.csv` (28 sources), `data/capability_evidence.csv` (every field with a
status and a source), `data/capability_seed_sourced.csv` (the four facilities as the app seeds
them), `data/capability_sourced.csv` (the three government hospitals the corridor run samples)
and `docs/capability-evidence.md`. Tamil Nadu publishes facility lists,
bed strength, a facilities list for some hospitals and equipment sanctions. It does not
publish in-house surgical cover, ICU or ventilator counts, blood stock or confirmation
timestamps for any hospital on this corridor, which is why some fields are marked as
assumptions with a named verifier rather than filled in.

**The corridor run on real facilities.** `scripts/corridor_real.js` reruns the 120 crash
points against the three general hospitals the DMRHS district lists place on this stretch:
Kalaignar Centenary Super Speciality Hospital at Guindy, Government Hospital Sriperumbudur,
and Government Head Quarters Hospital Walajah (`data/corridor_facilities_real.csv`). Real
OSRM road times, same points, sourced capability. The result: at 59 of 120 points the nearest
hospital's record evidences neither a trauma surgeon nor a CT, the 49 km from chainage 14.9
to 64.3 nearest the Sriperumbudur taluk hospital; the gate diverts those 59 a median 20.5
minutes further, maximum 36.8. Sriperumbudur itself is no longer a bare taluk hospital: a
50-bed critical care block with accident wards, an emergency operating theatre, a laboratory
and a blood storage room opened there on 18 November 2026. The block does not evidence a CT
either way, and neither does any other public source. If the
CT sanctioned in December 2024 is installed and staffed, only 3 points still divert, median
2.9 minutes. The corridor section above is the earlier run on seeded capability and is kept
for comparison.

**Weights.** `docs/scoring-weights.md` gives each weight a basis, marks the ones that remain
a judgement, and reports `scripts/weight_sensitivity.js`: the gate never picks a hospital
without a surgeon and a CT across 240,000 evaluations, but the choice between the two
gate-passing hospitals moves with the blood term and the ETA multiplier, the two least
sourced numbers in the model. The current weights also send the ambulance 8.6 minutes
further than the alternative at four corridor points, on the strength of a blood stock
figure nobody publishes.

**Counterfactual, extended.** `scripts/transfer_arm_v2.js` adds the ambulance-to-scene leg
(9.48 minutes, the 108 average response time to a road traffic accident in Tamil Nadu) and
bounds traffic with three multipliers instead of claiming traffic-aware times: free flow,
1.25, and Chennai's 2025 average congestion of 58.6 per cent as an upper bound. The handover
wait stays out of the totals and is shown as a table.

Reproduce:

```bash
node scripts/corridor_real.js        # real facilities -> data/osrm_matrix_real.csv, data/corridor_gate_real.csv
node scripts/transfer_arm_v2.js      # scene leg and traffic bands -> data/corridor_transfer_arm_v2.csv
node scripts/weight_sensitivity.js   # weight sensitivity -> data/weight_sensitivity.csv
```


## Scalability and cost

What runs today, and what it would take to run one corridor.

- **One service, no managed database.** Node 22 serves the API and the built frontend from the same origin. State is SQLite via `node:sqlite`, rebuilt from the seed on restart, so the demo costs nothing to host on Render's free tier; the only price is a ~30 s cold start after 15 minutes idle.
- **Demo state is per visitor, not shared.** Each visitor gets a cookie and its own in-memory database (`src/sessions.js`), seeded on first request, reset after 20 minutes idle, evicted after 60, capped at 150 sessions. That is a demo affordance, not a scaling claim: it exists so one judge's incident is never another judge's.
- **Per crash the request path makes no external calls.** Triage insert, router arithmetic over four facility rows, pre-alert write: all synchronous, all in the same process. The Admin metrics report those durations in real seconds at 0.1 s resolution, which is why a scripted replay shows 0.0 s.
- **The schema is written to move.** `schema.sql` maps epoch-ms to `timestamptz`, 0/1 to `boolean` and JSON text to `jsonb` by design, so Postgres plus stateless replicas behind a load balancer is a configuration change and a session store, not a rewrite.
- **The one per-event cost at pilot scale is messaging.** Family SMS and volunteer alerts are simulated today; a real gateway is charged per message. Routing, pre-alert and capability freshness are compute this service already does.
- **Freshness is the scaling lever.** Hospitals push their own capability through `PATCH /hospitals/:id/capability`, which resets the row's freshness and re-runs the router at once. A corridor pilot adds hospital terminals, not engineers.

## Capability is three-state

`trauma_surgeon` and `ct` are stored as `yes`, `no` or `unverified`. Unverified means no public confirmation was found either way, which is not the same as `no`: a notice that does not list a scanner does not say the hospital lacks one. A CRITICAL patient does not pass a hard gate on an unverified capability - we cannot vouch for the one thing the injury needs - but the reason text always says "unverified", the facility stays in the router table with its score, and a dispatcher can still override with a recorded reason. That is the product's own thesis: act on what you can vouch for, and say what you cannot.

A facility confirms its capability at shift change and at a mid-shift check, so no two confirmations are more than four hours apart; the six-hour window is the rule, and that protocol is what keeps it from emptying the table.

## Frontend source

`frontend/` is the app: Vite + React 19, built into `public/team`, which the service serves at `/`. The app module there was recovered from the team's shipped minified bundle (jsx calls back as JSX, components named) and is now maintained by hand.

```bash
cd frontend
npm install
npm run build     # writes ../public/team
```

The API client lives in the same module: every staff call sends the demo role header or a JWT, the bystander triage post carries the QR sticker token, and the Admin screen can switch to a local mock adapter for offline demos.
