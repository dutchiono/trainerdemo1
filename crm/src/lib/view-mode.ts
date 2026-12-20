import "server-only";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { availableTestAthletes, isMarkedTestAthlete, mayManageTestAthletes } from "@/lib/test-athlete-access";
import { readTestAthlete, testAthleteCookie } from "@/lib/test-athlete-cookie";

export const viewModeCookie = "trainer_view_mode";
export const previewClientCookie = "trainer_preview_client";

export async function getViewMode(role: string) {
  if (role === "CLIENT") return { clientView: true, previewClientId: null, testPreview: false };
  const store = await cookies();
  const test = store.get(testAthleteCookie)?.value;
  if (test) {
    const actor = (await getServerSession(authOptions))?.user;
    const id = actor ? await readTestAthlete(test,actor,process.env.NEXTAUTH_SECRET) : null;
    const authorized = Boolean(id && actor && await mayManageTestAthletes(actor));
    if (authorized && actor && id && (await availableTestAthletes(prisma,actor.organizationId,id)).length)
      return {clientView:true,previewClientId:id,testPreview:true};
    // Never fall through to an ordinary client target on a broken/stale test preview.
    return {clientView:false,previewClientId:null,testPreview:Boolean(id)};
  }
  const clientView = store.get(viewModeCookie)?.value === "client";
  const id = clientView ? store.get(previewClientCookie)?.value || null : null;
  if (id && await isMarkedTestAthlete(id)) return {clientView:false,previewClientId:null,testPreview:false};
  return { clientView, previewClientId:id, testPreview:false };
}
