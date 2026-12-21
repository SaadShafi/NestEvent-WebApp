/** Where to send a visitor after they sign in (set when an anonymous browser taps Buy / RSVP). */
const KEY = "nest-next";

export function rememberNext(path: string) {
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    /* storage unavailable */
  }
}

export function takeNext(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    // only same-site paths
    return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
  } catch {
    return null;
  }
}
