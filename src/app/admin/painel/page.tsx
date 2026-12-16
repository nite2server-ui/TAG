import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AdminPanel,
  type AdminUserItem,
  type AlunoUserItem,
  type PendingAdmin,
} from "@/components/AdminPanel";
import { PageShell } from "@/components/PageShell";
import {
  computePasswordFingerprint,
  getAdminSessionFromCookies,
  type AdminRole,
  type AdminStatus,
} from "@/lib/auth";
import { getRecifeNow } from "@/lib/datetime";
import {
  fetchRecentMovements,
  type LiveMovementItem,
} from "@/lib/movimentacoes";
import { getTursoClient } from "@/lib/turso";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Painel Administrativo — TAG",
  description:
    "Exportação de relatórios de frequência, histórico em tempo real e gestão de usuários.",
};

export default async function AdminPainelPage() {
  const session = await getAdminSessionFromCookies();
  if (!session) {
    redirect("/admin");
  }

  let verifiedAdmin = session;
  let initialPendentes: PendingAdmin[] = [];
  let initialAdmins: AdminUserItem[] = [];
  let initialAlunos: AlunoUserItem[] = [];
  let initialMovimentacoes: LiveMovementItem[] = [];

  const db = getTursoClient();
  if (db) {
    try {
      const adminResult = await db.execute({
        sql: `
          SELECT id, email, apelido, papel, status, ativo, senha_hash
          FROM administradores
          WHERE id = ?
          LIMIT 1
        `,
        args: [session.id],
      });
      const row = adminResult.rows[0];
      if (
        !row ||
        String(row.status) !== "APROVADO" ||
        Number(row.ativo) !== 1 ||
        session.pwd_fp !== computePasswordFingerprint(String(row.senha_hash))
      ) {
        redirect("/admin");
      }

      verifiedAdmin = {
        id: Number(row.id),
        email: String(row.email),
        apelido: String(row.apelido),
        papel: String(row.papel) as AdminRole,
      };

      const isPrincipal = verifiedAdmin.papel === "ADMIN_PRINCIPAL";

      const [alunosResult, adminsResult, movimentacoes] = await Promise.all([
        db.execute({
          sql: `
            SELECT id, tag_uid, ativo, criado_em
            FROM alunos
            ORDER BY id DESC
            LIMIT 100
          `,
          args: [],
        }),
        isPrincipal
          ? db.execute({
              sql: `
                SELECT id, email, apelido, papel, status, ativo, criado_em
                FROM administradores
                ORDER BY
                  CASE papel WHEN 'ADMIN_PRINCIPAL' THEN 0 ELSE 1 END,
                  id DESC
              `,
              args: [],
            })
          : Promise.resolve(null),
        fetchRecentMovements(db, 30),
      ]);

      initialMovimentacoes = movimentacoes;

      initialAlunos = alunosResult.rows.map((r) => ({
        tipo: "ALUNO" as const,
        id: Number(r.id),
        tag_uid: String(r.tag_uid),
        ativo: Number(r.ativo) === 1,
        criado_em: String(r.criado_em),
      }));

      if (adminsResult) {
        initialAdmins = adminsResult.rows.map((r) => ({
          tipo: String(r.papel) as AdminRole,
          id: Number(r.id),
          email: String(r.email),
          apelido: String(r.apelido),
          papel: String(r.papel) as AdminRole,
          status: String(r.status) as AdminStatus,
          ativo: Number(r.ativo) === 1,
          criado_em: String(r.criado_em),
        }));

        initialPendentes = initialAdmins
          .filter((a) => a.status === "PENDENTE")
          .map((a) => ({
            id: a.id,
            email: a.email,
            apelido: a.apelido,
            criado_em: a.criado_em,
          }));
      }
    } catch (err) {
      if (
        err instanceof Error &&
        "digest" in err &&
        typeof (err as { digest?: unknown }).digest === "string" &&
        (err as { digest: string }).digest.startsWith("NEXT_REDIRECT")
      ) {
        throw err;
      }
      console.error("Erro ao validar administrador no painel:", err);
      redirect("/admin");
    }
  }

  const { dataRegistro } = getRecifeNow();
  const [yearStr, monthStr] = dataRegistro.split("-");

  return (
    <PageShell>
      <AdminPanel
        admin={verifiedAdmin}
        defaultYear={Number(yearStr)}
        defaultMonth={Number(monthStr)}
        initialPendentes={initialPendentes}
        initialAdmins={initialAdmins}
        initialAlunos={initialAlunos}
        initialMovimentacoes={initialMovimentacoes}
      />
    </PageShell>
  );
}
