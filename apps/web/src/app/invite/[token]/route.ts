import { NextResponse, type NextRequest } from "next/server";
import {
  INVITE_COOKIE,
  INVITE_COOKIE_MAX_AGE,
  INVITE_COOKIE_PATH,
  INVITE_TOKEN_PATTERN,
} from "@/lib/invite-cookie";

/**
 * Обменивает токен из ссылки на httpOnly cookie и сразу убирает его из адреса.
 * Приглашение здесь не расходуется: принять его можно только явным действием на странице.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const response = NextResponse.redirect(new URL("/invite", request.nextUrl.origin), 303);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store");
  if (INVITE_TOKEN_PATTERN.test(token)) {
    response.cookies.set(INVITE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: INVITE_COOKIE_PATH,
      maxAge: INVITE_COOKIE_MAX_AGE,
    });
  } else {
    response.cookies.set(INVITE_COOKIE, "", { path: INVITE_COOKIE_PATH, maxAge: 0 });
  }
  return response;
}
