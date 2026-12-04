// Which facts does the shortest route to this scene set, in order? (parameter $scene)
MATCH (s:Scene {start: true}) MATCH (t:Scene {name: $scene}) MATCH p = shortestPath((s)-[:LEADS_TO*]->(t)) UNWIND nodes(p) AS n MATCH (n)-[:SETS]->(f:Fact) RETURN n.name AS scene, f.name AS fact;
