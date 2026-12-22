"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@teamspace/contracts";
import { getSupabaseEnv } from "./env";

export function createSupabaseBrowserClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
