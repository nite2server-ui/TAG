import type { Client } from "@libsql/client";
import ExcelJS from "exceljs";
import { formatTimeHHMM, getWeekDateRange } from "@/lib/datetime";

export interface DailyMovementRow {
  data: string;
  data_br: string;
  saida_almoco: string | null;
  retorno_tarde: string | null;
  resumo: string;
}

export interface LiveMovementItem {
  id: number;
  aluno_id: number;
  tag_uid: string;
  data_registro: string;
  hora_registro: string;
  hora_formatada: string;
  tipo_evento: "SAIDA_ALMOCO" | "RETORNO_TARDE";
  acao: "saiu" | "voltou";
  estacao_id: string;
  mensagem: string;
  criado_em_utc: string;
}

export interface TagSummaryItem {
  alunoId: number;
  tagUid: string;
  saidas: number;
  retornos: number;
  diasSemRetorno: number;
  datasSemRetorno: string[];
}

export interface StyledColumnSpec {
  header: string;
  key: string;
  width: number;
  align?: "left" | "center" | "right";
}

export interface CellHighlight {
  fillHex: string;
  fontHex: string;
  bold?: boolean;
}

export interface StyledSheetSpec {
  name: string;
  theme: "green" | "red";
  columns: StyledColumnSpec[];
  rows: Array<Record<string, string | number>>;
  highlightCell?: (
    colKey: string,
    value: string | number,
  ) => CellHighlight | null;
}

export function formatDateBr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function summarizeDay(saida: string | null, retorno: string | null): string {
  if (saida && retorno) return "Saiu e voltou";
  if (saida) return "Saiu (sem retorno registrado)";
  if (retorno) return "Retornou";
  return "Sem registro";
}

export function groupDailyMovements(
  rows: Array<{
    data_registro: string;
    hora_registro: string;
    tipo_evento: string;
  }>,
): DailyMovementRow[] {
  const byDate = new Map<
    string,
    { saida: string | null; retorno: string | null }
  >();

  for (const row of rows) {
    const data = row.data_registro;
    const hora = formatTimeHHMM(row.hora_registro) ?? row.hora_registro;
    const existing = byDate.get(data) ?? { saida: null, retorno: null };

    if (row.tipo_evento === "SAIDA_ALMOCO" && !existing.saida) {
      existing.saida = hora;
    } else if (row.tipo_evento === "RETORNO_TARDE") {
      existing.retorno = hora;
    }

    byDate.set(data, existing);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([data, times]) => ({
      data,
      data_br: formatDateBr(data),
      saida_almoco: times.saida,
      retorno_tarde: times.retorno,
      resumo: summarizeDay(times.saida, times.retorno),
    }));
}

export function buildTagSummaryRows(
  rows: Array<{
    aluno_id?: number;
    tag_uid: string;
    data_registro: string;
    tipo_evento: string;
  }>,
): TagSummaryItem[] {
  const byTag = new Map<
    string,
    {
      alunoId: number;
      saidas: number;
      retornos: number;
      byDay: Map<string, { saidas: number; retornos: number }>;
    }
  >();

  for (const row of rows) {
    const tag = row.tag_uid;
    const entry = byTag.get(tag) ?? {
      alunoId: row.aluno_id ?? 0,
      saidas: 0,
      retornos: 0,
      byDay: new Map(),
    };
    const dayCounts = entry.byDay.get(row.data_registro) ?? {
      saidas: 0,
      retornos: 0,
    };

    if (row.tipo_evento === "SAIDA_ALMOCO") {
      entry.saidas += 1;
      dayCounts.saidas += 1;
    } else if (row.tipo_evento === "RETORNO_TARDE") {
      entry.retornos += 1;
      dayCounts.retornos += 1;
    }

    entry.byDay.set(row.data_registro, dayCounts);
    byTag.set(tag, entry);
  }

  return Array.from(byTag.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tagUid, stats]) => {
      const datasSemRetorno = Array.from(stats.byDay.entries())
        .filter(([, day]) => day.saidas > day.retornos)
        .map(([date]) => date)
        .sort((a, b) => a.localeCompare(b))
        .map(formatDateBr);

      return {
        alunoId: stats.alunoId,
        tagUid,
        saidas: stats.saidas,
        retornos: stats.retornos,
        diasSemRetorno: datasSemRetorno.length,
        datasSemRetorno,
      };
    });
}

