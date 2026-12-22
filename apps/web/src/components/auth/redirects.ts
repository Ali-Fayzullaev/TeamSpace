/** Адрес из письма подтверждения: сначала знакомство, затем исходная страница. */
export function confirmationRedirect(next: string): string {
  const onboarding = `/onboarding?next=${encodeURIComponent(next)}`;
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(onboarding)}`;
}
