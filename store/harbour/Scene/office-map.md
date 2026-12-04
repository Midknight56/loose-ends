---
type: Scene
name: office-map
title: Office map
words: 35
ASSUMES:
  - "[[Fact/boat_name]]"
LEADS_TO:
  - choice: Take the road to the cottage
    target: "[[Scene/cottage-road]]"
  - choice: Go down to the net shed
    target: "[[Scene/net-shed]]"
---

The chart shows the bay, the rocks, and a red line where the $boat_name always comes in. Two ways lead to Gull Point: the road past the keeper's cottage, and the shore past the net shed.

[[Take the road to the cottage->cottage-road]]
[[Go down to the net shed->net-shed]]
