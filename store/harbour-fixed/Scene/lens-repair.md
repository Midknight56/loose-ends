---
type: Scene
name: lens-repair
title: Lens repair
words: 20
LEADS_TO:
  - choice: Fill the lamp
    needs:
      - has_oil
    target: "[[Scene/fill-lamp]]"
  - choice: Go down to the oil store
    target: "[[Scene/oil-store]]"
---

You wipe the salt away and clamp the crack closed. The glass is clear again. Now the lamp needs oil.

<<if $has_oil>>[[Fill the lamp->fill-lamp]]<</if>>
[[Go down to the oil store->oil-store]]
