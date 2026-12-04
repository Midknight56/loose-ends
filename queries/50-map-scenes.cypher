// Every scene, for drawing the story map.
MATCH (s:Scene) RETURN s.name AS name, coalesce(s.title, s.name) AS title, coalesce(s.start, false) AS start, coalesce(s.ending, false) AS ending, s.body IS NULL AS missing, coalesce(s.words, 0) AS words ORDER BY name;
