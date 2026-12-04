// Mark every scene a reader can reach from the start.
MATCH (s:Scene {start: true})-[:LEADS_TO*0..]->(x:Scene) WITH DISTINCT x SET x:Reachable;
