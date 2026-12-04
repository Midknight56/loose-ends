// Which scenes can a reader reach that offer only choices that need a fact?
MATCH (s:Scene {start: true})-[:LEADS_TO*0..]->(g:Scene) WITH collect(DISTINCT g) AS seen UNWIND seen AS g MATCH (g)-[r:LEADS_TO]->() WITH g, collect(coalesce(r.needs, [])) AS ns WHERE all(n IN ns WHERE size(n) > 0) RETURN g.name AS scene, reduce(a = [], n IN ns | a + n) AS facts ORDER BY scene;
