import { NextResponse, type NextRequest } from "next/server";
import { normalizeTagUid } from "@/lib/access-key";
import { getRecifeNow, getWeekDateRange } from "@/lib/datetime";
import {
  buildStyledXlsxBuffer,
  fetchStudentMonthMovements,
} from "@/lib/movimentacoes";
import { requireTursoClient } from "@/lib/turso";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawTag = searchParams.get("tag_uid") ?? "";
  const mes =
    searchParams.get("mes")?.trim() || getRecifeNow().dataRegistro.slice(0, 7);

  if (!rawTag.trim()) {
    return NextResponse.json(
      { error: "Informe a tag de identificação." },
      { status: 400 },
    );
  }

  if (!getWeekDateRange(mes, "todas")) {
    return NextResponse.json(
      { error: "Mês inválido. Use o formato YYYY-MM." },
      { status: 400 },
    );
  }

  const currentMes = getRecifeNow().dataRegistro.slice(0, 7);
  if (mes > currentMes) {
    return NextResponse.json(
      { error: "Não é possível exportar meses futuros." },
      { status: 400 },
    );
  }

  const tagUid = normalizeTagUid(rawTag);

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
    const dias = (await fetchStudentMonthMovements(db, alunoId, mes)) ?? [];

    const sheetRows = dias.map((dia) => ({
      data: dia.data_br,
      aluno_id: `#${alunoId}`,
      tag_uid: resolvedTagUid,
      saida: dia.saida_almoco ?? "Sem registro",
      retorno: dia.retorno_tarde ?? "Sem registro",
      movimentacao: dia.resumo,
    }));

    const bytes = await buildStyledXlsxBuffer([
      {
        name: "Movimentacoes",
        theme: "red",
        columns: [
          { header: "Data", key: "data", width: 15, align: "center" },
          { header: "ID do Aluno", key: "aluno_id", width: 15, align: "center" },
          { header: "Tag UID", key: "tag_uid", width: 18, align: "center" },
          {
            header: "Saída (Almoço)",
            key: "saida",
            width: 18,
            align: "center",
          },
          {
            header: "Retorno (Tarde)",
            key: "retorno",
            width: 18,
            align: "center",
          },
          {
            header: "Movimentação",
            key: "movimentacao",
            width: 28,
            align: "left",
          },
        ],
        rows: sheetRows,
        highlightCell: (colKey, value) => {
          if (colKey !== "movimentacao" || typeof value !== "string") {
            return null;
          }
          if (value === "Saiu e voltou") {
            return { fillHex: "FFDCFCE7", fontHex: "FF14532D", bold: true };
          }
          if (value.startsWith("Saiu")) {
            return { fillHex: "FFFFF3BF", fontHex: "FF713F12", bold: true };
          }
          return null;
        },
      },
    ]);

    const filename = `movimentacoes-tag-${resolvedTagUid}-${mes}.xlsx`;

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Erro em GET /api/responsavel/relatorio:", err);
    return NextResponse.json(
      { error: "Erro interno ao gerar planilha individual." },
      { status: 500 },
    );
  }
}
