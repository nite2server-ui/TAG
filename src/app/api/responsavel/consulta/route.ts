import { NextResponse, type NextRequest } from "next/server";
import { normalizeTagUid } from "@/lib/access-key";
import {
  formatTimeHHMM,
  getRecifeNow,
  getWeekDateRange,
  isFutureDateInRecife,
  isValidDateString,
} from "@/lib/datetime";
import { fetchStudentMonthMovements } from "@/lib/movimentacoes";
import { requireTursoClient } from "@/lib/turso";

export async function POST(request: NextRequest) {
  let body: { tag_uid?: unknown; data?: unknown; mes?: unknown };
  try {
    body = (await request.json()) as {
      tag_uid?: unknown;
      data?: unknown;
      mes?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  if (typeof body.tag_uid !== "string" || !body.tag_uid.trim()) {
    return NextResponse.json(
      { error: "Informe a tag de identificação." },
      { status: 400 },
    );
  }

  const tagUid = normalizeTagUid(body.tag_uid);
  const rawDate =
    typeof body.data === "string" && body.data.trim() ? body.data.trim() : null;
  const rawMes =
    typeof body.mes === "string" && body.mes.trim() ? body.mes.trim() : null;

  if (rawDate) {
    if (!isValidDateString(rawDate)) {
      return NextResponse.json(
        { error: "Data inválida. Use o formato YYYY-MM-DD." },
        { status: 400 },
      );
    }

    if (isFutureDateInRecife(rawDate)) {
      return NextResponse.json(
        { error: "Não é possível consultar datas futuras." },
        { status: 400 },
      );
    }
  }

  if (rawMes) {
    if (!getWeekDateRange(rawMes, "todas")) {
      return NextResponse.json(
        { error: "Mês inválido. Use o formato YYYY-MM." },
        { status: 400 },
      );
    }

    const currentMes = getRecifeNow().dataRegistro.slice(0, 7);
    if (rawMes > currentMes) {
      return NextResponse.json(
        { error: "Não é possível consultar meses futuros." },
        { status: 400 },
      );
    }
  }

  try {
    const db = requireTursoClient();

    const alunoResult = await db.execute({
      sql: "SELECT id, tag_uid FROM alunos WHERE tag_uid = ? AND ativo = 1 LIMIT 1",
      args: [tagUid],
    });

    const aluno = alunoResult.rows[0];
    if (!aluno) {
      return NextResponse.json(
        { error: "Tag não encontrada ou inativa." },
        { status: 404 },
      );
    }

    const alunoId = Number(aluno.id);
    const resolvedTagUid = String(aluno.tag_uid);

    if (rawDate) {
      const registrosResult = await db.execute({
        sql: `
          SELECT id, hora_registro, tipo_evento
          FROM registros_ponto
          WHERE aluno_id = ? AND data_registro = ?
          ORDER BY hora_registro ASC, id ASC
        `,
        args: [alunoId, rawDate],
      });

      const registros = registrosResult.rows.map((row) => ({
        id: Number(row.id),
        hora_registro: String(row.hora_registro),
        hora_formatada: formatTimeHHMM(String(row.hora_registro)),
        tipo_evento: String(row.tipo_evento),
      }));

      const primeiraSaida = registros.find(
        (r) => r.tipo_evento === "SAIDA_ALMOCO",
      );
      const ultimoRetorno = [...registros]
        .reverse()
        .find((r) => r.tipo_evento === "RETORNO_TARDE");

      return NextResponse.json({
        aluno_id: alunoId,
        tag_uid: resolvedTagUid,
        data: rawDate,
        saida_almoco: primeiraSaida?.hora_formatada ?? null,
        retorno_tarde: ultimoRetorno?.hora_formatada ?? null,
        registros,
      });
    }

    const targetMes = rawMes ?? getRecifeNow().dataRegistro.slice(0, 7);
    const dias =
      (await fetchStudentMonthMovements(db, alunoId, targetMes)) ?? [];

    return NextResponse.json({
      aluno_id: alunoId,
      tag_uid: resolvedTagUid,
      mes: targetMes,
      dias,
    });
  } catch (err) {
    console.error("Erro em POST /api/responsavel/consulta:", err);
    return NextResponse.json(
      { error: "Erro interno ao consultar registros." },
      { status: 500 },
    );
  }
}
