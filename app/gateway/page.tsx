import { SENSOR_ROOMS, roomName } from "@/lib/config";
import { APK_URL, lastGatewayContact, latestGatewayVersion } from "@/lib/gateway";
import { getLatest, listSensorIds } from "@/lib/store";
import { ago, nowMs } from "@/lib/time";
import { Card, SectionTitle, Shell } from "../ui";
import { PairCode } from "./pair-code";
import { BatteryInfo } from "../battery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function GatewayPage() {
  const [contact, version, ids] = await Promise.all([
    Promise.resolve(lastGatewayContact()),
    latestGatewayVersion(),
    listSensorIds(),
  ]);
  const all = Array.from(new Set([...Object.keys(SENSOR_ROOMS), ...ids]));
  const sensors = await Promise.all(all.map(async (id) => ({ id, name: roomName(id), latest: await getLatest(id) })));
  const now = nowMs();
  const fresh = contact && now - contact.ts < 5 * 60_000;

  return (
    <Shell title="Gateway" subtitle="Odalardaki termometreleri sunucuya ileten telefon" refresh={30}>
      <Card>
        <div className="flex items-center gap-3">
          <span className={`h-2.5 w-2.5 rounded-full ${fresh ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" : "bg-red-400"}`} />
          <p className="text-sm text-slate-200">
            {contact
              ? fresh
                ? `Gateway çalışıyor · son veri ${ago(contact.ts, now)}`
                : `Gateway'den ${ago(contact.ts, now)} beri veri gelmiyor`
              : "Gateway'den henüz hiç veri gelmedi"}
          </p>
        </div>
      </Card>

      <SectionTitle>Sensörler</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {sensors.map((s) => {
          const age = s.latest ? now - s.latest.ts : null;
          return (
            <Card key={s.id}>
              <p className="font-medium text-slate-100">{s.name === s.id ? "Adsız sensör" : s.name}</p>
              <p className="font-mono text-[11px] text-slate-500">{s.id}</p>
              {s.latest ? (
                <p className="mt-2 text-sm text-slate-300">
                  <span className="text-xl font-semibold text-white">{s.latest.temp.toFixed(1)}°C</span> · %
                  {Math.round(s.latest.humidity)} nem
                  {(typeof s.latest.battery === "number" || s.latest.voltage) && " · "}
                  <BatteryInfo battery={s.latest.battery} voltage={s.latest.voltage} />
                  <span className={`block text-xs ${age! > 30 * 60_000 ? "text-amber-300" : "text-slate-500"}`}>
                    {ago(s.latest.ts, now)}
                  </span>
                </p>
              ) : (
                <p className="mt-2 text-sm text-slate-500">Veri yok</p>
              )}
            </Card>
          );
        })}
      </div>

      <SectionTitle>Telefonu eşleştir</SectionTitle>
      <Card>
        <p className="mb-4 text-sm text-slate-400">
          Gateway uygulamasını açın, buradan aldığınız 6 haneli kodu yazıp “Bağla”ya dokunun. Uygulama sunucu adresini ve
          tokenı kendisi alır.
        </p>
        <PairCode />
      </Card>

      <SectionTitle>Uygulamayı indir</SectionTitle>
      <Card className="space-y-3 text-sm leading-relaxed text-slate-400">
        <p>
          Son sürüm:{" "}
          <span className="text-slate-200">{version ? `${version.versionName}` : "bilinmiyor (derleme bekleniyor)"}</span>
          {version?.builtAt && <span className="text-slate-500"> · {ago(Date.parse(version.builtAt), now)}</span>}
        </p>
        <div className="rounded-2xl bg-black/30 px-4 py-4 text-center">
          <p className="text-xs text-slate-500">Eski telefonun tarayıcısına şunu yazın:</p>
          <p className="mt-1 font-mono text-xl font-semibold text-white">bluesense.canersahin.com/apk</p>
        </div>
        <a
          href={APK_URL}
          className="block rounded-xl bg-white/10 py-3 text-center font-semibold text-slate-100 hover:bg-white/15"
        >
          Bu cihaza indir
        </a>
        <p className="text-xs">
          İlk kurulumda eski “BlueSense Gateway” uygulamasını önce silin (imza değişti). Telefon “bilinmeyen kaynak”
          uyarısı verirse Ayarlar → Güvenlik → Bilinmeyen kaynaklar’ı açın. Sonraki güncellemeleri uygulama kendisi
          haber verir ve üstüne kurulur.
        </p>
      </Card>

      <SectionTitle>Sensör görünmüyor ya da “şifreli” diyorsa</SectionTitle>
      <Card className="space-y-2 text-sm leading-relaxed text-slate-400">
        <p>
          Xiaomi termometreleri kendi yazılımlarıyla değerleri şifreli yayınlar; gateway bunları okuyamaz. Sensöre bir kez
          ücretsiz <span className="text-slate-200">pvvx</span> yazılımı yüklenir (ekranı ve pili aynı kalır):
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Bilgisayarda ya da yeni bir Android telefonda <span className="text-slate-200">Chrome</span> ile şu sayfayı
            açın (iPhone desteklemiyor):{" "}
            <span className="break-all font-mono text-xs text-slate-300">pvvx.github.io/ATC_MiThermometer/TelinkMiFlasher.html</span>
          </li>
          <li>“Connect”e basıp listeden LYWSD03MMC’yi seçin, sonra “Do Activation”.</li>
          <li>Yazılım olarak sayfanın önerdiği güncel pvvx dosyasını seçip “Start Flashing”. 1–2 dakika sürer.</li>
          <li>Sensör yeniden başlayınca tekrar bağlanın; “Advertising type” ayarını “Custom” ya da “BTHome” yapıp kaydedin.</li>
        </ol>
        <p className="text-xs">Gateway her iki biçimi de okur. Yükleme sonrası sensör birkaç saniye içinde gateway ekranında değerleriyle görünür.</p>
      </Card>
    </Shell>
  );
}
