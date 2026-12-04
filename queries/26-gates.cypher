// Which reachable scenes offer only choices that need a fact?
MATCH (g:Reachable)-[r:LEADS_TO]->() WITH g, collect(coalesce(r.needs, [])) AS ns WHERE all(n IN ns WHERE size(n) > 0) RETURN g.name AS scene, reduce(a = [], n IN ns | a + n) AS facts ORDER BY scene;
