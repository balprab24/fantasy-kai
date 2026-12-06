/**
 * The name search both boards share: the season board (`components/RankingsBoard.tsx`) and the
 * week's projections (`/week`). One rule in one place, so the two searches cannot drift apart,
 * pure and import-free so `node --test` loads it directly.
 *
 * Case-, accent- and punctuation-insensitive. Apostrophes and periods are dropped rather than
 * spaced, so "jamarr" finds Ja'Marr Chase and "aj brown" finds A.J. Brown; hyphens become spaces,
 * so "amon ra" finds Amon-Ra.
 */
export function searchKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // combining accents, split off by NFD
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toLowerCase();
}

/**
 * Whether `name` contains `needle`, a query already passed through {@link searchKey}. Spaces are
 * ignored as a second chance, so "amonra" and "de von" still land.
 */
export function nameMatches(name: string, needle: string): boolean {
  const hay = searchKey(name);
  return hay.includes(needle) || hay.replaceAll(" ", "").includes(needle.replaceAll(" ", ""));
}
