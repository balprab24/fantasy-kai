"use client";

import { useEffect, useState } from "react";

/**
 * The value once it has held still for `ms`. For a question asked about whichever row is chosen: an arrow key held
 * down goes through twenty in a second, and a member has 120 reads a minute.
 */
export function useLate<T>(value: T, ms: number): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLate(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return late;
}
