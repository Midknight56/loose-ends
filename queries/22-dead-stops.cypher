// Which reachable scenes offer no choice and are not marked as an ending?
MATCH (x:Reachable) WHERE NOT x:BrokenLink AND coalesce(x.ending, false) = false AND NOT (x)-[:LEADS_TO]->() RETURN x.name AS scene ORDER BY scene;
