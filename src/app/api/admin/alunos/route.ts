import { NextResponse, type NextRequest } from "next/server";
import { requireActiveAdminFromRequest } from "@/lib/admin-session";
import { requireTursoClient } from "@/lib/turso";
import { validateTagUidInput } from "@/lib/validators";

export async function GET(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const db = requireTursoClient();
    const result = await db.execute({
      sql: `
        SELECT id, tag_uid, ativo, criado_em
        FROM alunos
        WHERE ativo = 1
        ORDER BY id DESC
        LIMIT 50
      `,
      args: [],
    });

    const alunos = result.rows.map((row) => ({
      id: Number(row.id),
      tag_uid: String(row.tag_uid),
      ativo: Number(row.ativo) === 1,
      criado_em: String(row.criado_em),
    }));

    return NextResponse.json({ alunos });
  } catch (err) {
    console.error("Erro em GET /api/admin/alunos:", err);
    return NextResponse.json(
      { error: "Erro interno ao listar alunos." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let body: { tag_uid?: unknown };
  try {
    body = (await request.json()) as { tag_uid?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const parsed = validateTagUidInput(body.tag_uid);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { tagUid } = parsed;

  try {
    const db = requireTursoClient();

    const existingTag = await db.execute({
      sql: "SELECT id FROM alunos WHERE tag_uid = ? LIMIT 1",
      args: [tagUid],
    });

    if (existingTag.rows.length > 0) {
      return NextResponse.json(
        { error: "Esta tag já está cadastrada." },
        { status: 409 },
      );
    }

    const insertResult = await db.execute({
      sql: `
        INSERT INTO alunos (tag_uid, ativo)
        VALUES (?, 1)
      `,
      args: [tagUid],
    });

    return NextResponse.json(
      {
        aluno: {
          id: Number(insertResult.lastInsertRowid ?? 0),
          tag_uid: tagUid,
          ativo: true,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Erro em POST /api/admin/alunos:", err);
    return NextResponse.json(
      { error: "Erro interno ao cadastrar aluno." },
      { status: 500 },
    );
  }
}
