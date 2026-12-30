"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/select";
import type { ProjectOption } from "@/lib/docs/types";

export function ProjectFilter({
  slug,
  projects,
  value,
  archived,
}: {
  slug: string;
  projects: ProjectOption[];
  value: string;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Select
      label="Проект"
      hideLabel
      className="w-full sm:w-64 [&_select]:h-11 [&_select]:rounded-full [&_select]:pl-4"
      value={value}
      aria-busy={pending || undefined}
      onChange={(event) => {
        const query = new URLSearchParams();
        if (event.target.value) query.set("project", event.target.value);
        if (archived) query.set("archived", "1");
        const search = query.toString();
        start(() => router.push(`/w/${slug}/docs${search ? `?${search}` : ""}`));
      }}
    >
      <option value="">Все проекты</option>
      {projects.map((project) => (
        <option key={project.id} value={project.key}>
          {project.key} · {project.name}
        </option>
      ))}
    </Select>
  );
}
