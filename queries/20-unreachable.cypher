// Which written scenes can no reader ever reach from the start?
MATCH (s:Scene {start: true})-[:LEADS_TO*0..]->(x:Scene) WITH collect(DISTINCT x) AS seen MATCH (y:Scene) WHERE NOT y IN seen AND y.body IS NOT NULL RETURN y.name AS scene ORDER BY scene;
