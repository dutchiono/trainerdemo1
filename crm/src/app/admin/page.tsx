import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";

export default async function AdminEntry() {
  const session = await getServerSession(authOptions);
  redirect(session?.user && session.user.role !== "CLIENT" ? "/dashboard" : "/login");
}
