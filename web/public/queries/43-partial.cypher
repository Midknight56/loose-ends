// Which passages hold forms the importer could not read, so a check of this story is only partial?
MATCH (s:Scene) WHERE s.unread IS NOT NULL RETURN s.name AS scene, s.unread AS unread ORDER BY scene;
