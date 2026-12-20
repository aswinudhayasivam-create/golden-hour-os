# The two rubric components nobody has argued

The organiser's own rubric (coers.iitm.ac.in/road-safety-hackathon-2027) scores 100 across
eight components. Two of them have had no argument behind them anywhere in the deck or the
repository: problem understanding and evidence (10) and scalability and cost (5). This
document is the argument, and it says where the evidence stops.

Nothing here quotes a score. Every number below is either from a named source in
`data/sources.csv` or from our own run in `data/`.

## Problem understanding and evidence (10)

What the deck has now is national and state statistics: 4,87,707 accidents and 1,77,175
deaths in India in 2024, 67,526 and 18,449 in Tamil Nadu (`S11`). Those establish that the
problem is large. They do not establish that this corridor has it, and a panel is entitled
to ask.

What the corridor itself has, from NHAI data obtained under RTI (`S17`):

- the 98 km Maduravoyal to Walajahpet section has **46 black spots**;
- between January 2019 and September 2022 that section had **786 accidents, 79 deaths, 209
  grievously injured and 552 minor injuries**;
- on that arithmetic an accident-prone zone falls roughly every 2 km, and there is about one
  accident a day on the stretch;
- "black spot" is not our adjective: it is the Union government's term for a 500 m section
  with five fatal or grievous accidents, or ten deaths, in three calendar years;
- the state's own district table records **911 accidents and 283 deaths in Ranipet district
  in 2023** (`S18`), and NHAI is installing railings at 13 named black spots on the highway
  in Ranipet, Vellore and Tirupattur (`S19`).

What our own run adds, measured rather than quoted: on this corridor, at **59 of 120 sampled
points over 49 km**, the nearest hospital's record evidences neither a trauma surgeon nor a CT,
and the nearest hospital that has both is a **median 20.5 minutes** further (`data/
corridor_gate_real.csv`). That is a primary measurement of the corridor's geography against
its published capability, not a statistic borrowed from a report.

What is still missing, and how cheap it would be to get:

| missing | why it matters | cheapest route |
| --- | --- | --- |
| crash-level data for this corridor: time of day, vehicle type, injury pattern | tells you when and where the capability gap bites | district police or the TAEI registry (`S14`); the registry already holds scene-to-rehabilitation records |
| how many trauma patients each of the three hospitals actually receives | the difference between a hospital that exists and one that treats | one week of casualty registers at three hospitals |
| whether Sriperumbudur's sanctioned CT is installed | it decides 56 of the 120 corridor points | one call, or the district health officer's equipment return |

One caveat the deck should carry rather than hide: the NHAI black-spot list for Ranipet and
Vellore names spots near the CMC campus at Melvisharam and near Walajah (`S19`), both of
which are capable facilities in our run. Crashes are not spread evenly along the corridor,
and the middle stretch's exposure is not published separately. Do not imply a uniform
distribution of crashes.

## Scalability and cost (5)

What scales without new infrastructure:

- **The inventory already exists.** The DMRHS publishes facility lists and bed strength for
  every district (`S2`, `S3`, `S4`). The capability record is a layer on a published source,
  not a new inventory, and the same three fields work at any facility type.
- **The state already runs the platform.** The TAEI Registry is a statewide digital trauma
  registry with 108 integration and a unique TAEI ID per patient (`S14`). The capability
  record slots into an existing system and an existing habit, the shift-change confirmation.
- **No new hardware.** The bystander page is a browser page with no install. The technical
  shape of the service, its hosting and its migration path are described in the README and
  owned there; this document does not restate them.
- **The corridor is one instance of 38 districts.** Nothing in the record is specific to
  NH-48 except the facility rows.

What it costs, where a real figure exists:

- the equipment that removes most of the diversion on this corridor, a CT at Sriperumbudur,
  was sanctioned at **Rs 3.22 crore** (`S5`);
- for context, six-laning 70 km of the same corridor was let at **Rs 1,187.62 crore** (`S17`);
  the capability record is not in that class of spend;
- the fleet that would use the destination decision is **1,353 ambulances and 66
  first-responder bikes** (`S9`), already deployed and already GPS-fitted.

What is not costed, and should not be presented as if it were:

- QR stickers, printing and the dispatch-desk integration have no quotes;
- the operational cost of confirmation, in staff minutes per shift, is unmeasured;
- there is no vendor pricing and no paid API anywhere in the build.

The honest one-line position for the deck: the capital item this corridor needs is a scanner
the state has already sanctioned; what the pilot adds is a record and a confirmation habit on
top of systems that already exist, which is why the ask is a corridor and three months rather
than a procurement.

## Suggested slide text

Slide 11, deployment and cost. Add under the "What it costs" column:

> The one capital item this corridor needs is already sanctioned: the CT at Sriperumbudur,
> Rs 3.22 crore. What the pilot adds is a record on systems the state already runs, the
> DMRHS facility list and the TAEI registry, and a confirmation habit at shift change.

Slide 3, why it matters. Add under the three numbers:

> On the 98 km of NH-48 this pilot covers: 46 black spots, and 786 accidents in under four
> years and 79 people killed. NHAI data obtained under RTI.
