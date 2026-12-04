---
type: Scene
name: boathouse
title: Boathouse
words: 20
LEADS_TO:
  - choice: Row out into the bay
    needs:
      - has_oar
    target: "[[Scene/row-out]]"
  - choice: Go back to the slipway
    target: "[[Scene/slipway]]"
---

Inside the boathouse there is one small rowing boat, dry and sound. The way out to the water is clear.

<<if $has_oar>>[[Row out into the bay->row-out]]<</if>>
[[Go back to the slipway->slipway]]
