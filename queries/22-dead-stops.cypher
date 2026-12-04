// Which scenes can a reader really reach that offer no choice and are not an ending? (run the play walk first)
MATCH (x:Scene)<-[:AT]-(:State) WHERE x.body IS NOT NULL AND coalesce(x.ending, false) = false AND NOT (x)-[:LEADS_TO]->() RETURN DISTINCT x.name AS scene ORDER BY scene;
