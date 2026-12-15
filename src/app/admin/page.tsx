import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminAuthCard } from "@/components/AdminAuthCard";
import { PageShell } from "@/components/PageShell";
import { requireActiveAdminFromCookies } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Acesso Administrador — TAG",
  description: "Login e solicitação de acesso administrativo.",
};

export default async function AdminLoginPage() {
  const session = await requireActiveAdminFromCookies();
  if (session) {
    redirect("/admin/painel");
  }

  return (
    <PageShell>
      <AdminAuthCard />
    </PageShell>
  );
}
