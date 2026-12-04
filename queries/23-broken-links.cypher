// Which choices point at a scene that was never written?
MATCH (a:Scene)-[r:LEADS_TO]->(x:BrokenLink) RETURN x.name AS scene, collect(DISTINCT a.name) AS from ORDER BY scene;
