// Which scenes use this fact, in their text or in a choice that needs it? (parameter $fact)
MATCH (t:Scene) WHERE (t)-[:ASSUMES]->(:Fact {name: $fact}) OR EXISTS { MATCH (t)-[r:LEADS_TO]->() WHERE $fact IN coalesce(r.needs, []) } RETURN t.name AS scene ORDER BY scene;
