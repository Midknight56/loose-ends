// How big is the story?
MATCH (s:Scene) WITH count(s) AS scenes, sum(coalesce(s.words, 0)) AS words MATCH ()-[r:LEADS_TO]->() RETURN scenes, words, count(r) AS choices;
