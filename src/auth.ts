// Coordinator login (Auth.js / NextAuth v5).
// Phase 1: simple email-only login for local development — any email that
// belongs to a coordinator in the database can sign in. Real SSO comes later.
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { db } from "@/lib/db";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Email",
      credentials: { email: { label: "Work email", type: "email" } },
      async authorize(creds) {
        const email = String(creds?.email ?? "").trim().toLowerCase();
        const user = await db.user.findUnique({ where: { email } });
        if (!user) throw new CredentialsSignin("unknown_email");
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
});

/** Use in coordinator pages and server actions. Redirects to /login if signed out. */
export async function requireUser() {
  const session = await auth();
  if (!session?.user?.email) {
    const { redirect } = await import("next/navigation");
    redirect("/login");
  }
  return session!.user as { id?: string; name?: string | null; email: string };
}
