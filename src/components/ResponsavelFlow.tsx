"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import { formatFullDatePtBr, getDaysInMonth } from "@/lib/datetime";
import type { DailyMovementRow } from "@/lib/movimentacoes";

interface ResponsavelFlowProps {
  todayRecife: string; // YYYY-MM-DD
}

interface StudentInfo {
  alunoId: number;
  tagUid: string;
}

interface DayResult {
  data: string;
  saidaAlmoco: string | null;
  retornoTarde: string | null;
}

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function parseYMD(dateStr: string): {
  year: number;
  month: number;
  day: number;
} {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function toYMD(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function toYM(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function ResponsavelFlow({ todayRecife }: ResponsavelFlowProps) {
  const today = parseYMD(todayRecife);

  const [step, setStep] = useState<"tag" | "sheet" | "calendar" | "result">(
    "tag",
  );
  const [tagInput, setTagInput] = useState("");
  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [viewYear, setViewYear] = useState(today.year);
  const [viewMonth, setViewMonth] = useState(today.month); // 1..12
  const [monthRows, setMonthRows] = useState<DailyMovementRow[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayRecife);
  const [dayResult, setDayResult] = useState<DayResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchMonthSheet(tagUid: string, year: number, month: number) {
    setLoading(true);
    setError(null);
    const mes = toYM(year, month);

    try {
      const response = await fetch("/api/responsavel/consulta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag_uid: tagUid, mes }),
      });

      const payload = (await response.json()) as {
        aluno_id?: number;
        tag_uid?: string;
        dias?: DailyMovementRow[];
        error?: string;
      };

      if (!response.ok || !payload.aluno_id || !payload.tag_uid) {
        setError(payload.error ?? "Tag não encontrada.");
        return false;
      }

      setStudent({
        alunoId: payload.aluno_id,
        tagUid: payload.tag_uid,
      });
      setMonthRows(payload.dias ?? []);
      return true;
    } catch {
      setError("Erro de conexão ao consultar a tag. Tente novamente.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function handleValidateTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = tagInput.trim();
    if (!cleaned) {
      setError("Informe a tag de identificação.");
      return;
    }

    const ok = await fetchMonthSheet(cleaned, today.year, today.month);
    if (ok) {
      setSelectedDate(todayRecife);
      setViewYear(today.year);
      setViewMonth(today.month);
      setStep("sheet");
    }
  }

  async function handleFetchDay() {
    if (!student || !selectedDate) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/responsavel/consulta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tag_uid: student.tagUid,
          data: selectedDate,
        }),
      });

      const payload = (await response.json()) as {
        data?: string;
        saida_almoco?: string | null;
        retorno_tarde?: string | null;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Não foi possível consultar esta data.");
        return;
      }

      setDayResult({
        data: payload.data ?? selectedDate,
        saidaAlmoco: payload.saida_almoco ?? null,
        retornoTarde: payload.retorno_tarde ?? null,
      });
      setStep("result");
    } catch {
      setError("Erro de conexão ao buscar os horários. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadSheet() {
    if (!student) return;
    setDownloading(true);
    setError(null);
    const mes = toYM(viewYear, viewMonth);

    try {
      const url = `/api/responsavel/relatorio?tag_uid=${encodeURIComponent(student.tagUid)}&mes=${encodeURIComponent(mes)}`;
      const response = await fetch(url);
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(errPayload.error ?? "Não foi possível baixar a planilha.");
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `movimentacoes-tag-${student.tagUid}-${mes}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setError("Erro de conexão ao baixar a planilha.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleChangeMonth(delta: -1 | 1) {
    if (!student) return;
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }

    if (
      nextYear > today.year ||
      (nextYear === today.year && nextMonth > today.month)
    ) {
      return;
    }

    setViewYear(nextYear);
    setViewMonth(nextMonth);
    if (step === "sheet") {
      await fetchMonthSheet(student.tagUid, nextYear, nextMonth);
    }
  }

  const canGoNextMonth =
    viewYear < today.year ||
    (viewYear === today.year && viewMonth < today.month);

  function handleNewSearch() {
    setStep("tag");
    setStudent(null);
    setMonthRows([]);
    setDayResult(null);
    setTagInput("");
    setError(null);
  }

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstWeekday = new Date(
    Date.UTC(viewYear, viewMonth - 1, 1, 12, 0, 0),
  ).getUTCDay();

  const calendarCells: Array<number | null> = [
    ...Array.from<null>({ length: firstWeekday }).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  while (calendarCells.length % 7 !== 0) {
    calendarCells.push(null);
  }

  return (
    <div className="flex w-full max-w-2xl flex-col items-center">
      <div className="mb-4 flex w-full items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-300 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
        {student && step !== "tag" ? (
          <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-medium text-white">
            Tag: {student.tagUid}
          </span>
        ) : null}
      </div>

      <h1 className="mb-5 text-center text-3xl font-bold tracking-tight text-white sm:text-4xl">
        Acesso Individual
      </h1>

      <div className="w-full rounded-3xl bg-[#e53935] p-6 shadow-2xl sm:p-8">
        {step === "tag" ? (
          <form onSubmit={handleValidateTag} className="space-y-5">
            <p className="text-center text-lg font-medium text-white sm:text-xl">
              Confira suas movimentações de saída e retorno
            </p>

            <div>
              <label
                htmlFor="tag-uid"
                className="mb-2 block text-base font-bold text-white"
              >
                Insira sua tag de identificação
              </label>
              <input
                id="tag-uid"
                name="tag_uid"
                type="text"
                autoComplete="off"
                placeholder="Ex.: 018973 ou A4F1902B"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                className="w-full rounded-xl bg-white px-4 py-3.5 text-base font-medium uppercase tracking-wider text-zinc-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-black/30 px-4 py-2.5 text-sm font-medium text-amber-100"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffd000] px-6 py-3.5 text-lg font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  buscando...
                </>
              ) : (
                "entrar"
              )}
            </button>
          </form>
        ) : null}

        {step === "sheet" && student ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-lg font-bold text-white">
                  Planilha de Movimentações
                </p>
                <p className="font-mono text-xs text-red-100">
                  Tag: {student.tagUid}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("calendar");
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-black/20 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-black/30"
              >
                <CalendarDays className="h-4 w-4" />
                Ver calendário
              </button>
            </div>

            <div className="rounded-2xl bg-white p-4 text-zinc-900 shadow-inner sm:p-5">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleChangeMonth(-1)}
                  aria-label="Mês anterior"
                  className="cursor-pointer rounded-lg p-1.5 text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <span className="text-lg font-bold capitalize text-zinc-900">
                  {MONTH_NAMES[viewMonth - 1]} {viewYear}
                </span>

                <button
                  type="button"
                  disabled={!canGoNextMonth || loading}
                  onClick={() => void handleChangeMonth(1)}
                  aria-label="Próximo mês"
                  className="cursor-pointer rounded-lg p-1.5 text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Carregando movimentações...
                </div>
              ) : monthRows.length === 0 ? (
                <p className="py-8 text-center text-sm text-zinc-500">
                  Nenhuma movimentação registrada neste mês para a tag{" "}
                  <span className="font-mono font-semibold">
                    {student.tagUid}
                  </span>
                  .
                </p>
              ) : (
                <div className="tag-scroll max-h-72 overflow-x-auto overflow-y-auto rounded-xl border border-zinc-200/80">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="sticky top-0 z-10 border-b-2 border-[#e53935]/20 bg-[#fdecec] text-[11px] font-bold uppercase tracking-wider text-[#9f1f1c]">
                      <tr>
                        <th className="px-3.5 py-2.5">Data</th>
                        <th className="px-3.5 py-2.5">Saída</th>
                        <th className="px-3.5 py-2.5">Retorno</th>
                        <th className="px-3.5 py-2.5 text-right">Resumo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80">
                      {monthRows.map((row) => (
                        <tr
                          key={row.data}
                          className="odd:bg-white even:bg-red-50/35 transition-colors hover:bg-red-50/75"
                        >
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-bold text-zinc-900">
                            {row.data_br}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-bold text-zinc-800">
                            {row.saida_almoco ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-bold text-zinc-800">
                            {row.retorno_tarde ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                row.saida_almoco && row.retorno_tarde
                                  ? "bg-[#169b42] text-white"
                                  : row.saida_almoco || row.retorno_tarde
                                    ? "bg-[#ffd000] text-zinc-950"
                                    : "bg-zinc-200 text-zinc-700"
                              }`}
                            >
                              {row.resumo}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-black/30 px-4 py-2.5 text-sm font-medium text-amber-100"
              >
                {error}
              </p>
            ) : null}

            <button
              type="button"
              onClick={handleDownloadSheet}
              disabled={downloading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffd000] px-6 py-3.5 text-lg font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {downloading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  gerando planilha...
                </>
              ) : (
                <>
                  <Download className="h-5 w-5" />
                  baixar planilha (.xlsx)
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleNewSearch}
              className="w-full cursor-pointer text-center text-sm font-medium text-white/90 underline-offset-4 hover:underline"
            >
              Consultar outra tag
            </button>
          </div>
        ) : null}

        {step === "calendar" && student ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-bold text-white">Escolha uma data</p>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("sheet");
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-black/20 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-black/30"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Voltar à planilha
              </button>
            </div>

            <div className="rounded-2xl bg-white p-4 text-zinc-900 shadow-inner sm:p-5">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-3">
                <button
                  type="button"
                  onClick={() => void handleChangeMonth(-1)}
                  aria-label="Mês anterior"
                  className="cursor-pointer rounded-lg p-1.5 text-zinc-700 transition-colors hover:bg-zinc-100"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <span className="text-lg font-bold capitalize text-zinc-900">
                  {MONTH_NAMES[viewMonth - 1]} {viewYear}
                </span>

                <button
                  type="button"
                  onClick={() => void handleChangeMonth(1)}
                  disabled={!canGoNextMonth}
                  aria-label="Próximo mês"
                  className="cursor-pointer rounded-lg p-1.5 text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-zinc-500">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="py-1">
                    {day}
                  </div>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1 text-center">
                {calendarCells.map((dayNumber, idx) => {
                  if (dayNumber === null) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="h-10 rounded-lg border border-transparent"
                      />
                    );
                  }

                  const cellDate = toYMD(viewYear, viewMonth, dayNumber);
                  const isFuture = cellDate > todayRecife;
                  const isSelected = cellDate === selectedDate;
                  const isToday = cellDate === todayRecife;

                  return (
                    <button
                      key={cellDate}
                      type="button"
                      disabled={isFuture}
                      onClick={() => {
                        setSelectedDate(cellDate);
                        setError(null);
                      }}
                      className={[
                        "h-10 rounded-lg border text-sm font-medium transition-colors",
                        isSelected
                          ? "border-[#1d4ed8] bg-[#bfdbfe] font-bold text-zinc-950"
                          : isFuture
                            ? "cursor-not-allowed border-zinc-100 bg-zinc-50 text-zinc-300"
                            : "cursor-pointer border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-100",
                        isToday && !isSelected
                          ? "ring-2 ring-inset ring-[#e53935]/60"
                          : "",
                      ].join(" ")}
                    >
                      {dayNumber}
                    </button>
                  );
                })}
              </div>
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-black/30 px-4 py-2.5 text-sm font-medium text-amber-100"
              >
                {error}
              </p>
            ) : null}

            <button
              type="button"
              onClick={handleFetchDay}
              disabled={loading || !selectedDate}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffd000] px-6 py-3.5 text-lg font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  consultando...
                </>
              ) : (
                "visualizar"
              )}
            </button>

            <button
              type="button"
              onClick={handleNewSearch}
              className="w-full cursor-pointer text-center text-sm font-medium text-white/90 underline-offset-4 hover:underline"
            >
              Consultar outra tag
            </button>
          </div>
        ) : null}

        {step === "result" && student && dayResult ? (
          <div className="space-y-5">
            <div className="text-center">
              <p className="text-xl font-bold text-white sm:text-2xl">
                {formatFullDatePtBr(dayResult.data)}
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-red-100">
                Tag: {student.tagUid}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <p className="mb-1.5 text-base font-bold text-white">
                  Horário de Saída
                </p>
                <div className="w-full rounded-xl bg-white px-4 py-3.5 text-center text-xl font-bold text-zinc-900">
                  {dayResult.saidaAlmoco ?? (
                    <span className="text-base font-medium text-zinc-500">
                      Sem registro
                    </span>
                  )}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-base font-bold text-white">
                  Horário de Retorno
                </p>
                <div className="w-full rounded-xl bg-white px-4 py-3.5 text-center text-xl font-bold text-zinc-900">
                  {dayResult.retornoTarde ?? (
                    <span className="text-base font-medium text-zinc-500">
                      Sem registro
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleNewSearch}
                className="w-full cursor-pointer rounded-xl bg-[#ffd000] px-6 py-3.5 text-lg font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33]"
              >
                Nova Pesquisa
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("sheet");
                }}
                className="w-full cursor-pointer text-center text-sm font-medium text-white/90 underline-offset-4 hover:underline"
              >
                Voltar à planilha deste aluno
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
