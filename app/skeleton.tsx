import { Shell } from "./ui";

/** Sayfa verisi gelene kadar anında gösterilen iskelet (menüde dokununca bekleme hissi olmasın). */
export function PageSkeleton({ title, cards = 3 }: { title: string; cards?: number }) {
  return (
    <Shell title={title} subtitle=" ">
      <div className="space-y-4" aria-busy="true" aria-label="Yükleniyor">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-3xl border border-white/[0.06] bg-white/[0.035]"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
    </Shell>
  );
}
