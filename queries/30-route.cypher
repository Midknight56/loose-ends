// What is the shortest route from the start to a scene? (parameter $scene)
MATCH (s:Scene {start: true}) MATCH (t:Scene {name: $scene}) MATCH p = shortestPath((s)-[:LEADS_TO*]->(t)) RETURN [n IN nodes(p) | n.name] AS route, reduce(w = 0, n IN nodes(p) | w + coalesce(n.words, 0)) AS words;
