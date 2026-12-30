"use client";

import {
  AtSign,
  CalendarClock,
  MessageSquareReply,
  MessagesSquare,
  UserMinus,
  UserPlus,
} from "@/components/ui/icons";
import Link from "next/link";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";
import { formatTime } from "@/lib/chat/format";
import {
  headline,
  notificationHref,
  subjectOf,
  type NotificationView,
} from "@/lib/personal/notifications";

const ICONS = {
  assignment: { icon: UserPlus, tone: "bg-primary-soft text-primary" },
  mention: { icon: AtSign, tone: "bg-warning-soft text-warning" },
  direct: { icon: MessagesSquare, tone: "bg-primary-soft text-primary" },
  reply: { icon: MessageSquareReply, tone: "bg-success-soft text-success" },
  due: { icon: CalendarClock, tone: "bg-warning-soft text-warning" },
  unassigned: { icon: UserMinus, tone: "bg-danger-soft text-danger" },
} as const;

export function NotificationItem({
  item,
  onOpen,
  action,
  compact = false,
}: {
  item: NotificationView;
  onOpen: () => void;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  const { slug, nameOf, timezone } = useLive();
  const { icon: Icon, tone } = ICONS[item.kind];
  const subject = subjectOf(item, nameOf);
  return (
    <li
      data-unread={item.read ? undefined : ""}
      className="hover:bg-surface-muted/60 relative flex items-start gap-3 py-3 pr-3 pl-5 transition-colors duration-150"
    >
      {item.read ? null : (
        <span
          aria-hidden="true"
          className="bg-primary absolute top-[30px] left-1.5 size-2 -translate-y-1/2 rounded-full"
        />
      )}
      {item.actorId ? (
        <span className="relative shrink-0">
          <PersonAvatar name={nameOf(item.actorId)} userId={item.actorId} />
          <span
            className={cn(
              "bg-surface absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full",
              tone.split(" ")[1],
            )}
          >
            <Icon className="size-3" aria-hidden="true" strokeWidth={2} />
          </span>
        </span>
      ) : (
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <Link
          href={notificationHref(slug, item)}
          onClick={onOpen}
          className={cn(
            "block text-sm leading-5 break-words after:absolute after:inset-0",
            item.read ? "font-medium" : "font-semibold",
          )}
        >
          {item.read ? null : <span className="sr-only">Непрочитанное: </span>}
          {headline(item, nameOf)}
        </Link>
        <p
          className={cn(
            "text-muted mt-0.5 max-w-[720px] text-sm break-words",
            compact ? "line-clamp-2" : "line-clamp-3",
            item.message?.hidden && "italic",
          )}
        >
          {subject}
        </p>
      </div>
      <time dateTime={item.createdAt} className="text-muted tabular shrink-0 text-xs leading-5">
        {formatTime(item.createdAt, timezone)}
      </time>
      {action}
    </li>
  );
}
