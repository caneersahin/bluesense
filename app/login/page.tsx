import { loginAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;

  return (
    <main className="flex min-h-full flex-1 items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-500/20">
            <span className="h-4 w-4 rounded-full bg-blue-400" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">BlueSense Home</h1>
            <p className="text-sm text-slate-400">Panele giriş</p>
          </div>
        </div>

        <form action={loginAction} className="space-y-3">
          <input type="hidden" name="next" value={next ?? "/"} />
          <input
            type="password"
            name="password"
            autoFocus
            required
            placeholder="Parola"
            className="w-full rounded-lg border border-slate-700 bg-slate-800/60 px-4 py-2.5 text-slate-100 outline-none focus:border-blue-500"
          />
          {error && (
            <p className="text-sm text-red-300/90">Parola hatalı, tekrar dene.</p>
          )}
          <button
            type="submit"
            className="w-full rounded-lg bg-blue-500 px-4 py-2.5 font-medium text-white hover:bg-blue-400"
          >
            Giriş
          </button>
        </form>
      </div>
    </main>
  );
}
