"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * Ссылка, которая готовит страницу только при наведении или фокусе. Каждое обновление экрана
 * заново готовит все видимые ссылки: списки проектов и каналов давали бы лишний десяток запросов.
 */
export function HoverLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [near, setNear] = useState(false);
  return (
    <Link
      {...props}
      prefetch={near ? null : false}
      onMouseEnter={() => setNear(true)}
      onFocus={() => setNear(true)}
    />
  );
}
