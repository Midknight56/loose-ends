---
type: Scene
name: ferry-office
title: Ferry office
words: 21
LEADS_TO:
  - choice: Board the ferry
    needs:
      - has_permit
    target: "[[Scene/ferry]]"
  - choice: Go back to the square
    target: "[[Scene/square]]"
---

The ferry is tied up at the end of the quay, its engine running. The ferryman taps a sign: PERMITS ONLY.

<<if $has_permit>>[[Board the ferry->ferry]]<</if>>
[[Go back to the square->square]]
