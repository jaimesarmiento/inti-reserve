/**
 * The business the panel acts on when an account belongs to several (e.g. its
 * own business plus one it was invited to). Sent to the API as X-Business-Id;
 * without it, the API uses the oldest membership.
 */
const KEY = "inti-reserve:business";

export function selectedBusinessId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function selectBusiness(id: string | null) {
  if (id) localStorage.setItem(KEY, id);
  else localStorage.removeItem(KEY);
}
