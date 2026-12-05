import { panelProtected } from "@/lib/session";
import { logoutAction } from "./actions";
import { Nav } from "./nav";
import { AutoRefresh } from "./auto-refresh";

/** Bütün panel sayfalarının iskeleti: başlık + içerik + alt menü. */
export function Shell({
  title,
  subtitle,
  action,
  refresh,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  /** Sayfayı kaç saniyede bir tazele (yoksa tazeleme yok) */
  refresh?: number;
  children: React.ReactNode;
}) {
  return (
    <>
      {refresh ? <AutoRefresh seconds={refresh} /> : null}
      <main className="mx-auto w-full max-w-2xl px-4 pb-28 pt-safe">
        <header className="flex items-center gap-3 pb-5 pt-4">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-white">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {action}
            {panelProtected() && (
              <form action={logoutAction}>
                <button
                  type="submit"
                  aria-label="Çıkış"
                  title="Çıkış"
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-slate-400 hover:bg-white/5 hover:text-slate-200"
                >
                  <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" />
                  </svg>
                </button>
              </form>
            )}
          </div>
        </header>
        {children}
      </main>
      <Nav />
    </>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-3xl border border-white/[0.06] bg-white/[0.035] p-5 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-3 mt-8 flex items-center justify-between px-1">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{children}</h2>
      {right}
    </div>
  );
}

export function Notice({
  tone = "amber",
  children,
}: {
  tone?: "amber" | "red" | "sky";
  children: React.ReactNode;
}) {
  const tones = {
    amber: "border-amber-400/20 bg-amber-400/[0.07] text-amber-100",
    red: "border-red-400/25 bg-red-500/[0.08] text-red-100",
    sky: "border-sky-400/20 bg-sky-400/[0.07] text-sky-100",
  } as const;
  return <div className={`rounded-2xl border px-4 py-3 text-sm ${tones[tone]}`}>{children}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-slate-400">
      {children}
    </div>
  );
}
