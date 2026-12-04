// Close the states just walked from and open the ones just found. Returns how many are open now (0 = the walk is done).
MATCH (s:State) WITH s, s.fresh AS f SET s.open = f, s.fresh = false RETURN sum(CASE WHEN f THEN 1 ELSE 0 END) AS open;
