# Deck changes, exact text

Two rules govern the wording, and they outrank the numbers.

**Unverified is not absent.** Never write "no CT" or "no surgeon" against a named hospital.
Write "unverified" or "not evidenced". A notice that omits a scanner does not mean the
hospital has none, and a public deck must not make a claim about a real institution that the
sources cannot support. The gate refusing a hospital on an unverified record is the product
working, not a statement about that hospital.

**Real names, simulated data.** Real facility names never sit next to simulated availability,
on-call timestamps or incident data without a label, and the no-live-routing and 112 notices
stay visible in the app, the video and the deck.

Self-contained. Every block names the slide, quotes the text to find, and gives the text to
put in its place. Nothing else on the slide changes. Line breaks in the source file may fall
differently from the quotes below; match on the words, not the wrapping.

The deck referred to is `WizTech_GoldenHourOS_PitchDeck.pdf` (12 slides). The idea submission
deck has the same table on its scoring page but was already submitted, so nothing there is
changed.

Two decisions sit above this document. If the app keeps its specification fixtures, use
Option A on slide 7. If the app moves to the sourced rows, use Option B. The rest of the
changes apply either way.

---

## Slide 7, "Nearest is not right"

### Option A: the app keeps its four specification fixtures

Add this caption directly under the router screenshot, above the two columns headed
"Nearest is not right" and "Blocked is not stopped":

> Demo fixtures from the master specification, not real hospitals. The corridor results on
> the next slide use the three real hospitals on this stretch, with sourced capability data.

Then append this sentence to the formula line at the foot of the slide, keeping the formula
itself unchanged:

> Prototype weights, not clinical constants: see the sensitivity note on the next slide.

Do not describe 40, 30, 15, 5, 24 or 2.5 anywhere on the slide as clinical or evidence-based.
They are the prototype's defaults.

### Option B: the app moves to the sourced rows

Replace the whole hospital table (the rows Arogya Trauma, District Govt, Metro
Multispeciality, City General, with their ETA, score and gate columns) with this table,
which is one real corridor point, chainage 40.5 km, from `data/corridor_gate_real.csv`:

| HOSPITAL | ETA | GATE | WHY |
| --- | --- | --- | --- |
| GH Sriperumbudur | 8.0 min | FAIL | Nearest by 28 minutes. 53 beds plus a 50-bed critical care block opened Nov 2026 with an accident ward and an emergency OT. CT and surgical cover are unverified, not absent, so the gate cannot send a CRITICAL patient there |
| KCSSH Guindy | 36.2 min | PASS | 1,000 beds, 50 ICU. Surgeon and CT assumed, and labelled as assumptions |
| GHQH Walajah | 44.8 min | PASS | 330 beds; CT, blood bank and ventilator published; GOI-funded trauma centre |

Replace the screenshot caption "Dispatch router, CRITICAL case / live build, mock adapter
(SIMULATED)" with:

> Corridor run, CRITICAL case, real facilities and real road times

Replace the two explanatory columns with:

> **Nearest is not right.** Sriperumbudur is 8 minutes away and fails the gate on CT, which
> was sanctioned in December 2024 and is not confirmed installed.
>
> **Blocked is not stopped.** When no hospital passes, the ambulance still goes to the scene
> and the destination stays PENDING for dispatch. 112 is never delayed.

Replace the formula line with:

> score = surgeon 25 + CT 20 + ICU 8 + ventilator 4 + blood bank 6, minus ETA in minutes.
> Weights are minutes of travel the router will trade for a capability, not clinical
> constants.

---

## Slide 8, "Impact and feasibility"

Find this paragraph at the foot of the slide:

> 63% of 120 sampled corridor points: nearest has no trauma surgeon and no CT. At those 76,
> this routing is a median 13.4 min faster than nearest-then-transfer with no handover wait,
> 28.4 min faster with a 15-min handover; faster at all 120 points, slower at none. Real OSRM
> road times, capability seeded, handover wait stated, not measured, so the figures are a
> floor.

Replace it with:

> 49% of 120 sampled corridor points, 59 of them over the 49 km nearest the Sriperumbudur
> taluk hospital: the nearest hospital's record evidences neither a trauma surgeon nor a CT.
> The gate sends those 59 to a hospital that has both, a median 20.5 minutes further and at
> most 36.8. Against nearest-then-transfer the routing is a median 21.7 minutes faster with
> no handover wait and 36.7 minutes faster with a 15-minute handover. At the other 61 points
> the gate and the nearest hospital are the same facility, so the arms are identical at zero
> wait and the handover wait is a straight loss. Real OSRM road times, real facilities,
> capability sourced or marked as an assumption, handover wait stated and not measured.

Leave the following paragraph ("These are proposed goals for the pilot, not results...")
unchanged.

If the 6 h box on this slide carries a sub-line, change it from "older hospital data is
excluded by the router" to:

> older hospital data is excluded by the router; between 2 h and 6 h it loses 10 points

Only do that last change if the app adopts the proposed weights. With the current weights the
number is 25, not 10.

---

## Slide 9, "Novelty and precedent"

Find this sentence at the foot of the slide:

> Honest scope: an assembly of known parts with one rule changed, not a new mechanism. No
> accuracy or outcome claim is made anywhere in this deck.

Replace it with:

> Honest scope: the pattern is not new, and this deck does not claim it is. What is new is
> the record behind the decision: dated, sourced, decaying on a stated rule, with a gate that
> refuses a hospital on the age of its record rather than on the record itself. No accuracy
> or outcome claim is made anywhere in this deck.

Leave the prior-art panel and the three precedent cards exactly as they are.

---

