/** The ruleset last chosen on /week. It opens on it next time, and /games scores its players by it. */
const REMEMBERED = "fk_week_profile";

export function rememberedProfile(): number | null {
  try {
    const id = Number(window.localStorage.getItem(REMEMBERED));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null; // storage blocked: the default stands
  }
}

export function rememberProfile(id: number) {
  try {
    window.localStorage.setItem(REMEMBERED, String(id));
  } catch {
    // storage blocked: the choice lasts this visit
  }
}
