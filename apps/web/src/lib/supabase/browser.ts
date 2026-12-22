"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@teamspace/contracts";
import { getSupabaseEnv } from "./env";

/** 1, 2, 4, 8, 16 и далее 30 секунд со случайной добавкой: вкладки не возвращаются разом. */
function reconnectAfterMs(tries: number): number {
  return Math.min(1000 * 2 ** (tries - 1), 30_000) + Math.random() * 500;
}

export function createSupabaseBrowserClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey, { realtime: { reconnectAfterMs } });
}
