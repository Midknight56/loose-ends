CREATE FULLTEXT INDEX `scene_text` FOR (n:`Scene`) ON EACH [n.`title`, n.`body`] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-no-stop-words',`fulltext.eventually_consistent`: false}};
CREATE CONSTRAINT `fact_name` FOR (n:`Fact`) REQUIRE (n.`name`) IS UNIQUE;
CREATE CONSTRAINT `scene_name` FOR (n:`Scene`) REQUIRE (n.`name`) IS UNIQUE;
