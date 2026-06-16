"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, expectedToken, verifyPassword } from "@/lib/session";

export async function loginAction(formData: FormData) {
  const expected = await expectedToken();
  if (!expected) redirect("/"); // parola tanımlı değil: koruma yok

  const password = String(formData.get("password") ?? "");
  if (!verifyPassword(password)) {
    redirect("/login?error=1");
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, expected, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 gün
  });

  const next = String(formData.get("next") || "/");
  redirect(next.startsWith("/") ? next : "/");
}
