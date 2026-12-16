import { NextResponse, type NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth";
import { requireTursoClient } from "@/lib/turso";
import { validateAdminInput } from "@/lib/validators";

export async function POST(request: NextRequest) {
  let body: { email?: unknown; apelido?: unknown; senha?: unknown };
  try {
    body = (await request.json()) as {
      email?: unknown;
      apelido?: unknown;
      senha?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const parsed = validateAdminInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { email, apelido, senha } = parsed.data;

  try {
    const db = requireTursoClient();

    const existing = await db.execute({
      sql: `
        SELECT id
        FROM administradores
        WHERE LOWER(email) = LOWER(?) OR LOWER(apelido) = LOWER(?)
        LIMIT 1
      `,
      args: [email, apelido],
    });

    if (existing.rows.length > 0) {
      return NextResponse.json(
        {
          error:
            "Já existe um administrador cadastrado com este e-mail ou apelido.",
        },
        { status: 409 },
      );
    }

    const senhaHash = await hashPassword(senha);

    await db.execute({
      sql: `
        INSERT INTO administradores (email, apelido, senha_hash, papel, status, ativo)
        VALUES (?, ?, ?, 'ADMIN', 'PENDENTE', 1)
      `,
      args: [email, apelido, senhaHash],
    });

    return NextResponse.json(
      {
        message:
          "Solicitação enviada com sucesso. Seu acesso aguarda liberação do administrador principal.",
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Erro em POST /api/admin/cadastro:", err);
    return NextResponse.json(
      { error: "Erro interno ao solicitar cadastro." },
      { status: 500 },
    );
  }
}
