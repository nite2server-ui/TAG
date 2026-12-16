import type { NextRequest } from "next/server";
import {
  computePasswordFingerprint,
  getAdminSessionFromCookies,
  getAdminSessionFromRequest,
  type AdminRole,
  type AdminSession,
} from "@/lib/auth";
import { getTursoClient } from "@/lib/turso";

async function verifyActiveAdminInDb(
  session: AdminSession,
): Promise<AdminSession | null> {
  const db = getTursoClient();
  if (!db) {
    return null;
  }

  const result = await db.execute({
    sql: `
      SELECT id, email, apelido, papel, status, ativo, senha_hash
      FROM administradores
      WHERE id = ?
      LIMIT 1
    `,
    args: [session.id],
  });

  const row = result.rows[0];
  if (!row || String(row.status) !== "APROVADO" || Number(row.ativo) !== 1) {
    return null;
  }

  const currentFp = computePasswordFingerprint(String(row.senha_hash));
  if (session.pwd_fp !== currentFp) {
    return null;
  }

  return {
    id: Number(row.id),
    email: String(row.email),
    apelido: String(row.apelido),
    papel: String(row.papel) as AdminRole,
  };
}

export async function requireActiveAdminFromRequest(
  request: NextRequest,
): Promise<AdminSession | null> {
  const session = await getAdminSessionFromRequest(request);
  if (!session) return null;
  return verifyActiveAdminInDb(session);
}

export async function requireActiveAdminFromCookies(): Promise<AdminSession | null> {
  const session = await getAdminSessionFromCookies();
  if (!session) return null;
  return verifyActiveAdminInDb(session);
}
