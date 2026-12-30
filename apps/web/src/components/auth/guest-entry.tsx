import { GuestButton, type GuestLook } from "./guest-button";

/**
 * «Попробовать без регистрации». Кнопка есть в HTML сразу, поэтому включает её переменная сборки,
 * а не запрос настроек Supabase. Там анонимный вход включают отдельно.
 */
export function GuestEntry({ look = "secondary" }: { look?: GuestLook }) {
  return process.env.NEXT_PUBLIC_GUEST_ACCESS === "true" ? <GuestButton look={look} /> : null;
}
