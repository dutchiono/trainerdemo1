const pages = new Set(["/dashboard", "/coaching", "/workouts", "/roadmap", "/check-ins", "/onboarding", "/profile"]);
const api = new Set(["/api/onboarding", "/api/check-ins", "/api/onboarding/billing/start", "/api/onboarding/billing/simulate-payment", "/api/billing/portal", "/api/workouts/log", "/api/coaching-days/move", "/api/daily-coaching", "/api/privacy/preferences", "/api/alerts"]);
export function clientPortalAllowed(path: string, method: string) {
  if (path === "/legal/terms" || path === "/legal/privacy") return method === "GET" || method === "HEAD";
  if (path === "/" || path === "/client" || path.startsWith("/client/") || path === "/login" || path === "/admin") return true;
  if (path.startsWith("/api/auth/") || path.startsWith("/api/client-access/") || path.startsWith("/api/pay/") || path.startsWith("/pay/")) return true;
  if (path === "/api/alerts") return method === "POST";
  if (path === "/api/client/reminders") return method === "GET" || method === "POST" || method === "DELETE";
  if (path === "/api/client/reminders/status" || path === "/api/client/reminders/open") return method === "POST";
  if (path.startsWith("/api/")) return api.has(path);
  return pages.has(path) || /^\/workouts\/[^/]+$/.test(path) && path !== "/workouts/programs";
}
