---
type: Scene
name: clerk
title: Clerk
words: 17
LEADS_TO:
  - choice: Go to the ferry office
    target: "[[Scene/ferry-office]]"
SETS:
  - "[[Fact/has_permit]]"
---

<<set $has_permit to true>>"The ferry could reach the point by sea," the clerk says, and signs a permit for you.

[[Go to the ferry office->ferry-office]]
