// Which scenes can a reader reach, but never get from them to any ending?
MATCH (x:Reachable) WHERE NOT x:CanEnd AND NOT x:BrokenLink AND (x)-[:LEADS_TO]->() RETURN x.name AS scene ORDER BY scene;
