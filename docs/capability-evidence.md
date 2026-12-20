# Capability evidence: what is sourced, what is assumed

This replaces the seeded capability table. Every field now carries a status and a source
ID from `data/sources.csv`; the machine-readable version is `data/capability_sourced.csv`
and the long form is `data/capability_evidence.csv`.

## What was wrong with the seed

`data/capability_seed.csv` described four institutions: City General Hospital, Metro
Multispeciality, Arogya Trauma Centre and District Govt Hospital. None of the four is a real
facility on this corridor: they are specification fixtures, not surveyed institutions.
Their capabilities, ICU counts, ventilator counts, blood stock per group and ETA were
invented, and so were the people who "confirmed" them: Nurse Priya, Dr. Rao, Dr. Meena and
Staff Kumar. That is what the judges meant by seeded data, and it cost impact marks twice.

The seed is still what the app runs on. Replacing it changes routing outcomes and the
tests that assert them, which belongs with whoever is fixing the app, not with a data
task. What is here is the record the app should carry, and the corridor run that uses it.

## What the Tamil Nadu government publishes, and what it does not

It publishes, per facility: existence and type (`S2`, `S3`), finalised bed strength (`S4`),
a facilities list for some institutions (`S1`), press releases when equipment is sanctioned
(`S5`), and the trauma-care framework with the hospitals funded under it (`S6`).

It does not publish, for any hospital on this corridor:

- whether a trauma surgeon is in-house at a given hour;
- ICU bed count, or how many are free;
- ventilator count;
- blood units by group;
- a confirmation timestamp for any of the above.

That is the gap the product exists to close, and it is why the six-hour freshness rule and
the shift-change confirmation are not decoration. It is also why this document marks so
many fields as assumptions: not because nobody looked, but because the state does not
publish them.

## The three facilities on this stretch of NH-48

The DMRHS district lists place exactly three general hospitals on or next to the corridor
between Guindy and Walajapet. Every other institution in Kancheepuram and Ranipet districts
is off the corridor: Kancheepuram and Walajabad sit inland, and Arakkonam, Arcot, Kalavai and
Sholingar are beyond or away from this stretch (`S2`, `S3`).

### Kalaignar Centenary Super Speciality Hospital, Guindy (`city`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds | 1,000 | sourced | S7, S8 |
| operating theatres | 15 | sourced | S8 |
| ICU beds | 50 | sourced | S7 |
| trauma surgeon in-house | unverified | unverified | no duty roster published; presence assumed in the run |
| CT on site | unverified | unverified | no equipment list published; presence assumed in the run |
| blood bank | unknown | not published | none |
| ventilators | unknown | not published | none |

The hospital opened on 15 June 2023 with 1,000 beds and 15 operating theatres, and reported
50 modern ICU beds at its first anniversary (`S7`, `S8`). No public source evidences a CT or
an in-house trauma surgeon there, so both are unverified. The run assumes them present
because a super-specialty hospital of this size with a neurosurgery department and 24-hour
emergency care would not function without them, and the state tender for an intraoperative CT
for that department points the same way. That is an assumption, not a finding, and the deck
says so. What would verify it: the radiology equipment list and the casualty duty roster.

### Government Hospital, Sriperumbudur (`metro`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds | 53 | sourced | S4, S5 |
| accident and emergency block | yes | sourced | S5 |
| critical care block | 50 beds, opened 18 November 2026 | sourced | S20, S21 |
| ICU beds | 50 | sourced | S20 |
| accident wards | 18 beds and 9 beds | sourced | S20 |
| emergency operation theatre, laboratory, blood storage room, 7-bed dialysis | yes | sourced | S20 |
| CT on site | unverified | unverified | included in the December 2024 sanction; the November 2026 block lists digital X-ray and USG, not CT |
| trauma surgeon in-house | unverified | unverified | no staffing statement published |
| ventilators | unknown | not published | none |

This is the important one, and it changed on 18 November 2026, four weeks before this run.
The hospital was established in 1952, sits directly on NH-48, handles about 838 outpatients
and 51 inpatients a day, and is the nearest hospital for roughly 49 km of the corridor. On
6 December 2024 the state sanctioned Rs 3.22 crore for a CT scan and dialysis under the
World Bank-funded TNHSRP (`S5`). On 18 November 2026 the Chief Minister inaugurated a 50-bed
critical care block there, Rs 23.75 crore: an 18-bed and a 9-bed accident ward, an emergency
operation theatre, a laboratory, a blood storage room, digital X-ray, ultrasound and a 7-bed
dialysis unit (`S20`, `S21`). So the hospital is no longer a bare taluk hospital: it can
receive, X-ray, operate and hold a patient.

What the record still does not evidence, either way, is a CT. The November 2026 block lists
digital X-ray and ultrasound, not CT, and no source says whether the sanctioned scanner is
installed. That is not the same as the hospital having none, and this document does not claim
it does. The run scores the record as it stands, which is the conservative reading, and
reports a second scenario in which the scanner is confirmed, because that single fact moves
more of the corridor than any weight.

