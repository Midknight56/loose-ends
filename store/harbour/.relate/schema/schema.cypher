CREATE CONSTRAINT `fact_name` FOR (n:`Fact`) REQUIRE (n.`name`) IS UNIQUE;
CREATE CONSTRAINT `scene_name` FOR (n:`Scene`) REQUIRE (n.`name`) IS UNIQUE;
