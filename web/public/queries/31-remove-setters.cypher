// What if no scene set this fact? Remove every scene that sets it (run inside a transaction, then roll back). (parameter $fact)
MATCH (x:Scene)-[:SETS]->(:Fact {name: $fact}) DETACH DELETE x;
