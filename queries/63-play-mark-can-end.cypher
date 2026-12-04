// Mark the states where the reader stands at an ending. (run the play walk first; then run 64 until it returns 0)
MATCH (e:State {ending: true}) SET e:CanFinish RETURN count(e) AS marked;
