/** Короткая серверная сессия приглашения: токен не остаётся в адресной строке (раздел 8.1 ТЗ). */
export const INVITE_COOKIE = "ts-invite";
export const INVITE_COOKIE_PATH = "/invite";
export const INVITE_COOKIE_MAX_AGE = 60 * 60;
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;
