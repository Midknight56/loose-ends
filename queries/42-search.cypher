// Which scenes hold these words? (parameter $q, for example: lamp oil)
MATCH (s:Scene) SEARCH s IN (FULLTEXT INDEX scene_text FOR $q LIMIT 10) SCORE AS score RETURN s.name AS scene, s.title AS title, round(score, 2) AS score ORDER BY score DESC, scene;
