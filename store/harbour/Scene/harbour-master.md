---
type: Scene
name: harbour-master
title: Harbour master
words: 33
LEADS_TO:
  - choice: Head for the market
    target: "[[Scene/market]]"
  - choice: Look at the chart on the wall
    target: "[[Scene/office-map]]"
SETS:
  - "[[Fact/boat_name]]"
---

<<set $boat_name to "Kestrel">>Mister Penhallow is shouting into a radio that only hisses back. "The Kestrel is out there with my brother on it," he says. "The keeper should have lit that lamp an hour ago."

[[Look at the chart on the wall->office-map]]
[[Head for the market->market]]
