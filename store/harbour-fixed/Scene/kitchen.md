---
type: Scene
name: kitchen
title: Kitchen
words: 19
LEADS_TO:
  - choice: Go out to the garden
    target: "[[Scene/garden]]"
  - choice: Read the note
    target: "[[Scene/keeper-note]]"
  - choice: Open the drawer
    target: "[[Scene/old-letter]]"
---

A pot has boiled dry on the stove. On the table is a folded note in the keeper's hand.

[[Read the note->keeper-note]]
[[Open the drawer->old-letter]]
[[Go out to the garden->garden]]
