---
type: Scene
name: dock
start: true
title: Dock
words: 38
ASSUMES:
  - "[[Fact/boat_count]]"
LEADS_TO:
  - choice: Take the cliff path
    target: "[[Scene/cliff-foot]]"
  - choice: Run to the harbour master
    target: "[[Scene/harbour-master]]"
  - choice: Climb the harbour wall
    target: "[[Scene/harbour-wall]]"
  - choice: Cut through the market
    target: "[[Scene/market]]"
  - choice: Check the slipway
    target: "[[Scene/slipway]]"
SETS:
  - "[[Fact/boat_count]]"
---

<<set $boat_count to 6>>The lighthouse on Gull Point has gone dark. Out past the harbour wall, $boat_count fishing boats are still on the water, and the wind is rising. You are the youngest hand on the dock. Somebody has to do something.

[[Run to the harbour master->harbour-master]]
[[Cut through the market->market]]
[[Take the cliff path->cliff-foot]]
[[Check the slipway->slipway]]
[[Climb the harbour wall->harbour-wall]]
