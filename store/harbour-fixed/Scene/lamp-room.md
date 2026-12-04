---
type: Scene
name: lamp-room
title: Lamp room
words: 24
LEADS_TO:
  - choice: Fill the lamp with oil
    needs:
      - has_oil
    target: "[[Scene/fill-lamp]]"
  - choice: Look closely at the lens
    target: "[[Scene/lens]]"
---

The lamp room is all glass. In the middle stands the great lens, dull with salt, and under it the lamp, cold and empty.

<<if $has_oil>>[[Fill the lamp with oil->fill-lamp]]<</if>>
[[Look closely at the lens->lens]]
