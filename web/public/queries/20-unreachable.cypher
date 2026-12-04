// Which written scenes can no reader ever reach?
MATCH (x:Scene) WHERE NOT x:Reachable AND NOT x:BrokenLink RETURN x.name AS scene ORDER BY scene;
