import { NextResponse, type NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth";
import { requireTursoClient } from "@/lib/turso";
import { validateAdminInput } from "@/lib/validators";

export async function POST(request: NextRequest) {
  let body: { nome_completo?: unknown; apelido?: unknown; senha?: unknown };
  try {
    body = (await request.json()) as {
      nome_completo?: unknown;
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

  const { nomeCompleto, apelido, senha } = parsed.data;

  try {
    const db = requireTursoClient();

    const existing = await db.execute({
      sql: "SELECT id FROM administradores WHERE LOWER(apelido) = LOWER(?) LIMIT 1",
      args: [apelido],
    });

    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: "Já existe um administrador cadastrado com este apelido." },
        { status: 409 },
      );
    }

    const senhaHash = await hashPassword(senha);

    await db.execute({
      sql: `
        INSERT INTO administradores (nome_completo, apelido, senha_hash, papel, status)
        VALUES (?, ?, ?, 'ADMIN', 'PENDENTE')
      `,
      args: [nomeCompleto, apelido, senhaHash],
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
