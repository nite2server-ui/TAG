import type { Metadata } from "next";
import { PageShell } from "@/components/PageShell";
import { ResetPasswordCard } from "@/components/ResetPasswordCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Redefinir Senha — TAG",
  description: "Crie uma nova senha para sua conta administrativa.",
};

interface ResetPasswordPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = typeof rawToken === "string" ? rawToken.trim() : "";

  return (
    <PageShell>
      <ResetPasswordCard token={token} />
    </PageShell>
  );
}
