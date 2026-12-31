/** The league last open on My Teams, which is the one it opens on again. */
const KEY = "fk_league";

export function lastLeague(): number | null {
  try {
    const id = Number(window.localStorage.getItem(KEY));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null; // storage blocked: it opens on the first
  }
}

export function rememberLeague(id: number) {
  try {
    window.localStorage.setItem(KEY, String(id));
  } catch {
    // storage blocked: the choice lasts this visit
  }
}

export function forgetLeague() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // storage blocked: there is nothing to forget
  }
}

/** Which of a member's leagues to open: the last one, if it is still theirs, else the first. Null without any. */
export function leagueToOpen(leagues: readonly { id: number }[], last: number | null): number | null {
  return (leagues.find((league) => league.id === last) ?? leagues[0])?.id ?? null;
}
