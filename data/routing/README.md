# Routing inputs

One CSV per case origin. Each row is a measured drive from that origin to one hospital,
with the engine and the retrieval date recorded on the row.

The app never interpolates an ETA. If a case carries no routing set, the router uses the
seeded ETAs, and those seeds are themselves a measured set (demo-corridor.csv below), not
constants. Nothing is ever scaled to a new origin.

## demo-corridor.csv

Origin: the same Walajapet toll booth node, 12.9108435, 79.4010784, named once in
`DEMO_ORIGIN` in src/geo.js. This is the live demo's origin: src/db.js seeds the four
hospital ETAs from this file at start-up and the demo incident carries this routing set, so
the router table on the dispatch screen shows drives a reader can re-run rather than four
seeded constants. A missing or partial file stops the service instead of falling back to a
made-up minute.

Same engine and pins as the case set. The numbers were re-run on 2026-12-21 and match the
case set's minutes; the Sriperumbudur distance came back 64.25 km this run against 64.20 km
in the case set, which is OSRM's own run-to-run variation on the same query.

## retro-2025-08-23-walajah-toll.csv

Origin: the Walajapet toll booth on NH-48, OpenStreetMap node 2288704055,
12.9108435, 79.4010784. Engine: OSRM `table` service, driving profile, free-flow, no
traffic model. Destinations are the OSM hospital nodes: Walajah GHQH 12.926180, 79.356932;
CMC Vellore Ranipet 12.9376308, 79.2357002; Sriperumbudur 12.9567121, 79.9449356;
Kalaignar Centenary 13.0147972, 80.2156772.

The same numbers and the query that produced them are recorded in
public/app/cases/walajah-2025.json, which is what the case screen reads. If the pins move,
the routing set and that fixture have to be regenerated together.
