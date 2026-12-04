// Which scenes can a reader reach that offer no choice and are not an ending?
MATCH (s:Scene {start: true})-[:LEADS_TO*0..]->(x:Scene) WITH collect(DISTINCT x) AS seen UNWIND seen AS x WITH x WHERE x.body IS NOT NULL AND coalesce(x.ending, false) = false AND NOT (x)-[:LEADS_TO]->() RETURN x.name AS scene ORDER BY scene;
