// Which facts does the story need or assume, but no scene ever sets?
MATCH (f:Fact) WHERE NOT ()-[:SETS]->(f) OPTIONAL MATCH (a:Scene)-[r:LEADS_TO]->() WHERE f.name IN coalesce(r.needs, []) OPTIONAL MATCH (t:Scene)-[:ASSUMES]->(f) RETURN f.name AS fact, collect(DISTINCT a.name) AS needed_at, collect(DISTINCT t.name) AS assumed_at ORDER BY fact;
