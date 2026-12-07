"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  {
    href: "/",
    label: "Ev",
    icon: (
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z" />
    ),
  },
  {
    href: "/otomasyon",
    label: "Otomasyon",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
  },
  {
    href: "/durum",
    label: "Durum",
    icon: <path d="M3 12h4l2-5 4 10 2-5h6" />,
  },
  {
    href: "/prizler",
    label: "Prizler",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M10 9v2M14 9v2M9.5 14.5a3.5 3.5 0 0 0 5 0" />
      </>
    ),
  },
];

/** Alt menü (telefon) — geniş ekranda da aynı, ortalanmış. */
export function Nav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-white/5 bg-[#070b14]/85 backdrop-blur-xl pb-safe">
      <ul className="mx-auto flex max-w-md justify-around pt-2">
        {items.map((it) => {
          const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={`flex w-[4.5rem] flex-col items-center gap-1 rounded-xl py-1 text-[11px] font-medium transition ${
                  active ? "text-sky-300" : "text-slate-500 hover:text-slate-300"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {it.icon}
                </svg>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
