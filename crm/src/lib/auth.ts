import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  portal: z.enum(["client", "trainer", "unified"]).default("trainer"),
});

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        portal: { label: "Portal", type: "text" },
      },
      async authorize(rawCredentials) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const user = await prisma.user.findFirst({
          where: { email: { equals: parsed.data.email, mode: "insensitive" } },
          select: {
            id: true,
            name: true,
            email: true,
            passwordHash: true,
            organizationId: true,
            role: true,
            isActive: true,
            authVersion: true,
          },
        });

        if (!user?.isActive || (parsed.data.portal !== "unified" && (parsed.data.portal === "client") !== (user.role === "CLIENT")) || !(await compare(parsed.data.password, user.passwordHash))) {
          return null;
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          organizationId: user.organizationId,
          role: user.role,
          authVersion: user.authVersion,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id;
        token.organizationId = user.organizationId;
        token.role = user.role;
        token.authVersion = user.authVersion;
      }
      return token;
    },
    async session({ session, token }) {
      const current = await prisma.user.findUnique({ where: { id: token.userId }, select: { isActive: true, authVersion: true, role: true, organizationId: true } });
      if (!current?.isActive || current.authVersion !== (token.authVersion ?? 0) || current.role !== token.role || current.organizationId !== token.organizationId) throw new Error("Session is no longer valid");
      if (session.user) {
        session.user.id = token.userId;
        session.user.organizationId = token.organizationId;
        session.user.role = token.role;
      }
      return session;
    },
  },
};
