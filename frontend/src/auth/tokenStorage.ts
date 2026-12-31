/**
 * Where the JWT lives in the browser.
 *
 * SECURITY NOTE (also in README): anything in web storage can be read by any JavaScript running on the page, so a
 * successful XSS attack could steal the token. localStorage is NOT secure storage. Safeguards used here:
 *  - sessionStorage (not localStorage): cleared when the tab closes and not shared across tabs;
 *  - short-lived access token (60 min), no refresh token to steal;
 *  - the token is only ever sent to VITE_API_BASE_URL via the Authorization header;
 *  - no passwords or other secrets are stored anywhere;
 *  - React escapes rendered text; the app never uses dangerouslySetInnerHTML.
 * A stricter design would keep the token in an HttpOnly, SameSite cookie issued by the backend (which then needs CSRF protection).
 */
const KEY = 'orderflow.accessToken';

export const tokenStorage = {
  get(): string | null {
    try { return window.sessionStorage.getItem(KEY); } catch { return null; }
  },
  set(token: string): void {
    try { window.sessionStorage.setItem(KEY, token); } catch { /* storage unavailable: the user will have to log in again */ }
  },
  clear(): void {
    try { window.sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  },
};
