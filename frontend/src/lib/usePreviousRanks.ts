"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Remembers where every player stood under the previously selected ruleset, so
 * the next one can say how far they moved. Deliberately client-side and
 * deliberately not persisted: the comparison is "against what I was just
 * looking at", which is a property of this session and of nothing else.
 *
 * Movement is only meaningful between two rulesets on the *same* board. When
 * the board itself changes -- another season, position or window -- the
 * baseline is dropped. Without that, switching to QBs compared QB-only ranks
 * with the overall board and called every quarterback "up one".
 *
 * `stale` rows -- the previous board, kept on screen while the next is scored --
 * are never recorded as a baseline: they belong to a board the keys no longer
 * describe, and recording them would bring that same bug back over a slow link. Nor is a list with nobody on
 * it, which is one still loading: against that, everybody is new.
 */
export function usePreviousRanks(rows: readonly { playerId: number; rank: number }[], key: string, board: string, stale: boolean) {
  const [previous, setPrevious] = useState<{ ranks: Map<number, number>; key: string } | null>(null);
  const lastKey = useRef<string | null>(null);
  const lastBoard = useRef<string | null>(null);
  const lastRanks = useRef<Map<number, number> | null>(null);

  useEffect(() => {
    if (stale || rows.length === 0) return;
    if (lastBoard.current !== null && lastBoard.current !== board) {
      setPrevious(null);
    } else if (lastKey.current !== null && lastKey.current !== key && lastRanks.current) {
      setPrevious({ ranks: lastRanks.current, key: lastKey.current });
    }
    lastKey.current = key;
    lastBoard.current = board;
    lastRanks.current = new Map(rows.map((row) => [row.playerId, row.rank]));
  }, [rows, key, board, stale]);

  return previous;
}