## Slide 12, "Team"

Find:

> Anbuselvan R, Team Leader · Monish N · Manoj P · Aswin Udhaya Sivam

Replace with:

> Aswin Udhaya Sivam, Team Leader · Anbuselvan R · Monish N · Manoj P

This matches the Unstop registration, which has Aswin Udhaya as Team Leader and the team
marked "Teammates (4/4) - Your team is complete".

---

## README.md, line 21 to 22

Find:

> Tamil Nadu recorded 67,526 accidents and 18,449 deaths, the highest accident count of any
> State for the sixth year running.

Replace with:

> Tamil Nadu recorded 67,526 accidents and 18,449 deaths, the highest accident count of any
> State in 2024 and 13.8 per cent of the national total.

The MoRTH report supports the count and the share. It does not support "the sixth year
running"; the CAG reading of the same report calls it the seventh consecutive year, so the
streak is dropped rather than corrected.

---

## Slide 3, "Why it matters"

This slide currently rests on national and state totals. Add one corridor line, directly
under the "Source: MoRTH, Road Accidents in India 2024..." line and above the three columns
headed "The bystander freezes", "The wrong hospital", "The unprepared hospital":

> On the 98 km of NH-48 this pilot covers: 46 black spots, and 786 accidents in under four
> years and 79 people killed. NHAI data obtained under RTI.

Source: `S17`. The stretch NHAI measured is Maduravoyal to Walajahpet, which is 98 km against
our 102 km from Guindy; say "the 98 km of NH-48 this pilot covers" and do not imply the two
lengths are identical.

---

## Slide 11, "Deployment and cost"

This is the slide the organiser's scalability and cost component (5 of 100) turns on, and it
currently has no figure on it. Add this paragraph at the foot of the "WHAT IT COSTS" column,
under "crews to adopt it":

> The one capital item this corridor needs is already sanctioned: the CT at Sriperumbudur,
> Rs 3.22 crore. What the pilot adds is a record on systems the state already runs, the DMRHS
> facility list and the TAEI registry, and a confirmation habit at shift change.

Sources: `S5`, `S2`-`S4`, `S14`. If the column has room for a second line:

> For context, six-laning 70 km of the same corridor was let at Rs 1,187.62 crore.

Do not add a sticker or printing cost. There is no quote behind one, and a made-up figure on
this slide is exactly what the rubric's cost component would catch.


---

## The ETA ceiling, and which number to publish

The app now leaves the destination PENDING when the ETA is past a ceiling: 45 minutes for
CRITICAL, 60 for SERIOUS, 90 for MINOR. Every corridor figure in this document is published
without the ceiling, because a ceiling turns a comparison of destinations into a count of
refusals. State that in the footnote if the numbers go on a slide.

On this corridor the ceiling changes nothing. The furthest gate destination across the 120
points is 44.8 minutes, so with the ceiling on, 0 points are blocked. `scripts/scoring.js`
accepts `{ etaCeiling: true }` and `scripts/corridor_real.js` reports the count, so the claim
is checkable rather than asserted.

---

## Ten slides

The organiser recommends 10 slides or fewer and ours is 12. Two merges lose no claim:

- **Slide 4 (prior art, named) into slide 9 (novelty and precedent).** They answer the same
  question, and slide 9 already restates the three precedents. One slide: what exists, what
  this adds, what it does not claim.
- **Slide 10 (feasibility and adoption) into slide 11 (deployment and cost).** Who owns it,
  who confirms, what it costs and what we ask is one argument, and it is the slide the
  organiser's cost component reads.

That is 12 to 10 without dropping anything. If either merge ends up cramped, keep 12: a
correct 12 is better than a squeezed 10, and the ten is a recommendation.


---

## Where every number comes from

| number in the deck | value | file |
| --- | --- | --- |
| corridor points | 120 | data/crash_points.csv |
| points where the nearest hospital's record evidences neither a surgeon nor a CT | 59 (49%) | data/corridor_gate_real.csv, column nearest_unverified_surgeon_or_ct |
| chainage range of those points | 14.9 km to 64.3 km | same file, column chainage_km |
| median and maximum detour to the gate | 20.5 min, 36.8 min | same file, proposed_minutes minus nearest_minutes |
| faster than nearest-then-transfer, no handover | median 21.7 min | data/corridor_transfer_arm_v2.csv, difference_wait0_free_flow_minutes |
| faster with a 15-minute handover | median 36.7 min | same file, plus 15 |
| points where the gate and the nearest hospital agree | 61 | data/corridor_gate_real.csv |
| real facility table on slide 7, Option B | ETA 8.0 / 36.2 / 44.8, all pass or fail as shown | data/corridor_gate_real.csv, row P048 |
| corridor black spots and accidents, slide 3 | 46 black spots; 786 accidents and 79 deaths, Jan 2019 to Sep 2022 | data/sources.csv, S17 |
| sanctioned CT cost, slide 11 | Rs 3.22 crore | data/sources.csv, S5 |
| six-laning cost, slide 11 | Rs 1,187.62 crore for 70 km | data/sources.csv, S17 |

## Check before it ships

1. The word "seeded" should not appear next to a corridor number anywhere in the deck.
2. No slide should say the routing is faster at all 120 points. It is faster at 59, identical
   at 61 with no handover wait, and slower at 61 with any handover wait.
3. If slide 7 keeps the fixtures, the caption from Option A must be on the slide. The four
   institutions are specification fixtures, not real facilities, and a panel can check that in
   a minute.
4. Every capability claim in the deck must be either cited in `data/sources.csv` or written
   as an assumption. `data/capability_evidence.csv` is the list of which is which.
