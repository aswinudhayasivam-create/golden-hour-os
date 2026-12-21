# Scoring weights: what justifies each number

The router in `src/logic.js` awards a trauma surgeon 40 points, a CT 30, any ICU bed 15,
a ventilator 5, and blood at 4 points a unit up to 24. It then subtracts the ETA times 2.5
for a CRITICAL patient. Nothing justified those numbers, and they were not neutral: they
decided which hospital the demo sent the patient to. This document gives each term a basis,
marks the ones that remain a judgement, and reports what happens to the destination when
they move.

## The problem with the current numbers

Three things are wrong with them, in order of how much they matter.

1. **Blood dominates, and blood is the one term nobody publishes.** Six units of the
   patient's group is worth 24 points, more than the ICU term (15) and the ventilator term
   (5) together. In the corridor run the difference between Walajah and KCSSH is partly
   that Walajah's blood bank is published and KCSSH's is not. A quantity we cannot source
   should not be the largest single term in the score.
2. **The ETA multiplier is a hidden policy.** 2.5 says the router will accept 2.5 minutes
   of extra travel time to gain one point of capability, which is a strong claim about how
   much time matters, and it was never stated.
3. **Counts do not count.** Any ICU bed scores 15 whether the hospital has one or fifty,
   so KCSSH's 50 beds and Walajah's unpublished ward score the same.

## The basis each term can actually stand on

Tamil Nadu already writes down what a trauma centre must have. The TAEI manual defines
Level I to IV centres for the state (`S6`, a draft manual, Version a.3.1, 2017): Level I needs every major specialty in-house,
Level II needs surgeons, orthopaedists and anaesthetists in-house with an ICU and a blood
bank, Level III needs round-the-clock physicians, surgeons, an orthopaedist and an
anaesthetist with limited ICU and diagnostic capacity. The manual also defines the golden
hour it is all for (`S6`).

Internationally, the American College of Surgeons requires CT to be available 24 hours and
accessible within 15 minutes at Level I and II centres (`S16`). CT is a condition of
verification, not an optional extra.

Those sources give the ordering: surgeon and CT first, then ICU, then blood, then
ventilator. They do not give magnitudes, so the magnitudes below are expressed as minutes
of travel the router is willing to trade for the capability, and anchored where the
corridor itself gives an anchor.

| term | app weight | proposed (minutes-equivalent) | range tested | basis | status |
| --- | --- | --- | --- | --- | --- |
| trauma surgeon in-house | 40 | 25 | 15-40 | TAEI Level II requires surgeons in-house (`S6`). Without one, the patient is transferred, and on this corridor a transfer costs a median 20.5 extra road minutes (`data/corridor_transfer_arm_v2.csv`). 25 is that measured penalty, rounded up | anchored, magnitude a judgement |
| CT on site | 30 | 20 | 12-30 | ACS requires CT within 15 minutes at Level I/II (`S16`). A hospital without CT must move the patient for imaging, so the same transfer penalty applies | anchored, magnitude a judgement |
| ICU bed | 15 flat | 8 | 4-15 | TAEI Level II and III require intensive care (`S6`). A full ICU delays admission but does not force the same transfer as a missing surgeon, so it is worth less than the transfer-causing terms | judgement |
| ventilator | 5 flat | 4 | 2-6 | Part of the same ICU capability; counted separately only because a patient who needs one cannot wait for a bed to free up | judgement |
| blood | 4 per unit, cap 24 | 6 for a published blood bank, 0 otherwise | 2-8 per unit | TAEI Level II requires a blood bank (`S6`). Stock by group is not published anywhere on this corridor, so the term scores presence, not volume | judgement |
| ETA multiplier | 2.5 (CRITICAL), 1.5 | 1.0 | 1.0-3.0 | The golden hour is real (`S6`), but 2.5 was never derived. At 1.0 the trade is explicit: one extra minute of travel buys one point of capability | judgement, and the term most worth arguing about |
| stale 2-6 h penalty | 25 | 10 | 5-25 | A record between two and six hours old is still usable; it should lose to a fresh one, not be discarded | judgement |
| SERIOUS soft gate | 35 | 20 | 15-40 | A SERIOUS patient without a surgeon or CT should be deprioritised, not excluded | judgement |

The surgeon and CT weights are the two that can be anchored to something measured: the
corridor's own cost of transferring a patient between hospitals. The rest are stated
judgements, and the deck should say so rather than implying they are clinical constants.

## Does the destination survive the weights?

`scripts/weight_sensitivity.js` first checks itself: at the app's default weights it
reproduces `src/logic.js` exactly for all 360 hospital scores in the corridor run, so no
result below comes from a drifting copy. It then moves one weight at a time across its
range, and then all of them together in 2000 draws.

One weight at a time, out of 120 corridor points:

| weight moved | range | points where the destination changes (app weights) | (proposed weights) |
| --- | --- | --- | --- |
| surgeon | 15-40 | 0 | 0 |
| CT | 12-30 | 0 | 0 |
| ICU | 4-15 | 0 | 0 |
| ventilator | 2-6 | 0 | 0 |
| blood per unit | 2-8 | 7 | 0 |
| ETA multiplier | 1.0-3.0 | 12 | 2 |
| stale penalty | 5-25 | 0 | 0 |
| SERIOUS soft gate | 15-40 | 0 | 0 |

All weights together, 2000 draws: the destination changes at least once at 68.3 per cent
of draws under the app's weights and 49.6 per cent under the proposal. Across all draws and
points the split is Walajah 62.5 / KCSSH 37.5 under the app's weights, and 56.7 / 43.3
under the proposal. A destination that fails the CRITICAL gate is chosen in 0 of 240,000
evaluations, which is the gate doing its job.

What that means, said plainly:

- **The gate is robust.** No weight anywhere in these ranges sends a CRITICAL patient to a
  hospital without a surgeon and a CT.
- **The ranking between the two gate-passing hospitals is not robust.** It moves with the
  blood term and the ETA multiplier, which are the two least grounded numbers in the model.
- **The proposal is more stable than the current weights**, mainly because it stops scoring
  an unpublished blood stock.

## Recommendation

1. Score blood as presence, not units, until a stock feed exists. Say "blood bank: yes" and
   nothing more.
2. Express the ETA multiplier as 1.0 and put the capability weights in minutes, so the
   trade the router is making is legible on the slide.
3. Report the two gate-passing hospitals as a near-tie where they are within a few minutes
   of each other, rather than presenting a single winner the data cannot defend.
4. When the TAEI registry (`S14`) has outcome data, replace these judgements with measured
   effects. Until then, label them.
