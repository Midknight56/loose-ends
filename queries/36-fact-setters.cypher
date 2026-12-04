// Which scenes set this fact? (parameter $fact)
MATCH (s:Scene)-[:SETS]->(:Fact {name: $fact}) RETURN s.name AS scene ORDER BY scene;
