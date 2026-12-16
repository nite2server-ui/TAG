import { NextResponse, type NextRequest } from "next/server";
import {
  clearAdminSessionCookie,
  computePasswordFingerprint,
  hashPassword,
  verifyPasswordResetToken,
} from "@/lib/auth";
import { requireTursoClient } from "@/lib/turso";
import { validatePasswordInput } from "@/lib/validators";

export async function POST(request: NextRequest) {
  let body: { token?: unknown; newPassword?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; newPassword?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json(
      { error: "Token de redefinição não informado." },
      { status: 400 },
    );
  }

  const parsedPassword = validatePasswordInput(body.newPassword);
  if (!parsedPassword.ok) {
    return NextResponse.json({ error: parsedPassword.error }, { status: 400 });
  }

  try {
    const verification = await verifyPasswordResetToken(token);
    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 400 });
    }

    const db = requireTursoClient();
    const userResult = await db.execute({
      sql: `
        SELECT id, senha_hash, status, ativo
        FROM administradores
        WHERE id = ?
        LIMIT 1
      `,
      args: [verification.id],
    });

    const admin = userResult.rows[0];
    if (!admin) {
      return NextResponse.json(
        { error: "Usuário não encontrado." },
        { status: 404 },
      );
    }

    if (String(admin.status) !== "APROVADO" || Number(admin.ativo) !== 1) {
      return NextResponse.json(
        { error: "Conta administrativa inativa ou não aprovada." },
        { status: 403 },
      );
    }

    const currentFp = computePasswordFingerprint(String(admin.senha_hash));
    if (verification.pwdFp !== currentFp) {
      return NextResponse.json(
        { error: "Este link de redefinição já foi utilizado ou expirou." },
        { status: 400 },
      );
    }

    const newHash = await hashPassword(parsedPassword.senha);
    await db.execute({
      sql: "UPDATE administradores SET senha_hash = ? WHERE id = ?",
      args: [newHash, verification.id],
    });

    const response = NextResponse.json({
      message: "Senha redefinida com sucesso.",
    });
    clearAdminSessionCookie(response);
    return response;
  } catch (err) {
    console.error("Erro em POST /api/auth/reset-password:", err);
    return NextResponse.json(
      { error: "Erro interno ao redefinir senha." },
      { status: 500 },
    );
  }
}
