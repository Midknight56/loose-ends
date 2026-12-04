---
type: Scene
name: net-shed
title: Net shed
words: 18
LEADS_TO:
  - choice: Carry the oar to the boathouse
    target: "[[Scene/boathouse]]"
  - choice: Go back to the shore
    target: "[[Scene/cliff-foot]]"
SETS:
  - "[[Fact/has_oar]]"
---

<<set $has_oar to true>>The net shed smells of tar and rope. A spare oar leans in the corner. You take it.

[[Carry the oar to the boathouse->boathouse]]
[[Go back to the shore->cliff-foot]]
