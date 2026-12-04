---
type: Scene
name: town-hall
title: Town hall
words: 26
LEADS_TO:
  - choice: Talk to the clerk
    target: "[[Scene/clerk]]"
  - choice: Back to the square
    target: "[[Scene/square]]"
  - choice: Go down to the storm cellar
    target: "[[Scene/storm-cellar]]"
---

The town hall is open. The clerk is handing out blankets. In the back, the storm cellar door is open for anyone who wants to shelter.

[[Talk to the clerk->clerk]]
[[Go down to the storm cellar->storm-cellar]]
[[Back to the square->square]]
