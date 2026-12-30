import { NextResponse, type NextRequest } from "next/server";
import { requireActiveAdminFromRequest } from "@/lib/admin-session";
import { formatTimeHHMM, getWeekDateRange } from "@/lib/datetime";
import {
  buildStyledXlsxBuffer,
  buildTagSummaryRows,
  formatDateBr,
  type StyledColumnSpec,
} from "@/lib/movimentacoes";
import { requireTursoClient } from "@/lib/turso";

const EVENT_LABELS: Record<string, string> = {
  SAIDA_ALMOCO: "Saída para o almoço",
  RETORNO_TARDE: "Retorno para a escola",
};

export async function GET(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const mes = searchParams.get("mes") ?? "";
  const semana = searchParams.get("semana") ?? "todas";

  const range = getWeekDateRange(mes, semana);
  if (!range) {
    return NextResponse.json(
      {
        error:
          "Parâmetros inválidos. Informe mes=YYYY-MM e semana=todas|1|2|3|4|5.",
      },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();

    const rows = range.hasDays
      ? (
          await db.execute({
            sql: `
              SELECT
                r.data_registro,
                r.hora_registro,
                r.tipo_evento,
                r.aluno_id,
                a.tag_uid
              FROM registros_ponto r
              INNER JOIN alunos a ON a.id = r.aluno_id
              WHERE r.data_registro >= ? AND r.data_registro <= ?
              ORDER BY r.data_registro ASC, r.hora_registro ASC, r.id ASC
            `,
            args: [range.startDate, range.endDate],
          })
        ).rows
      : [];

    const normalizedRows = rows.map((row) => ({
      data_registro: String(row.data_registro),
      hora_registro: String(row.hora_registro),
      tipo_evento: String(row.tipo_evento),
      aluno_id: Number(row.aluno_id),
      tag_uid: String(row.tag_uid),
    }));

    const frequenciaRows = normalizedRows.map((row) => ({
      data: formatDateBr(row.data_registro),
      hora: formatTimeHHMM(row.hora_registro) ?? row.hora_registro,
      aluno_id: `#${row.aluno_id}`,
      tag_uid: row.tag_uid,
      evento: EVENT_LABELS[row.tipo_evento] ?? row.tipo_evento,
    }));

    const summaryItems = buildTagSummaryRows(normalizedRows);
    const maxMissingCols = Math.max(
      1,
      ...summaryItems.map((item) => item.datasSemRetorno.length),
    );

    const summaryColumns: StyledColumnSpec[] = [
      { header: "ID do Aluno", key: "aluno_id", width: 15, align: "center" },
      { header: "Tag UID", key: "tag_uid", width: 20, align: "left" },
      { header: "Saídas", key: "saidas", width: 13, align: "center" },
      { header: "Retornos", key: "retornos", width: 13, align: "center" },
      {
        header: "Dias sem retorno",
        key: "dias_sem_retorno",
        width: 20,
        align: "center",
      },
      ...Array.from({ length: maxMissingCols }, (_, idx) => ({
        header: `Data sem retorno ${idx + 1}`,
        key: `data_sem_retorno_${idx + 1}`,
        width: 20,
        align: "center" as const,
      })),
    ];

    const summaryRows = summaryItems.map((item) => {
      const record: Record<string, string | number> = {
        aluno_id: `#${item.alunoId}`,
        tag_uid: item.tagUid,
        saidas: item.saidas,
        retornos: item.retornos,
        dias_sem_retorno: item.diasSemRetorno,
      };
      for (let i = 0; i < maxMissingCols; i += 1) {
        record[`data_sem_retorno_${i + 1}`] = item.datasSemRetorno[i] ?? "";
      }
      return record;
    });

    const bytes = await buildStyledXlsxBuffer([
      {
        name: "Frequencia",
        theme: "green",
        columns: [
          { header: "Data", key: "data", width: 15, align: "center" },
          { header: "Hora", key: "hora", width: 12, align: "center" },
          { header: "ID do Aluno", key: "aluno_id", width: 15, align: "center" },
          { header: "Tag UID", key: "tag_uid", width: 20, align: "left" },
          { header: "Evento", key: "evento", width: 26, align: "left" },
        ],
        rows: frequenciaRows,
        highlightCell: (colKey, value) => {
          if (colKey !== "evento") return null;
          if (value === "Saída para o almoço") {
            return { fillHex: "FFFFF3BF", fontHex: "FF713F12", bold: true };
          }
          if (value === "Retorno para a escola") {
            return { fillHex: "FFDCFCE7", fontHex: "FF14532D", bold: true };
          }
          return null;
        },
      },
      {
        name: "Resumo por Tag",
        theme: "green",
        columns: summaryColumns,
        rows: summaryRows,
        highlightCell: (colKey, value) => {
          if (colKey === "dias_sem_retorno" && typeof value === "number") {
            return value > 0
              ? { fillHex: "FFFDECEC", fontHex: "FF9F1F1C", bold: true }
              : { fillHex: "FFDCFCE7", fontHex: "FF14532D", bold: true };
          }
          if (
            colKey.startsWith("data_sem_retorno_") &&
            typeof value === "string" &&
            value.length > 0
          ) {
            return { fillHex: "FFFDECEC", fontHex: "FF9F1F1C", bold: true };
          }
          return null;
        },
      },
    ]);

    const safeMes = mes.trim();
    const filename = `relatorio-ponto-${safeMes}-${range.slug}.xlsx`;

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
    console.error("Erro em GET /api/admin/relatorio:", err);
    return NextResponse.json(
      { error: "Erro interno ao gerar relatório." },
      { status: 500 },
    );
  }
}
