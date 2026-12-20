// A browser fragment is not sent in HTTP requests. Retain query support for
// access emails that were already issued before the fragment format.
export function accessUrlToken(href: string) {
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const hasFragmentToken = fragment.has("token");
  const values = hasFragmentToken ? fragment.getAll("token") : url.searchParams.getAll("token");
  const token = values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : "";
  const hadToken = hasFragmentToken || url.searchParams.has("token");
  url.searchParams.delete("token");
  if (hasFragmentToken) {
    fragment.delete("token");
    url.hash = fragment.toString();
  }
  return { token, replacementUrl: hadToken ? url.pathname + url.search + url.hash : null };
}

// Pilot invitations are always fragment-only. Never accept an HTTP-visible
// query token; remove either spelling from the browser address bar.
export function pilotInviteUrlToken(href: string) {
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const values = fragment.getAll("invite");
  const hadQuery = url.searchParams.has("invite");
  const token = !hadQuery && values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : "";
  url.searchParams.delete("invite");
  if (values.length) {
    fragment.delete("invite");
    url.hash = fragment.toString();
  }
  return { token, replacementUrl: hadQuery || values.length ? url.pathname + url.search + url.hash : null };
}

export function publicSignupUrlToken(href: string) {
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const values = fragment.getAll("token");
  const query = url.searchParams.has("token");
  const token = !query && values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : "";
  url.searchParams.delete("token");
  if (values.length) {
    fragment.delete("token");
    url.hash = fragment.toString();
  }
  return { token, replacementUrl: query || values.length ? url.pathname + url.search + url.hash : null };
}
