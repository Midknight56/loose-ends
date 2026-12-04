---
type: Scene
name: gallery
title: Gallery
words: 35
ASSUMES:
  - "[[Fact/keeper_name]]"
LEADS_TO:
  - choice: Go into the lamp room
    target: "[[Scene/lamp-room]]"
---

You come out on the gallery around the top of the tower. $keeper_name is sitting against the wall, her ankle twisted under her. "The lens," she gasps. "I slipped. You have to light it for me."

[[Go into the lamp room->lamp-room]]
