---
type: Scene
name: cliff-path
title: Cliff path
words: 38
LEADS_TO:
  - choice: Keep climbing
    target: "[[Scene/cliff-top]]"
  - choice: Follow the edge into the fog
    target: "[[Scene/fog-1]]"
  - choice: Take the goat track
    target: "[[Scene/goat-track]]"
---

The cliff path is steep and the wind pushes at your back. Fog is rolling in from the sea. The path splits: up toward the cliff top, into the fog along the edge, or onto a goat track.

[[Keep climbing->cliff-top]]
[[Follow the edge into the fog->fog-1]]
[[Take the goat track->goat-track]]