### Government Head Quarters Hospital, Walajah (`district`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds | 330 | sourced | S1 |
| CT scan | yes | sourced | S1 |
| blood bank | yes | sourced | S1 |
| ventilator | yes | sourced | S1 |
| full lab, 108 ambulance, mortuary, generator | yes | sourced | S1 |
| trauma care designation | GOI-funded DMS list | sourced | S6 |
| trauma surgeon in-house | unverified | unverified | the designation evidences a trauma centre, not a duty roster; presence assumed in the run |
| ICU beds | unknown, presence assumed | assumption | none published |

The state's own facility page for this hospital lists the CT, the blood bank, the
ventilator, a full-fledged lab and a 108 ambulance (`S1`). The TAEI manual lists the
District Head Quarters Hospital, Wallajah among the hospitals funded for trauma care under
the Government of India scheme (`S6`). Designation is not a duty roster, so the surgeon
stays an assumption.

## What could not be sourced at all

| what we wanted | why it matters | what would verify it |
| --- | --- | --- |
| in-house trauma surgeon, hour by hour | it is the hard gate | casualty duty roster, or the district's on-call list |
| ICU bed count and free beds | the third term in the score | ICU census from the hospital console, which is the pilot |
| ventilator count | the fourth term | same |
| blood units by group | currently the largest single term in the score | blood bank stock register, or a state stock feed |
| NABH or NABL accreditation for these three | an independent quality signal | NABH's public register; not verified in this pass, and no claim is made either way |
| whether Sriperumbudur's sanctioned CT is installed | it decides 56 of 120 corridor points | one call to the hospital, or the district health officer's equipment return |

## The corridor run on these facilities

`scripts/corridor_real.js`, same 120 crash points as the seeded run, three real facilities,
real OSRM road times:

- nearest facility: KCSSH 17 points, Sriperumbudur 59, Walajah 44;
- the nearest hospital's record evidences neither a trauma surgeon nor a CT at 59 of 120 points, every point
  from chainage 14.9 km to 64.3 km, which is the stretch nearest the Sriperumbudur taluk
  hospital;
- the gate sends the patient somewhere other than the nearest hospital at those same 59
  points, with a median detour of 20.5 minutes and a maximum of 36.8;
- if Sriperumbudur's sanctioned CT is installed and staffed, only 3 points still divert,
  with a median detour of 2.9 minutes and a maximum of 5.7. The critical care block opened in
  November 2026 is why: with an ICU, an operating theatre and a blood store already there, a
  scanner is the last thing standing between that hospital and the gate.

That last line is the most useful number in the package: one scanner at one hospital removes
almost all of the corridor's diversion. It is also the sharpest thing to say to a panel,
because it is a procurement decision the state has already taken and not finished.

## What this changes in the app, when someone applies it

1. `data/capability_seed.csv` and the seed in `src/db.js` should carry the three real rows,
   with `last_confirmed_by` replaced by the publishing source (`DMRHS facility list`,
   `DIPR press release 2146`) rather than a person's name.
2. The `eta_minutes` column in the seed is itself invented: 5, 8, 12 and 15 minutes fixed
   per hospital. ETA is a property of the incident, not the hospital. In the corridor run
   it comes from OSRM; in the app it should come from the routing engine.
3. Blood should score as presence, not units, until a stock feed exists. See
   `docs/scoring-weights.md`.
4. `src/app.js:76` sets `allergyWarning: 'Penicillin (simulated Medical ID)'` in a fixture.
   The label is honest, but an allergy that no patient ever reported should not appear in a
   clinical demo at all. One-line change, for the app owner.

## Unverified is not absent

Every capability field here is one of three things: evidenced by a named source, evidenced as
unknown, or not evidenced either way. The third is not a claim of absence. A notice that does
not mention a scanner does not mean there is no scanner; a roster that is not published does
not mean there is no surgeon. Writing "no CT" against a named government hospital would be a
claim about a real institution that these sources cannot support, and this document does not
make it.

The run still has to choose a value, so it states its assumptions (`RUN_ASSUMED` in
`scripts/scoring.js`): a capability the record does not evidence is scored as not available,
which is conservative and is exactly what the gate is for. The point of the product is that
the record ages and the hospital confirms it, so an unverified field becomes a verified one
at shift change. The gate refusing a hospital on an unverified record is the system working,
not a statement about that hospital.

The same discipline applies in the app: real facility names must never sit next to simulated
availability, on-call timestamps or incident data without a label, and the no-live-routing
and 112 notices stay visible wherever a facility or a destination is shown.

## Limits

- Coordinates are OpenStreetMap nodes (`S15`), not surveyed gates. A hospital entrance can
  be a few hundred metres from its node, which is under a minute on these legs.
- Road times are free-flow OSRM. Traffic is bounded, not modelled: see
  `docs/scoring-weights.md` and `data/corridor_transfer_arm_v2.csv`.
- Freshness is assumed current for every row, because the state publishes no timestamp.
- The corridor comparison is published without the app's new ETA ceiling (45 minutes for
  CRITICAL). With the ceiling on, 0 of the 120 points change: the furthest gate destination
  on this corridor is 44.8 minutes. `scripts/scoring.js` takes `{ etaCeiling: true }` if a
  reader wants to check that.
