// Trust the separately configured public origins, never request Host, URL,
// forwarding headers, or a same-site sibling hostname.
export function validConsentOrigin(
  origin: string | null,
  fetchSite: string | null,
  trusted = [process.env.APP_URL, process.env.NEXTAUTH_URL],
) {
  if (!origin || (fetchSite !== null && fetchSite !== "same-origin")) return false;
  try {
    const source = new URL(origin);
    if (source.origin !== origin) return false;
    const https = source.protocol === "https:";
    const loopback = source.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(source.hostname);
    if (!https && !loopback) return false;
    return trusted.some((value) => {
      if (!value) return false;
      try {
        const target = new URL(value);
        return !target.username && !target.password && target.origin === source.origin;
      } catch { return false; }
    });
  } catch { return false; }
}
