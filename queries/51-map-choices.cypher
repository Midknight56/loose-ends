// Every choice, for drawing the story map.
MATCH (a:Scene)-[r:LEADS_TO]->(b:Scene) RETURN a.name AS from, b.name AS to, coalesce(r.choice, b.title, b.name) AS choice, coalesce(r.needs, []) AS needs ORDER BY from, to;
