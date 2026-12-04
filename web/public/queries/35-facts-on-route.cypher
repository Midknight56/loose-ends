// On the shortest route a reader can really take to this scene, which facts do they hold when they arrive? (parameter $scene; run the play walk first)
MATCH (t:Scene {name: $scene})<-[:AT]-(x:State) WITH t, min(x.depth) AS d MATCH (t)<-[:AT]-(y:State {depth: d}) WITH min(y.key) AS key MATCH (y:State {key: key}) UNWIND y.facts AS fact RETURN fact ORDER BY fact;
