---
type: Scene
name: cottage
title: Cottage
words: 36
LEADS_TO:
  - choice: Go out to the garden
    target: "[[Scene/garden]]"
  - choice: Go into the kitchen
    target: "[[Scene/kitchen]]"
SETS:
  - "[[Fact/keeper_name]]"
---

<<set $keeper_name to "Ada Wren">>The door opens before you knock. It is not the keeper but her sister, who is staying with her. "Ada Wren went up to the light at sunset," she says. "She has not come back down."

[[Go into the kitchen->kitchen]]
[[Go out to the garden->garden]]
