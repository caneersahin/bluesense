// Bağımlılıksız mini grafik (SVG). Son saatlerin sıcaklık eğrisi için.

type Point = { ts: number; value: number };

export function Sparkline({
  points,
  width = 260,
  height = 56,
  color = "#3b82f6",
}: {
  points: Point[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (points.length < 2) {
    return (
      <div className="text-xs text-slate-500 h-[56px] flex items-center">
        Grafik için yeterli veri yok
      </div>
    );
  }

  const xs = points.map((p) => p.ts);
  const ys = points.map((p) => p.value);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const pad = 4;

  const coords = points.map((p) => {
    const x = pad + ((p.ts - minX) / spanX) * (width - 2 * pad);
    const y = height - pad - ((p.value - minY) / spanY) * (height - 2 * pad);
    return [x, y] as const;
  });

  const line = coords
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${coords[coords.length - 1][0].toFixed(1)},${height} L${coords[0][0].toFixed(1)},${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      className="overflow-visible"
    >
      <path d={area} fill={color} fillOpacity={0.12} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
