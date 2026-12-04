// One step back from the marked states: a state with a step into a marked state can still get to an ending. Returns how many were added (0 = done).
MATCH (x:State)-[:STEP]->(:CanFinish) WHERE NOT x:CanFinish WITH DISTINCT x SET x:CanFinish RETURN count(x) AS marked;
