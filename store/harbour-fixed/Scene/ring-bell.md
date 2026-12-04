---
type: Scene
name: ring-bell
title: Ring bell
words: 31
LEADS_TO:
  - choice: Run up the beacon hill
    target: "[[Scene/beacon-hill]]"
SETS:
  - "[[Fact/town_awake]]"
---

<<set $town_awake to true>>You pull with all your weight. The bell swings and booms over the town. Doors open. People come out with lanterns and look up at you, then at the beacon hill.

[[Run up the beacon hill->beacon-hill]]
