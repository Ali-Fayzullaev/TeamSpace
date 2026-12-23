import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeInternalPath } from "@/lib/safe-redirect";
import { getSupabaseEnv } from "@/lib/supabase/env";

/** Разделы, доступные только после входа. */
const PROTECTED_SECTIONS = ["/w", "/workspaces", "/onboarding", "/settings"];
/** Страницы входа: вошедших отправляем внутрь. */
const AUTH_PAGES = ["/login", "/register"];

function isProtected(pathname: string) {
  // «/invite/<токен>» открыт гостю: обработчик убирает токен из адреса до перехода ко входу.
  if (pathname === "/invite") return true;
  return PROTECTED_SECTIONS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** Обновляет сессию в cookie и закрывает закрытые разделы для гостей. */
export async function proxy(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  /** Переадресация сохраняет обновлённую сессию: старый refresh-токен уже израсходован. */
  function redirectTo(target: URL) {
    const redirect = NextResponse.redirect(target);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  // getUser проверяет токен на сервере Supabase; getSession не используется для решений доступа.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  // Сервис входа недоступен: не выдаём сбой за выход, страница сама покажет ошибку и повтор.
  if (error && isAuthRetryableFetchError(error)) return response;

  const { pathname, search, searchParams } = request.nextUrl;
  // Гостю без регистрации главная и вход открыты: оттуда он войдёт в свой аккаунт.
  const member = user && !user.is_anonymous;

  if (!user && isProtected(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return redirectTo(loginUrl);
  }

  if (member && pathname === "/") return redirectTo(new URL("/open", request.url));

  if (member && AUTH_PAGES.includes(pathname)) {
    return redirectTo(new URL(safeInternalPath(searchParams.get("next")), request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
