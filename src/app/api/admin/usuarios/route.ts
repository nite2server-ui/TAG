import { NextResponse, type NextRequest } from "next/server";
import { requireActiveAdminFromRequest } from "@/lib/admin-session";
import { hashPassword, type AdminRole, type AdminStatus } from "@/lib/auth";
import { requireTursoClient } from "@/lib/turso";
import { validateAdminInput, validateTagUidInput } from "@/lib/validators";

type UserFilterType = "TODOS" | "ADMIN_PRINCIPAL" | "ADMIN" | "ALUNO";

function parseUserFilter(raw: string | null): UserFilterType | null {
  if (!raw) return "TODOS";
  const normalized = raw.trim().toUpperCase();
  if (
    normalized === "TODOS" ||
    normalized === "ADMIN_PRINCIPAL" ||
    normalized === "ADMIN" ||
    normalized === "ALUNO"
  ) {
    return normalized;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  if (session.papel !== "ADMIN_PRINCIPAL") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador principal." },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const tipo = parseUserFilter(searchParams.get("tipo"));
  if (!tipo) {
    return NextResponse.json(
      {
        error: "Tipo inválido. Use TODOS, ADMIN_PRINCIPAL, ADMIN ou ALUNO.",
      },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();

    const [adminsResult, alunosResult] = await Promise.all([
      db.execute({
        sql: `
          SELECT id, email, apelido, papel, status, ativo, criado_em
          FROM administradores
          ORDER BY
            CASE papel WHEN 'ADMIN_PRINCIPAL' THEN 0 ELSE 1 END,
            id DESC
        `,
        args: [],
      }),
      db.execute({
        sql: `
          SELECT id, tag_uid, ativo, criado_em
          FROM alunos
          ORDER BY id DESC
        `,
        args: [],
      }),
    ]);

    const admins = adminsResult.rows.map((row) => ({
      tipo: String(row.papel) as AdminRole,
      id: Number(row.id),
      email: String(row.email),
      apelido: String(row.apelido),
      papel: String(row.papel) as AdminRole,
      status: String(row.status) as AdminStatus,
      ativo: Number(row.ativo) === 1,
      criado_em: String(row.criado_em),
    }));

    const alunos = alunosResult.rows.map((row) => ({
      tipo: "ALUNO" as const,
      id: Number(row.id),
      tag_uid: String(row.tag_uid),
      ativo: Number(row.ativo) === 1,
      criado_em: String(row.criado_em),
    }));

    const contagem = {
      total: admins.length + alunos.length,
      admin_principal: admins.filter((a) => a.papel === "ADMIN_PRINCIPAL")
        .length,
      admin: admins.filter((a) => a.papel === "ADMIN").length,
      aluno: alunos.length,
      pendentes: admins.filter((a) => a.status === "PENDENTE").length,
      admins_desativados: admins.filter((a) => !a.ativo).length,
    };

    const usuarios =
      tipo === "ADMIN_PRINCIPAL"
        ? admins.filter((a) => a.papel === "ADMIN_PRINCIPAL")
        : tipo === "ADMIN"
          ? admins.filter((a) => a.papel === "ADMIN")
          : tipo === "ALUNO"
            ? alunos
            : [...admins, ...alunos];

    return NextResponse.json({ contagem, usuarios });
  } catch (err) {
    console.error("Erro em GET /api/admin/usuarios:", err);
    return NextResponse.json(
      { error: "Erro interno ao listar usuários." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  if (session.papel !== "ADMIN_PRINCIPAL") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador principal." },
      { status: 403 },
    );
  }

  let body: {
    tipo?: unknown;
    tag_uid?: unknown;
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

  const tipo =
    typeof body.tipo === "string" ? body.tipo.trim().toUpperCase() : "";

  if (tipo !== "ALUNO" && tipo !== "ADMIN" && tipo !== "ADMIN_PRINCIPAL") {
    return NextResponse.json(
      {
        error: "Tipo de usuário inválido. Use ALUNO, ADMIN ou ADMIN_PRINCIPAL.",
      },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();

    if (tipo === "ALUNO") {
      const parsedTag = validateTagUidInput(body.tag_uid);
      if (!parsedTag.ok) {
        return NextResponse.json({ error: parsedTag.error }, { status: 400 });
      }

      const existing = await db.execute({
        sql: "SELECT id FROM alunos WHERE tag_uid = ? LIMIT 1",
        args: [parsedTag.tagUid],
      });
      if (existing.rows.length > 0) {
        return NextResponse.json(
          { error: "Esta tag já está cadastrada." },
          { status: 409 },
        );
      }

      const insertResult = await db.execute({
        sql: "INSERT INTO alunos (tag_uid, ativo) VALUES (?, 1)",
        args: [parsedTag.tagUid],
      });

      return NextResponse.json(
        {
          usuario: {
            tipo: "ALUNO" as const,
            id: Number(insertResult.lastInsertRowid ?? 0),
            tag_uid: parsedTag.tagUid,
            ativo: true,
          },
        },
        { status: 201 },
      );
    }

    const parsedAdmin = validateAdminInput(body);
    if (!parsedAdmin.ok) {
      return NextResponse.json({ error: parsedAdmin.error }, { status: 400 });
    }

    const { email, apelido, senha } = parsedAdmin.data;
    const existingAdmin = await db.execute({
      sql: "SELECT id FROM administradores WHERE LOWER(email) = LOWER(?) OR LOWER(apelido) = LOWER(?) LIMIT 1",
      args: [email, apelido],
    });
    if (existingAdmin.rows.length > 0) {
      return NextResponse.json(
        {
          error:
            "Já existe um administrador cadastrado com este e-mail ou apelido.",
        },
        { status: 409 },
      );
    }

    const senhaHash = await hashPassword(senha);
    const papel = tipo as AdminRole;

    const insertResult = await db.execute({
      sql: `
        INSERT INTO administradores (email, apelido, senha_hash, papel, status, ativo)
        VALUES (?, ?, ?, ?, 'APROVADO', 1)
      `,
      args: [email, apelido, senhaHash, papel],
    });

    return NextResponse.json(
      {
        usuario: {
          tipo: papel,
          id: Number(insertResult.lastInsertRowid ?? 0),
          email,
          apelido,
          papel,
          status: "APROVADO" as const,
          ativo: true,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Erro em POST /api/admin/usuarios:", err);
    return NextResponse.json(
      { error: "Erro interno ao cadastrar usuário." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  if (session.papel !== "ADMIN_PRINCIPAL") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador principal." },
      { status: 403 },
    );
  }

  let body: {
    tipo?: unknown;
    id?: unknown;
    ativo?: unknown;
    status?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const tipo =
    typeof body.tipo === "string" ? body.tipo.trim().toUpperCase() : "";
  const id = Number(body.id);

  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }

  try {
    const db = requireTursoClient();

    if (tipo === "ALUNO") {
      if (typeof body.ativo !== "boolean") {
        return NextResponse.json(
          { error: "Informe ativo como booleano." },
          { status: 400 },
        );
      }

      const result = await db.execute({
        sql: "UPDATE alunos SET ativo = ? WHERE id = ?",
        args: [body.ativo ? 1 : 0, id],
      });

      if (result.rowsAffected === 0) {
        return NextResponse.json(
          { error: "Aluno não encontrado." },
          { status: 404 },
        );
      }

      return NextResponse.json({
        tipo: "ALUNO",
        id,
        ativo: body.ativo,
      });
    }

    if (tipo === "ADMIN" || tipo === "ADMIN_PRINCIPAL") {
      if (id === session.id) {
        return NextResponse.json(
          { error: "Não é permitido alterar ou desativar a própria conta." },
          { status: 400 },
        );
      }

      const hasAtivo = typeof body.ativo === "boolean";
      const status =
        typeof body.status === "string"
          ? body.status.trim().toUpperCase()
          : undefined;

      if (
        status !== undefined &&
        status !== "APROVADO" &&
        status !== "RECUSADO" &&
        status !== "PENDENTE"
      ) {
        return NextResponse.json(
          { error: "Status inválido." },
          { status: 400 },
        );
      }

      if (!hasAtivo && status === undefined) {
        return NextResponse.json(
          { error: "Informe ativo ou status para atualizar o administrador." },
          { status: 400 },
        );
      }

      const setClauses: string[] = [];
      const args: Array<string | number> = [];

      if (hasAtivo) {
        setClauses.push("ativo = ?");
        args.push(body.ativo ? 1 : 0);
      }

      if (status !== undefined) {
        setClauses.push("status = ?");
        args.push(status);
      }

      args.push(id);

      const result = await db.execute({
        sql: `UPDATE administradores SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      if (result.rowsAffected === 0) {
        return NextResponse.json(
          { error: "Administrador não encontrado." },
          { status: 404 },
        );
      }

      const updated = await db.execute({
        sql: "SELECT papel, status, ativo FROM administradores WHERE id = ? LIMIT 1",
        args: [id],
      });
      const row = updated.rows[0];

      return NextResponse.json({
        tipo: String(row.papel),
        id,
        status: String(row.status),
        ativo: Number(row.ativo) === 1,
      });
    }

    return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
  } catch (err) {
    console.error("Erro em PATCH /api/admin/usuarios:", err);
    return NextResponse.json(
      { error: "Erro interno ao atualizar usuário." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  if (session.papel !== "ADMIN_PRINCIPAL") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador principal." },
      { status: 403 },
    );
  }

  let body: { tipo?: unknown; id?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const tipo =
    typeof body.tipo === "string" ? body.tipo.trim().toUpperCase() : "";
  const id = Number(body.id);

  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }

  try {
    const db = requireTursoClient();

    if (tipo === "ALUNO") {
      await db.execute({
        sql: "DELETE FROM registros_ponto WHERE aluno_id = ?",
        args: [id],
      });

      const result = await db.execute({
        sql: "DELETE FROM alunos WHERE id = ?",
        args: [id],
      });

      if (result.rowsAffected === 0) {
        return NextResponse.json(
          { error: "Aluno não encontrado." },
          { status: 404 },
        );
      }

      return NextResponse.json({ deleted: true, tipo: "ALUNO", id });
    }

    if (tipo === "ADMIN" || tipo === "ADMIN_PRINCIPAL") {
      if (id === session.id) {
        return NextResponse.json(
          { error: "Não é permitido excluir a própria conta." },
          { status: 400 },
        );
      }

      const result = await db.execute({
        sql: "DELETE FROM administradores WHERE id = ?",
        args: [id],
      });

      if (result.rowsAffected === 0) {
        return NextResponse.json(
          { error: "Administrador não encontrado." },
          { status: 404 },
        );
      }

      return NextResponse.json({ deleted: true, tipo, id });
    }

    return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
  } catch (err) {
    console.error("Erro em DELETE /api/admin/usuarios:", err);
    return NextResponse.json(
      { error: "Erro interno ao excluir usuário." },
      { status: 500 },
    );
  }
}
