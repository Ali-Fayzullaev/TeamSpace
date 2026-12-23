import { io } from "next/cache";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { GuestButton } from "./guest-button";

/** Включён ли вход без регистрации в настройках Supabase. При сбое кнопку не показываем. */
async function guestsAllowed(): Promise<boolean> {
  const { url, publishableKey } = getSupabaseEnv();
  try {
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    return response.ok && (await response.json()).external?.anonymous_users === true;
  } catch {
    return false;
  }
}

/** «Попробовать без регистрации»: появляется сама, как только вход гостей включат. */
export async function GuestEntry({ primary = false }: { primary?: boolean }) {
  await io();
  return (await guestsAllowed()) ? <GuestButton primary={primary} /> : null;
}
