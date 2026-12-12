import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { auth, signIn } from "@/auth";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if ((await auth())?.user) redirect("/");
  const { error } = await searchParams;

  async function login(formData: FormData) {
    "use server";
    try {
      await signIn("credentials", { email: String(formData.get("email") ?? ""), redirectTo: "/" });
    } catch (e) {
      if (e instanceof AuthError) redirect("/login?error=1");
      throw e; // the redirect after a successful sign-in
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-b from-brand-50 to-slate-50 px-4">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2 text-xl font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">L</span>
          Loopt
        </div>
        <h1 className="text-lg font-semibold">Sign in</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">Coordinator access. In local development any seeded coordinator email works.</p>
        {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">We don&apos;t recognize that email.</p>}
        <form action={login} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Work email</label>
            <input id="email" name="email" type="email" required defaultValue="coordinator@loopt.dev" className="input" />
          </div>
          <button className="btn-primary w-full">Continue</button>
        </form>
      </div>
    </div>
  );
}
