---
type: Scene
name: oil-store
title: Oil store
words: 18
LEADS_TO:
  - choice: Climb the stairs
    target: "[[Scene/stairs]]"
SETS:
  - "[[Fact/has_oil]]"
---

<<set $has_oil to true>>The oil store is full of tall cans. You fill a small can and take it with you.

[[Climb the stairs->stairs]]
