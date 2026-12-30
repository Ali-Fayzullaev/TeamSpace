import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@/components/ui/icons";
import { Initials } from "@/components/chat/person-avatar";
import { redirect } from "next/navigation";
import { FormMessage } from "@/components/auth/auth-shell";
import { Logo } from "@/components/brand/logo";
import { CreateWorkspaceForm } from "@/components/workspace/create-workspace-form";
import { WORKSPACE_ROLE_LABELS, type WorkspaceRole } from "@teamspace/contracts";
import { preloadAppFont } from "@/lib/fonts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Пространства" };
export const instant = false;

export default async function WorkspacesPage({
  searchParams,
}: {
  searchParams: Promise<{ closed?: string | string[] }>;
}) {
  preloadAppFont();
  const { closed } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const guest = user.is_anonymous === true;

  const { data: memberships, error } = await supabase
    .from("workspace_members")
    .select("role, workspaces ( slug, name, archived_at )")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: true });
  // Сбой запроса нельзя показывать как «пространств нет».
  if (error) throw new Error("workspaces load failed");

  const items = (memberships ?? []).flatMap((row) => {
    const ws = row.workspaces;
    return ws
      ? [
          {
            slug: ws.slug,
            name: ws.name,
            archived: Boolean(ws.archived_at),
            role: row.role as WorkspaceRole,
          },
        ]
      : [];
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-20 w-full max-w-[960px] items-center px-4 md:px-8">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-[960px] items-start gap-3.5 px-4 pt-2 pb-16 md:grid-cols-[1fr_340px] md:px-8 md:pt-6">
        <section
          aria-labelledby="my-workspaces"
          className="glass flex flex-col gap-4 rounded-[var(--radius-panel)] p-4 md:p-6"
        >
          <h1 id="my-workspaces" className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">
            Пространства
          </h1>
          {closed ? (
            <FormMessage tone="error">
              Доступ к пространству закрыт. Обратитесь к его администратору, если это ошибка.
            </FormMessage>
          ) : null}
          {items.length === 0 ? (
            <div className="bg-card rounded-[var(--radius-card)] px-6 py-12 text-center">
              <p className="text-sm font-medium">У вас пока нет пространств</p>
              <p className="text-muted mt-1 text-sm">
                Создайте своё или примите приглашение по ссылке от коллеги.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {items.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/w/${item.slug}/today`}
                    className="bg-card hover:bg-card-hover flex items-center justify-between gap-4 rounded-[var(--radius-card)] px-5 py-4 transition-colors duration-150"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="bg-action text-on-action grid size-10 shrink-0 place-items-center rounded-[13px] text-sm font-semibold">
                        <Initials text={item.name.slice(0, 1).toUpperCase()} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{item.name}</span>
                        <span className="text-muted block text-xs">
                          {WORKSPACE_ROLE_LABELS[item.role]}
                          {item.archived ? " · в архиве" : ""}
                        </span>
                      </span>
                    </span>
                    <ArrowRight className="text-muted size-4 shrink-0" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section
          aria-labelledby="create-workspace"
          className="glass flex flex-col gap-4 rounded-[var(--radius-panel)] p-6"
        >
          <h2 id="create-workspace" className="text-xl leading-7 font-semibold">
            {guest ? "Это демо" : "Новое пространство"}
          </h2>
          {guest ? (
            <p className="text-muted text-sm">
              Пространство видите только вы. Через сутки оно удалится вместе со всем, что вы в нём
              создали.
            </p>
          ) : (
            <CreateWorkspaceForm />
          )}
        </section>
      </main>
    </div>
  );
}
