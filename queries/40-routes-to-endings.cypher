// What is the shortest route to each ending, and how many words does a reader read on it?
MATCH (s:Scene {start: true}) MATCH (e:Scene {ending: true}) MATCH p = shortestPath((s)-[:LEADS_TO*]->(e)) RETURN e.name AS ending, size(nodes(p)) AS scenes, reduce(w = 0, n IN nodes(p) | w + coalesce(n.words, 0)) AS words, [n IN nodes(p) | n.name] AS route ORDER BY ending;
