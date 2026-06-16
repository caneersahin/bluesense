import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, expectedToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const expected = await expectedToken();
  // PANEL_PASSWORD tanımlı değilse koruma yok (yerelde kolaylık; deploy öncesi ayarla).
  if (!expected) return NextResponse.next();

  const cookie = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookie === expected) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  // /api (kendi token'ı var), /login, statik dosyalar ve PWA varlıkları hariç her şey
  matcher: [
    "/((?!api|login|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon-192.png|icon-512.png|apple-touch-icon.png).*)",
  ],
};
