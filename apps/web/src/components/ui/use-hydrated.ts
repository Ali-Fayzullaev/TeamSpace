import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** false на сервере и при первой отрисовке, true после гидратации. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
