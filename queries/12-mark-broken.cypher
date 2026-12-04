// Mark every scene that a choice points at but that was never written (it has no text).
MATCH (x:Scene) WHERE x.body IS NULL SET x:BrokenLink;
