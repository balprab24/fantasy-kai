/**
 * Loading the week's whole projection board: every page, so the name search can run in the
 * browser over the loaded rows (docs/projections-slice-6-plan.md D6.2), as the season board's does.
 * A real week is a few hundred ranked rows (R3, week 13: 413 under Half PPR), so two or three
 * requests at the API's cap of 200.
 *
 * Pure (the request is passed in) so `tests/week-board.test.ts` can drive it with fake pages.
 */
import type { ProjectionBoard, ProjectionRow } from "./types";

/** The board with every page's rows in the API's order; the envelope is the first page's. */
export interface WeekBoard extends Omit<ProjectionBoard, "page"> {
  rows: ProjectionRow[];
  /** The ranked rows the API counted; equal to `rows.length` once loaded. */
  total: number;
}

/**
 * A later page disagreed with the first: the job wrote new rows between requests. Thrown rather
 * than splicing two different boards together; the query's one retry loads a consistent board.
 */
export class BoardChangedError extends Error {
  constructor() {
    super("The projections changed while loading.");
    this.name = "BoardChangedError";
  }
}

/** Every page of the board, in order, from `get(page)`. */
export async function loadWeekBoard(get: (page: number) => Promise<ProjectionBoard>): Promise<WeekBoard> {
  const first = await get(0);
  const rows: ProjectionRow[] = [...first.page.content];
  for (let n = 1; n < first.page.totalPages; n++) {
    const next = await get(n);
    if (
      next.state !== first.state ||
      next.generatedAt !== first.generatedAt ||
      // A new forecast moves the points, and so the order, without a new projection.
      next.signalsAsOf !== first.signalsAsOf ||
      next.page.total !== first.page.total
    ) {
      throw new BoardChangedError();
    }
    rows.push(...next.page.content);
  }
  if (rows.length !== first.page.total) throw new BoardChangedError();
  const { page, ...envelope } = first;
  return { ...envelope, rows, total: page.total };
}
