// What if this scene were cut? (run inside a transaction, then roll back) (parameter $scene)
MATCH (x:Scene {name: $scene}) DETACH DELETE x;
