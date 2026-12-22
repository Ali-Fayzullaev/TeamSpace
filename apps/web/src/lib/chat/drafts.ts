/** Черновики живут в пределах вкладки и удаляются при выходе из аккаунта. */
const PREFIX = "ts-draft:";

export function readDraft(key: string): string {
  try {
    return sessionStorage.getItem(PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

export function writeDraft(key: string, body: string) {
  try {
    if (body) sessionStorage.setItem(PREFIX + key, body);
    else sessionStorage.removeItem(PREFIX + key);
  } catch {
    // Хранилище недоступно: черновик останется только в поле ввода.
  }
}

export function clearDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Хранилище недоступно: удалять нечего.
  }
}
