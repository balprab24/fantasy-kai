"use client";

import { useState } from "react";

/**
 * The latest value, or while `holding` the last one from before. A headline speaks for the rows on
 * screen, and while the next board loads those are still the last board's: saying the new board's
 * words over them would crown a running back among the receivers.
 *
 * `value` is a flat object, compared field by field. Adjusted during render, the way React documents
 * for state derived from a changing input.
 */
export function useSettled<T extends object>(value: T, holding: boolean): T {
  const [settled, setSettled] = useState(value);
  if (!holding && (Object.keys(value) as (keyof T)[]).some((key) => value[key] !== settled[key])) setSettled(value);
  return holding ? settled : value;
}
