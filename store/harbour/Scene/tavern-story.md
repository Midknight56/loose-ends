---
type: Scene
name: tavern-story
title: Tavern story
words: 32
LEADS_TO:
  - choice: Thank him and go
    target: "[[Scene/square]]"
SETS:
  - "[[Fact/heard_story]]"
---

<<set $heard_story to true>>"There was somebody moving on the gallery," the sailor says, "up by the lamp. Then the light was gone." He drains his cup. "Whoever it was, they did not light it again."

[[Thank him and go->square]]
