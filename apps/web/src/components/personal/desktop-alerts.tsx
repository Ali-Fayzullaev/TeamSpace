"use client";

import { BellRing, X } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import {
  alertsOn,
  turnAlertsOff,
  turnAlertsOn,
  useAlertsState,
} from "@/lib/personal/desktop-alerts";
import {
  fetchNotification,
  headline,
  notificationHref,
  subjectOf,
  type NotificationView,
} from "@/lib/personal/notifications";

/** За это время другая вкладка успевает ответить, а открытый чат — отметить сообщение прочитанным. */
const SETTLE_MS = 600;
const TEXT_MAX = 160;

const attentive = () => !document.hidden && document.hasFocus();

/** Уведомления операционной системы о том, что попало во «Входящие», пока человек занят другим. */
export function DesktopAlerts() {
  const { workspaceId, slug, nameOf, listen } = useLive();
  const router = useRouter();

  const show = useEffectEvent((item: NotificationView) => {
    try {
      const text = subjectOf(item, nameOf);
      const alert = new Notification(headline(item, nameOf), {
        body: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX).trimEnd()}…` : text,
        // Одинаковая метка: из нескольких фоновых вкладок останется одно уведомление.
        tag: `${item.id}:${item.amount ?? 1}`,
        icon: "/icon-192.png",
      });
      alert.onclick = () => {
        window.focus();
        router.push(notificationHref(slug, item));
        alert.close();
      };
      return alert;
    } catch {
      // Браузер не дал показать уведомление: запись всё равно ждёт во «Входящих».
      return null;
    }
  });

  useEffect(() => {
    const tabs = new BroadcastChannel(`teamspace:${workspaceId}`);
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const shown = new Map<string, Notification>();
    let answered = 0;
    let active = true;
    tabs.onmessage = ({ data }) => {
      if (data !== "anyone") answered = Date.now();
      else if (attentive()) tabs.postMessage("here");
    };
    const stop = listen((event) => {
      if (event.type !== "change" || event.table !== "notifications") return;
      const { row, inserted } = event;
      const id = row.id;
      if (!id || row.workspace_id !== workspaceId) return;
      if (row.read_at) {
        shown.get(id)?.close();
        shown.delete(id);
        return;
      }
      // Следующее личное сообщение не создаёт запись, а увеличивает счётчик прежней.
      if (!inserted && row.kind !== "direct") return;
      if (!alertsOn() || attentive()) return;
      const asked = Date.now();
      tabs.postMessage("anyone");
      clearTimeout(timers.get(id));
      timers.set(
        id,
        setTimeout(async () => {
          timers.delete(id);
          if (answered >= asked || attentive()) return;
          const item = await fetchNotification(id).catch(() => null);
          if (!active || !item || item.read) return;
          shown.get(id)?.close();
          const alert = show(item);
          if (alert) shown.set(id, alert);
        }, SETTLE_MS),
      );
    });
    return () => {
      active = false;
      stop();
      tabs.close();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [listen, workspaceId]);

  return null;
}

/** Одно предложение включить уведомления. После ответа не возвращается. */
export function DesktopAlertsOffer() {
  const { guest } = useLive();
  // Гость зашёл посмотреть: запрос разрешения браузера ему ни к чему.
  if (useAlertsState() !== "new" || guest) return null;
  return (
    <div className="border-border faces:hidden flex shrink-0 items-center gap-2 border-t py-2 pr-2 pl-4 max-md:hidden">
      <BellRing className="text-primary size-4 shrink-0" aria-hidden="true" />
      <p className="text-muted min-w-0 flex-1 text-[13px] leading-[18px]">
        Уведомления, когда вкладка в фоне
      </p>
      <Button size="sm" variant="secondary" onClick={() => void turnAlertsOn()}>
        Включить
      </Button>
      <button
        type="button"
        aria-label="Не предлагать уведомления"
        onClick={turnAlertsOff}
        className="text-muted hover:bg-surface-muted hover:text-text grid size-8 shrink-0 place-items-center rounded-full"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
