/** The ruleset last chosen on any page: every page without one in its address scores by it (`useSelectedProfile`). */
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

export function forgetProfile() {
  try {
    window.localStorage.removeItem(REMEMBERED);
  } catch {
    // storage blocked: there is nothing to forget
  }
}
