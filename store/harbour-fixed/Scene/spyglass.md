---
type: Scene
name: spyglass
title: Spyglass
words: 29
ASSUMES:
  - "[[Fact/boat_count]]"
LEADS_TO:
  - choice: Climb down to the square
    target: "[[Scene/square]]"
---

Through the spyglass you count the boats you can find: there should be $boat_count, but you only see the lamps of four. The lighthouse door at Gull Point stands open.

[[Climb down to the square->square]]
