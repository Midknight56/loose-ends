---
type: Scene
name: market
title: Market
words: 24
LEADS_TO:
  - choice: Duck into the bakery
    target: "[[Scene/bakery]]"
  - choice: Ask at the fish stall
    target: "[[Scene/fishmonger]]"
  - choice: Help with a loose rope
    target: "[[Scene/market-rope]]"
  - choice: Cross to the square
    target: "[[Scene/square]]"
---

The market stalls are half packed away. Tarps snap in the wind. A few people are still here, looking out at the dark point.

[[Ask at the fish stall->fishmonger]]
[[Duck into the bakery->bakery]]
[[Help with a loose rope->market-rope]]
[[Cross to the square->square]]
