// Can a reader arrive at this scene without this fact? Gives the earliest such visit, or no row. (parameters $scene, $fact; run the play walk first)
MATCH (t:Scene {name: $scene})<-[:AT]-(x:State) WHERE NOT $fact IN x.facts WITH t, min(x.depth) AS d MATCH (t)<-[:AT]-(y:State {depth: d}) WHERE NOT $fact IN y.facts RETURN min(y.key) AS state, d AS steps;
