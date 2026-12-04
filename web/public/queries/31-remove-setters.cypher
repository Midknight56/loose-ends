// What if no scene set this fact? Remove only the links that set it; every scene and choice stays (run inside a transaction or on a copy). (parameter $fact)
MATCH (:Scene)-[r:SETS]->(:Fact {name: $fact}) DELETE r;
