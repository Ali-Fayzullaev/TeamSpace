import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@teamspace/contracts";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

/** Клиент под сессией пользователя для Server Components и действий. Использует только публичный ключ. */
export async function createSupabaseServerClient() {
  const { url, publishableKey } = getSupabaseEnv();
  const cookieStore = await cookies();
  // Клиент сверяет срок сессии с текущим временем: этот код не должен попадать в пререндер.
  await io();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Вызов из Server Component: записывать cookie нельзя, обновит proxy.
        }
      },
    },
  });
}
