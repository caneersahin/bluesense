"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { setPlug, togglePlug, tuyaConfigured } from "@/lib/tuya";
import { SESSION_COOKIE } from "@/lib/session";

/** Panelden prizi aç/kapat (server action — sırlar istemciye sızmaz). */
export async function setPlugAction(on: boolean) {
  if (!tuyaConfigured()) return;
  try {
    await setPlug(on);
  } catch {
    // hata durumunda panel yine de yenilenir; durum kartı son hâli gösterir
  }
  revalidatePath("/");
}

/** Panelden prizi tersine çevir. */
export async function togglePlugAction() {
  if (!tuyaConfigured()) return;
  try {
    await togglePlug();
  } catch {
    /* yut */
  }
  revalidatePath("/");
}

/** Panelden çıkış (oturum cookie'sini siler). */
export async function logoutAction() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
