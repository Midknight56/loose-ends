// What is the shortest route a reader can really take into one state (a scene, holding these facts)? (parameter $key; run the play walk first)
MATCH (s:State {first: true}) MATCH (y:State {key: $key}) MATCH p = shortestPath((s)-[:STEP*0..]->(y)) RETURN [n IN nodes(p) | n.scene] AS route, reduce(w = 0, n IN nodes(p) | w + n.words) AS words, y.facts AS facts;
