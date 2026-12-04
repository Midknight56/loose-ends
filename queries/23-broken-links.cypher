// Which choices point at a scene that was never written (a scene with no text)?
MATCH (a:Scene)-[:LEADS_TO]->(x:Scene) WHERE x.body IS NULL RETURN x.name AS scene, collect(DISTINCT a.name) AS from ORDER BY scene;
