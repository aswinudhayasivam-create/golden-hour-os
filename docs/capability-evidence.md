# Capability evidence: what is sourced, what is assumed

Every capability field carries a status and a source ID from `data/sources.csv`.

## Which file is which

There is one ledger, and two derived views of it. If they ever disagree, the ledger wins.

| file | what it is | used by |
| --- | --- | --- |
| `data/capability_evidence.csv` | the ledger: one row per facility per field, with a status, a source ID and what would verify it | this document; anyone checking a claim |
| `data/capability_seed_sourced.csv` | the per-hospital view that matches the app seed in `src/db.js`, four facilities | the app's seed and the deck's router table |
| `data/capability_sourced.csv` | the three-government-hospital view on the sampled corridor | `scripts/corridor_real.js`, `scripts/weight_sensitivity.js` |

CMC Vellore Ranipet is in the first two and not the third, because the corridor run samples
the three government hospitals the DMRHS district lists place on this stretch, and CMC sits
about 11 km past the corridor's western end. That is a scope difference, not a disagreement:
no field about a facility is recorded with two different values in any of the three files.

`data/capability_seed.csv` is a different thing again: it is the master specification's
fixture seed (City General, Metro Multispeciality, Arogya Trauma Centre, District Govt), kept
only so `scripts/analyze_corridor.js` can reproduce the earlier comparison run. None of those
four is a real facility, and the app no longer runs on them.

## What was wrong with the fixture seed

`data/capability_seed.csv` describes four institutions: City General Hospital, Metro
Multispeciality, Arogya Trauma Centre and District Govt Hospital. None of the four is a real
facility on this corridor: they are specification fixtures, not surveyed institutions.
Their capabilities, ICU counts, ventilator counts, blood stock per group and ETA were
invented, and so were the people who "confirmed" them: Nurse Priya, Dr. Rao, Dr. Meena and
Staff Kumar. That is what the judges meant by seeded data, and it cost impact marks twice.

The app no longer runs on them. `src/db.js` seeds four real facilities, with the status
columns below.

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

That is the gap the product exists to close, and it is why the six-hour freshness rule and the
shift-change confirmation are not decoration. It is also why this document marks so many
fields as assumptions: not because nobody looked, but because the state does not publish them.

## The four facilities

### Kalaignar Centenary Super Speciality Hospital, Guindy (`city`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds | 1,000 | sourced | S7, S8 |
| operating theatres | 15 | sourced | S8 |
| ICU beds | 50 | sourced | S7 (S24 describes 175; see note) |
| trauma surgeon in-house | unverified | unverified | no duty roster published |
| CT on site | yes | evidenced | S24 |
| blood bank | unknown | not published | none |
| ventilators | unknown | not published | none |

The hospital opened on 15 June 2023 with 1,000 beds and 15 operating theatres (`S7`, `S8`).
The CT is evidenced: the PWD Policy Note 2024-25 describes Block C as having 15 operation
theatres and 175 ICU beds and as "equipped with investigations like CT and MRI" (`S24`), and
the Health Minister cited CT scan volumes in 2024. On ICU beds the two published figures
differ: 50 modern ICU beds were reported at the first anniversary (`S7`), while the PWD note
describes 175 in Block C (`S24`). The lower, dated figure is used, and ICU scores on presence
only, so the difference changes no routing outcome.

No public source evidences an in-house trauma surgeon there, so the surgeon stays unverified.
What would verify it: the radiology equipment list and the casualty duty roster.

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

### CMC Vellore, Ranipet Campus (`arogya`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds (campus) | 1,122 | sourced | S22 |
| trauma operating theatres | 6 | sourced | S12, S22 |
| ward and ICU beds in the trauma facility | 112 combined | sourced | S12, S22 |
| trauma surgeon | yes, with a named head | evidenced | S22, S23 |
| CT on site | yes, 128-slice | evidenced | S12, S22 |
| blood bank | unknown | not published | none |
| ventilators | unknown | not published | none |

