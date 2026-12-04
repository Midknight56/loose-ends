// Which choices lead into this scene, and from where? (parameter $scene)
MATCH (a:Scene)-[r:LEADS_TO]->(t:Scene {name: $scene}) RETURN a.name AS from, coalesce(r.choice, t.title) AS choice, coalesce(r.needs, []) AS needs ORDER BY from;
