// Mark every scene that has some way to an ending.
MATCH (e:Scene {ending: true})<-[:LEADS_TO*0..]-(x:Scene) WITH DISTINCT x SET x:CanEnd;
