import { NextResponse, type NextRequest } from "next/server";
import {
  computePasswordFingerprint,
  setAdminSessionCookie,
  signAdminToken,
  verifyPassword,
  type AdminRole,
} from "@/lib/auth";
import { requireTursoClient } from "@/lib/turso";

export async function POST(request: NextRequest) {
  let body: {
    login?: unknown;
    email?: unknown;
    apelido?: unknown;
    senha?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const rawIdentifier = body.login ?? body.email ?? body.apelido;
  const identifier =
    typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";
  const senha = typeof body.senha === "string" ? body.senha : "";

  if (!identifier || !senha) {
    return NextResponse.json(
      { error: "Informe o e-mail (ou apelido) e a senha." },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();

    const result = await db.execute({
      sql: `
        SELECT id, email, apelido, senha_hash, papel, status, ativo
        FROM administradores
        WHERE LOWER(email) = LOWER(?) OR LOWER(apelido) = LOWER(?)
        LIMIT 1
      `,
      args: [identifier, identifier],
    });

    const admin = result.rows[0];
    if (!admin) {
      return NextResponse.json(
        { error: "E-mail/apelido ou senha inválidos." },
        { status: 401 },
      );
    }

    const senhaHash = String(admin.senha_hash);
    const passwordMatches = await verifyPassword(senha, senhaHash);
    if (!passwordMatches) {
      return NextResponse.json(
        { error: "E-mail/apelido ou senha inválidos." },
        { status: 401 },
      );
    }

    const status = String(admin.status);
    if (status === "PENDENTE") {
      return NextResponse.json(
        {
          error:
            "Seu cadastro ainda está pendente de aprovação pelo administrador principal.",
        },
        { status: 403 },
      );
    }

    if (status !== "APROVADO") {
      return NextResponse.json(
        { error: "Seu acesso administrativo foi recusado." },
        { status: 403 },
      );
    }

    if (Number(admin.ativo) !== 1) {
      return NextResponse.json(
        {
          error:
            "Sua conta administrativa foi desativada pelo administrador principal.",
        },
        { status: 403 },
      );
    }

    const session = {
      id: Number(admin.id),
      email: String(admin.email),
      apelido: String(admin.apelido),
      papel: String(admin.papel) as AdminRole,
    };

    const token = await signAdminToken({
      ...session,
      pwd_fp: computePasswordFingerprint(senhaHash),
    });
    const response = NextResponse.json({ admin: session });
    setAdminSessionCookie(response, token);

    return response;
  } catch (err) {
    console.error("Erro em POST /api/admin/login:", err);
    return NextResponse.json(
      { error: "Erro interno ao autenticar." },
      { status: 500 },
    );
  }
}
