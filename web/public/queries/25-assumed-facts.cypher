// Which scenes assume a fact in their text, and which scenes set that fact?
MATCH (t:Reachable)-[:ASSUMES]->(f:Fact) OPTIONAL MATCH (s:Scene)-[:SETS]->(f) RETURN t.name AS scene, f.name AS fact, collect(s.name) AS set_by ORDER BY scene, fact;