This is the only facility on the corridor where both gate fields are evidenced. CMC describes
the Ranipet campus as a Level 1 trauma care facility with a dedicated ambulance entry, six
trauma operation theatres, a radiology suite, 112 ward and ICU beds and 24-hour on-site trauma
teams (`S12`, and the 2025-26 year book, `S22`). The centre is headed by general surgeon
Dr Sukria Nayak, named in The Hindu's report on it opening (`S23`).

Two limits on that. It evidences a service and its named head, not a shift roster, so it does
not prove a surgeon is in theatre at any given hour. And CMC is a private trust hospital: it
does not appear in the central list of 196 NPPMT&BI trauma care facilities (Rajya Sabha
Unstarred Question 2048, 10 March 2026), so its "Level 1" is its own designation, not a
government one. Both facts belong on the row rather than in a footnote.

### Government Head Quarters Hospital, Walajah (`district`)

| field | value used | status | source |
| --- | --- | --- | --- |
| beds | 330 | sourced | S1 |
| CT scan | yes | evidenced | S1, S25 |
| blood bank | yes | sourced | S1 |
| ventilator | yes | sourced | S1 |
| full lab, 108 ambulance, mortuary, generator | yes | sourced | S1 |
| trauma care designation | GOI-funded DMS list, TAEI manual p.106 | sourced | S6 |
| trauma surgeon in-house | unverified | unverified | the designation evidences a trauma centre, not a duty roster |
| ICU beds | unknown | not published | none |

The state's own facility page for this hospital lists the CT, the blood bank, the
ventilator, a full-fledged lab and a 108 ambulance (`S1`), and The Hindu reported the rebuilt
block at the hospital with "additional facilities like CT scan, X-ray and pharmacy" in June
2025 (`S25`). The TAEI manual lists "Dist. Head Quarters Hospital, Wallajah, Vellore" among
the hospitals under DMS funded by the Government of India for trauma care, at page 106 (`S6`).
That manual is a draft, Version a.3.1, dated 2017: a nine-year-old designation, and worth
dating wherever it is cited.

Designation is not a duty roster, so the surgeon stays unverified. The one staffing document
found points the other way: the DMRHS statement of doctors' positions in the Chief Civil
Surgeon cadre, as on 6 October 2026, lists the general surgery post at Walajapet under
"Specialty vacancy". A vacancy statement is not a roster either, so this neither evidences a
surgeon nor proves there is none.

## What could not be sourced at all

| what we wanted | why it matters | what would verify it |
| --- | --- | --- |
| in-house trauma surgeon, hour by hour | it is the hard gate | casualty duty roster, or the district's on-call list |
| ICU bed count and free beds | the third term in the score | ICU census from the hospital console, which is the pilot |
| ventilator count | the fourth term | same |
| blood units by group | currently the largest single term in the score | blood bank stock register, or a state stock feed |
| NABH or NABL accreditation for these facilities | an independent quality signal | NABH's public register; not verified in this pass, and no claim is made either way |
| whether Sriperumbudur's sanctioned CT is installed | it decides 56 of 120 corridor points | one call to the hospital, or the district health officer's equipment return |

## The corridor run

`scripts/corridor_real.js`, same 120 crash points as the seeded run, the three government
hospitals on the sampled corridor, real OSRM road times. CMC Ranipet is not in this run: it
is about 11 km past the corridor's western end, so it appears in the app seed and the deck's
router table but not in the 120-point sample.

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

## What this changes in the app

1. The seed in `src/db.js` carries these four rows with the status columns below, and every
   row names its source rather than a person.
2. `eta_minutes` in the seed is still a fixed fixture value per hospital (12, 8, 14 and 15
   minutes). ETA is a property of the incident, not the hospital: in the corridor run it comes
   from OSRM, and in the app it should come from the routing engine for the incident's own
   origin. Until that lands, the router table's ETA column is illustrative and the deck should
   say so.
3. Blood should score as presence, not units, until a stock feed exists. See
   `docs/scoring-weights.md`.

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
- The corridor comparison is published without the app's ETA ceiling (45 minutes for
  CRITICAL). With the ceiling on, 0 of the 120 points change: the furthest gate destination
  on this corridor is 44.8 minutes. `scripts/scoring.js` takes `{ etaCeiling: true }` if a
  reader wants to check that.
