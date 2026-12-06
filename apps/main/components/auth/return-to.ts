/*
 * Where to send a user once they are signed in and onboarded, when they
 * arrived through a link that needs an account first (a Doctor invite).
 * Kept in localStorage so a magic link opened in another tab still finds it.
 * The page that set it clears it once the user reaches it.
 */

const KEY = "medisynth.return-to";

/** Remember an in-app path (e.g. `/invite/<token>`) to come back to. */
export function rememberReturnTo(path: string): void {
  if (!isInAppPath(path)) return;
  try {
    localStorage.setItem(KEY, path);
  } catch {
    // Storage unavailable (private mode): the user lands on their home.
  }
}

/** The remembered path, if any; it stays until `clearReturnTo`. */
export function returnTo(): string | null {
  try {
    const path = localStorage.getItem(KEY);
    return path && isInAppPath(path) ? path : null;
  } catch {
    return null;
  }
}

export function clearReturnTo(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

function isInAppPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}
