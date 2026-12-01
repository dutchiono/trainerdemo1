import "server-only";
import { cookies } from "next/headers";

export const viewModeCookie = "trainer_view_mode";
export const previewClientCookie = "trainer_preview_client";

export async function getViewMode(role: string) {
  if (role === "CLIENT") return { clientView: true, previewClientId: null };
  const store = await cookies();
  const clientView = store.get(viewModeCookie)?.value === "client";
  return { clientView, previewClientId: clientView ? store.get(previewClientCookie)?.value || null : null };
}
