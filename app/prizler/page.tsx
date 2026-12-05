import Link from "next/link";
import { listPlugs } from "@/lib/plugs";
import { redisConfigured } from "@/lib/redis";
import { tuyaReady } from "@/lib/tuya";
import { deletePlugAction } from "../actions";
import { SubmitButton } from "../buttons";
import { Card, Empty, Notice, SectionTitle, Shell } from "../ui";
import { PlugForm, TestButton } from "./plug-form";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function PlugsPage({
  searchParams,
}: {
  searchParams: Promise<{ yeni?: string; duzenle?: string }>;
}) {
  const { yeni, duzenle } = await searchParams;
  const plugs = await listPlugs().catch(() => []);
  const editing = duzenle ? plugs.find((p) => p.id === duzenle) : undefined;
  const showForm = Boolean(yeni) || Boolean(editing);

  return (
    <Shell title="Prizler" subtitle="Tuya (Smart Life) prizleri">
      {(!redisConfigured() || !tuyaReady()) && (
        <div className="mb-4">
          <Notice>Priz eklemek için Upstash Redis ve Tuya anahtarları tanımlı olmalı.</Notice>
        </div>
      )}

      {showForm ? (
        <Card>
          <p className="mb-4 font-semibold text-white">{editing ? "Prizi düzenle" : "Yeni priz"}</p>
          <PlugForm plug={editing} />
        </Card>
      ) : (
        <Link
          href="/prizler?yeni=1"
          className="flex items-center justify-center gap-2 rounded-2xl bg-sky-400 py-3 text-sm font-semibold text-sky-950 transition hover:bg-sky-300 active:scale-[0.98]"
        >
          <span className="text-lg leading-none">+</span> Priz ekle
        </Link>
      )}

      <SectionTitle>Kayıtlı prizler</SectionTitle>
      {plugs.length === 0 ? (
        <Empty>Henüz priz yok.</Empty>
      ) : (
        <div className="space-y-3">
          {plugs.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-white">{p.name}</p>
                  <p className="mt-1 truncate font-mono text-xs text-slate-500">
                    {p.deviceId} · {p.switchCode}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Kısa ad: <span className="font-mono text-slate-300">{p.id}</span>
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-white/5 pt-3 text-sm">
                <TestButton id={p.id} />
                <span className="flex-1" />
                <Link href={`/prizler?duzenle=${p.id}`} className="rounded-lg px-2.5 py-1 text-slate-300 hover:bg-white/5">
                  Düzenle
                </Link>
                <form action={deletePlugAction.bind(null, p.id)}>
                  <SubmitButton
                    confirm={`“${p.name}” ve ona ait otomasyon kuralları silinsin mi?`}
                    className="rounded-lg px-2.5 py-1 text-slate-500 hover:bg-white/5 hover:text-red-300"
                  >
                    Sil
                  </SubmitButton>
                </form>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SectionTitle>Nasıl eklenir?</SectionTitle>
      <Card className="space-y-3 text-sm leading-relaxed text-slate-400">
        <p>
          <span className="font-medium text-slate-200">1.</span> Prizi <span className="text-slate-200">Smart Life</span>{" "}
          uygulamasına ekle (2.4 GHz Wi-Fi). Tuya projesine bağlı hesap aynı olduğu için priz bulutta kendiliğinden görünür.
        </p>
        <p>
          <span className="font-medium text-slate-200">2.</span> iot.tuya.com → Cloud → projen → <span className="text-slate-200">Devices</span>{" "}
          sekmesinden prizin <span className="text-slate-200">Device ID</span>’sini kopyala.
        </p>
        <p>
          <span className="font-medium text-slate-200">3.</span> Burada “Priz ekle” ile ad ver, kimliği yapıştır.
        </p>
        <p className="border-t border-white/5 pt-3 text-xs">
          NFC / Kestirmeler: adrese <span className="font-mono text-slate-300">&amp;priz=&lt;kısa ad&gt;</span> eklenince o priz
          kontrol edilir, ör. <span className="font-mono text-slate-300">/api/plug/toggle?priz=salon&amp;token=…</span>. Eklenmezse
          listedeki ilk priz.
        </p>
      </Card>
    </Shell>
  );
}