export async function fetchStudentMonthMovements(
  db: Client,
  alunoId: number,
  mes: string,
): Promise<DailyMovementRow[] | null> {
  const range = getWeekDateRange(mes, "todas");
  if (!range) return null;

  const result = await db.execute({
    sql: `
      SELECT data_registro, hora_registro, tipo_evento
      FROM registros_ponto
      WHERE aluno_id = ? AND data_registro >= ? AND data_registro <= ?
      ORDER BY data_registro ASC, hora_registro ASC, id ASC
    `,
    args: [alunoId, range.startDate, range.endDate],
  });

  const normalized = result.rows.map((row) => ({
    data_registro: String(row.data_registro),
    hora_registro: String(row.hora_registro),
    tipo_evento: String(row.tipo_evento),
  }));

  return groupDailyMovements(normalized);
}

export async function fetchRecentMovements(
  db: Client,
  limit = 30,
): Promise<LiveMovementItem[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);

  const result = await db.execute({
    sql: `
      SELECT
        r.id,
        r.aluno_id,
        a.tag_uid,
        r.data_registro,
        r.hora_registro,
        r.tipo_evento,
        r.criado_em_utc,
        COALESCE(l.estacao_id, 'portaria-principal') AS estacao_id
      FROM registros_ponto r
      INNER JOIN alunos a ON a.id = r.aluno_id
      LEFT JOIN leituras_nfc l ON l.id = r.leitura_id
      ORDER BY r.criado_em_utc DESC, r.id DESC
      LIMIT ?
    `,
    args: [safeLimit],
  });

  return result.rows.map((row) => {
    const alunoId = Number(row.aluno_id);
    const tagUid = String(row.tag_uid);
    const horaRegistro = String(row.hora_registro);
    const horaFormatada = formatTimeHHMM(horaRegistro) ?? horaRegistro;
    const tipoEvento =
      String(row.tipo_evento) === "RETORNO_TARDE"
        ? "RETORNO_TARDE"
        : "SAIDA_ALMOCO";
    const acao = tipoEvento === "SAIDA_ALMOCO" ? "saiu" : "voltou";

    return {
      id: Number(row.id),
      aluno_id: alunoId,
      tag_uid: tagUid,
      data_registro: String(row.data_registro),
      hora_registro: horaRegistro,
      hora_formatada: horaFormatada,
      tipo_evento: tipoEvento,
      acao,
      estacao_id: String(row.estacao_id),
      mensagem: `Aluno #${alunoId} ${acao} às ${horaFormatada}`,
      criado_em_utc: String(row.criado_em_utc),
    };
  });
}

function getExcelColLetter(colIndex1Based: number): string {
  let n = colIndex1Based;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

const THEME_PALETTE = {
  green: { headerBg: "FF169B42", zebraBg: "FFF2FBF6" },
  red: { headerBg: "FFE53935", zebraBg: "FFFFF5F5" },
} as const;

const THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFD4D4D8" } },
  left: { style: "thin" as const, color: { argb: "FFD4D4D8" } },
  bottom: { style: "thin" as const, color: { argb: "FFD4D4D8" } },
  right: { style: "thin" as const, color: { argb: "FFD4D4D8" } },
};

export async function buildStyledXlsxBuffer(
  sheets: StyledSheetSpec[],
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TAG — Tecnologia de Acesso e Gestão";
  workbook.created = new Date();

  for (const spec of sheets) {
    const palette = THEME_PALETTE[spec.theme];
    const worksheet = workbook.addWorksheet(spec.name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    worksheet.columns = spec.columns.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width,
    }));

    const headerRow = worksheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell, colNumber) => {
      const colSpec = spec.columns[colNumber - 1];
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: palette.headerBg },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: colSpec?.align ?? "left",
        wrapText: true,
      };
      cell.border = THIN_BORDER;
    });

    if (spec.columns.length > 0) {
      const lastCol = getExcelColLetter(spec.columns.length);
      worksheet.autoFilter = `A1:${lastCol}1`;
    }

    spec.rows.forEach((rowData, rowIndex) => {
      const row = worksheet.addRow(rowData);
      row.height = 22;
      const isEven = rowIndex % 2 === 1;

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const colSpec = spec.columns[colNumber - 1];
        if (!colSpec) return;

        const rawVal = rowData[colSpec.key] ?? "";
        const customHighlight =
          spec.highlightCell?.(colSpec.key, rawVal) ?? null;

        cell.font = {
          name: "Calibri",
          size: 10.5,
          bold: customHighlight?.bold ?? false,
          color: { argb: customHighlight?.fontHex ?? "FF18181B" },
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb:
              customHighlight?.fillHex ??
              (isEven ? palette.zebraBg : "FFFFFFFF"),
          },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: colSpec.align ?? "left",
        };
        cell.border = THIN_BORDER;
      });
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
