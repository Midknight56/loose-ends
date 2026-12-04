// Which scenes can a reader reach, but never get from them to any ending? (run 10 and 11 first: they mark the scenes)
MATCH (x:Reachable) WHERE NOT x:CanEnd AND x.body IS NOT NULL AND (x)-[:LEADS_TO]->() RETURN x.name AS scene ORDER BY scene;
