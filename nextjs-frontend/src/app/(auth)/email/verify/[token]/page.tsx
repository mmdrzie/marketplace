import { redirect } from 'next/navigation';

/**
 * Legacy verification links (emails sent before the link format changed).
 * Keep them working by forwarding the token to the real page.
 */
export default async function LegacyEmailVerifyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/verify-email?token=${encodeURIComponent(token)}`);
}
