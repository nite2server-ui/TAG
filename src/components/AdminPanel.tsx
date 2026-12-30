"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  Check,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type { AdminRole, AdminSession, AdminStatus } from "@/lib/auth";
import type { LiveMovementItem } from "@/lib/movimentacoes";

export interface PendingAdmin {
  id: number;
  email: string;
  apelido: string;
  criado_em: string;
}

export interface AdminUserItem {
  tipo: AdminRole;
  id: number;
  email: string;
  apelido: string;
  papel: AdminRole;
  status: AdminStatus;
  ativo: boolean;
  criado_em: string;
}

export interface AlunoUserItem {
  tipo: "ALUNO";
  id: number;
  tag_uid: string;
  ativo: boolean;
  criado_em: string;
}

type UserFilter = "TODOS" | "ADMIN_PRINCIPAL" | "ADMIN" | "ALUNO";

interface AdminPanelProps {
  admin: AdminSession;
  defaultYear: number;
  defaultMonth: number; // 1..12
  initialPendentes: PendingAdmin[];
  initialAdmins: AdminUserItem[];
  initialAlunos: AlunoUserItem[];
  initialMovimentacoes: LiveMovementItem[];
}

const MONTHS = [
  { value: "01", label: "janeiro" },
  { value: "02", label: "fevereiro" },
  { value: "03", label: "março" },
  { value: "04", label: "abril" },
  { value: "05", label: "maio" },
  { value: "06", label: "junho" },
  { value: "07", label: "julho" },
  { value: "08", label: "agosto" },
  { value: "09", label: "setembro" },
  { value: "10", label: "outubro" },
  { value: "11", label: "novembro" },
  { value: "12", label: "dezembro" },
];

const WEEKS = [
  { value: "todas", label: "Todas as semanas" },
  { value: "1", label: "Semana 1 (01 a 07)" },
  { value: "2", label: "Semana 2 (08 a 14)" },
  { value: "3", label: "Semana 3 (15 a 21)" },
  { value: "4", label: "Semana 4 (22 a 28)" },
  { value: "5", label: "Semana 5 (29 ao fim do mês)" },
];

function formatDateBr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function AdminPanel({
  admin,
  defaultYear,
  defaultMonth,
  initialPendentes,
  initialAdmins,
  initialAlunos,
  initialMovimentacoes,
}: AdminPanelProps) {
  const router = useRouter();
  const yearOptions = [defaultYear - 1, defaultYear, defaultYear + 1];

  // Report state
  const [selectedYear, setSelectedYear] = useState(String(defaultYear));
  const [selectedMonth, setSelectedMonth] = useState(
    String(defaultMonth).padStart(2, "0"),
  );
  const [selectedWeek, setSelectedWeek] = useState("todas");
  const [downloading, setDownloading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Live history state
  const [movimentacoes, setMovimentacoes] =
    useState<LiveMovementItem[]>(initialMovimentacoes);
  const [refreshingHistory, setRefreshingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Approvals state (ADMIN_PRINCIPAL only)
  const [pendentes, setPendentes] = useState<PendingAdmin[]>(initialPendentes);
  const [approvalMessage, setApprovalMessage] = useState<string | null>(null);
  const [processingApprovalId, setProcessingApprovalId] = useState<
    number | null
  >(null);

  // User management state (ADMIN_PRINCIPAL only)
  const [admins, setAdmins] = useState<AdminUserItem[]>(initialAdmins);
  const [alunos, setAlunos] = useState<AlunoUserItem[]>(initialAlunos);
  const [userFilter, setUserFilter] = useState<UserFilter>("TODOS");

  // Create user state (ALUNO or ADMIN / ADMIN_PRINCIPAL)
  const [createType, setCreateType] = useState<
    "ALUNO" | "ADMIN" | "ADMIN_PRINCIPAL"
  >("ALUNO");
  const [tagUid, setTagUid] = useState("");
  const [email, setEmail] = useState("");
  const [apelido, setApelido] = useState("");
  const [senha, setSenha] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [updatingUserKey, setUpdatingUserKey] = useState<string | null>(null);

  const fetchLiveHistory = useCallback(
    async (manual = false) => {
      if (manual) setRefreshingHistory(true);

      try {
        const response = await fetch("/api/admin/historico?limit=30", {
          cache: "no-store",
        });

        if (response.status === 401) {
          router.push("/admin");
          return;
        }

        if (!response.ok) {
          if (manual) {
            setHistoryError("Não foi possível atualizar o histórico.");
          }
          return;
        }

        const payload = (await response.json()) as {
          movimentacoes?: LiveMovementItem[];
        };
        if (payload.movimentacoes) {
          setMovimentacoes(payload.movimentacoes);
          setHistoryError(null);
        }
      } catch {
        if (manual) {
          setHistoryError("Erro de conexão ao atualizar histórico.");
        }
      } finally {
        if (manual) setRefreshingHistory(false);
      }
    },
    [router],
  );

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLiveHistory(false);
      }
    }, 5_000);

    return () => clearInterval(interval);
  }, [fetchLiveHistory]);

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin");
    router.refresh();
  }

  async function handleDownloadReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDownloading(true);
    setReportError(null);

    const mesParam = `${selectedYear}-${selectedMonth}`;
    const url = `/api/admin/relatorio?mes=${encodeURIComponent(mesParam)}&semana=${encodeURIComponent(selectedWeek)}`;

    try {
      const response = await fetch(url);
      if (response.status === 401) {
        router.push("/admin");
        return;
      }

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setReportError(
          errPayload.error ?? "Não foi possível gerar o relatório.",
        );
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `relatorio-ponto-${mesParam}-${selectedWeek === "todas" ? "todas" : `semana-${selectedWeek}`}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setReportError("Erro de conexão ao baixar a planilha.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleApproval(id: number, status: "APROVADO" | "RECUSADO") {
    setProcessingApprovalId(id);
    setApprovalMessage(null);

    try {
      const response = await fetch("/api/admin/aprovacoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });

      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setApprovalMessage(payload.error ?? "Erro ao atualizar solicitação.");
        return;
      }

      setPendentes((prev) => prev.filter((item) => item.id !== id));
      setAdmins((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status } : a)),
      );
      setApprovalMessage(payload.message ?? "Atualizado.");
    } finally {
      setProcessingApprovalId(null);
    }
  }

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingUser(true);
    setUserError(null);
    setUserSuccess(null);

    const requestBody =
      createType === "ALUNO"
        ? { tipo: "ALUNO", tag_uid: tagUid }
        : {
            tipo: createType,
            email,
            apelido,
            senha,
          };

    try {
      const response = await fetch("/api/admin/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const payload = (await response.json()) as {
        usuario?:
          | { tipo: "ALUNO"; id: number; tag_uid: string; ativo: boolean }
          | {
              tipo: AdminRole;
              id: number;
              email: string;
              apelido: string;
              papel: AdminRole;
              status: AdminStatus;
            };
        error?: string;
      };

      if (!response.ok || !payload.usuario) {
        setUserError(payload.error ?? "Não foi possível cadastrar o usuário.");
        return;
      }

      if (payload.usuario.tipo === "ALUNO") {
        const novoAluno: AlunoUserItem = {
          tipo: "ALUNO",
          id: payload.usuario.id,
          tag_uid: payload.usuario.tag_uid,
          ativo: payload.usuario.ativo,
          criado_em: new Date().toISOString(),
        };
        setAlunos((prev) => [novoAluno, ...prev]);
        setTagUid("");
        setUserSuccess(`Tag ${novoAluno.tag_uid} cadastrada com sucesso.`);
      } else {
        const novoAdmin: AdminUserItem = {
          tipo: payload.usuario.papel,
          id: payload.usuario.id,
          email: payload.usuario.email,
          apelido: payload.usuario.apelido,
          papel: payload.usuario.papel,
          status: payload.usuario.status,
          ativo: true,
          criado_em: new Date().toISOString(),
        };
        setAdmins((prev) => [novoAdmin, ...prev]);
        setEmail("");
        setApelido("");
        setSenha("");
        setUserSuccess(
          `Administrador @${novoAdmin.apelido} cadastrado e aprovado.`,
        );
      }
    } catch {
      setUserError("Erro de conexão ao cadastrar usuário.");
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleAlunoAtivo(aluno: AlunoUserItem) {
    const key = `ALUNO-${aluno.id}`;
    setUpdatingUserKey(key);
    setUserError(null);

    try {
      const response = await fetch("/api/admin/usuarios", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "ALUNO",
          id: aluno.id,
          ativo: !aluno.ativo,
        }),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setUserError(err.error ?? "Erro ao atualizar status da tag.");
        return;
      }

      setAlunos((prev) =>
        prev.map((a) =>
          a.id === aluno.id ? { ...a, ativo: !aluno.ativo } : a,
        ),
      );
    } finally {
      setUpdatingUserKey(null);
    }
  }

  async function handleToggleAdminAtivo(item: AdminUserItem) {
    const key = `ADMIN-${item.id}`;
    setUpdatingUserKey(key);
    setUserError(null);
    setUserSuccess(null);

    try {
      const nextAtivo = !item.ativo;
      const response = await fetch("/api/admin/usuarios", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: item.papel,
          id: item.id,
          ativo: nextAtivo,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setUserError(
          payload.error ?? "Erro ao atualizar status do administrador.",
        );
        return;
      }

      setAdmins((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, ativo: nextAtivo } : a)),
      );
      setUserSuccess(
        nextAtivo
          ? `Conta @${item.apelido} reativada.`
          : `Conta @${item.apelido} desativada.`,
      );
    } finally {
      setUpdatingUserKey(null);
    }
  }

  async function handleDeleteUser(
    tipo: "ALUNO" | AdminRole,
    id: number,
    label: string,
  ) {
    if (
      !window.confirm(
        `Tem certeza que deseja excluir ${label}? Esta ação não pode ser desfeita.`,
      )
    ) {
      return;
    }

    const key = `${tipo === "ALUNO" ? "ALUNO" : "ADMIN"}-${id}`;
    setUpdatingUserKey(key);
    setUserError(null);
    setUserSuccess(null);

    try {
      const response = await fetch("/api/admin/usuarios", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, id }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setUserError(payload.error ?? "Erro ao excluir usuário.");
        return;
      }

      if (tipo === "ALUNO") {
        setAlunos((prev) => prev.filter((a) => a.id !== id));
      } else {
        setAdmins((prev) => prev.filter((a) => a.id !== id));
        setPendentes((prev) => prev.filter((p) => p.id !== id));
      }
      setUserSuccess(`${label} excluído com sucesso.`);
    } finally {
      setUpdatingUserKey(null);
    }
  }

  const adminPrincipalCount = admins.filter(
    (a) => a.papel === "ADMIN_PRINCIPAL",
  ).length;
  const regularAdminCount = admins.filter((a) => a.papel === "ADMIN").length;
  const totalUsersCount = admins.length + alunos.length;

  const filteredAdmins =
    userFilter === "ALUNO"
      ? []
      : userFilter === "ADMIN_PRINCIPAL"
        ? admins.filter((a) => a.papel === "ADMIN_PRINCIPAL")
        : userFilter === "ADMIN"
          ? admins.filter((a) => a.papel === "ADMIN")
          : admins;

  const filteredAlunos =
    userFilter === "TODOS" || userFilter === "ALUNO" ? alunos : [];

  return (
    <div className="flex w-full max-w-5xl flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-zinc-950/80 px-5 py-3.5 backdrop-blur-sm">
        <div>
          <p className="text-sm font-semibold text-white">{admin.email}</p>
          <p className="text-xs text-zinc-400">
            @{admin.apelido} ·{" "}
            {admin.papel === "ADMIN_PRINCIPAL"
              ? "Administrador Principal"
              : "Administrador"}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#e53935] px-4 py-2 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110 active:translate-y-0.5"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair
        </button>
      </div>

      {/* Área Principal dos Administradores: Relatórios + Histórico em Tempo Real */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section aria-labelledby="titulo-relatorios" className="flex flex-col">
          <h1
            id="titulo-relatorios"
            className="mb-4 text-center text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Relatórios {selectedYear}
          </h1>

          <form
            onSubmit={handleDownloadReport}
            className="flex flex-1 flex-col justify-between space-y-5 rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-7"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="relatorio-ano"
                    className="mb-1.5 block text-sm font-bold text-white"
                  >
                    Ano
                  </label>
                  <select
                    id="relatorio-ano"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="w-full rounded-xl bg-white px-3.5 py-3 text-base font-medium text-zinc-900 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                  >
                    {yearOptions.map((year) => (
                      <option key={year} value={String(year)}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="relatorio-mes"
                    className="mb-1.5 block text-sm font-bold text-white"
                  >
                    Mês
                  </label>
                  <select
                    id="relatorio-mes"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full rounded-xl bg-white px-3.5 py-3 text-base font-medium capitalize text-zinc-900 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="relatorio-semana"
                  className="mb-1.5 block text-sm font-bold text-white"
                >
                  Semana
                </label>
                <select
                  id="relatorio-semana"
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  className="w-full rounded-xl bg-white px-3.5 py-3 text-base font-medium text-zinc-900 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                >
                  {WEEKS.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3">
              {reportError ? (
                <p
                  role="alert"
                  className="rounded-xl bg-black/30 px-4 py-2.5 text-sm font-medium text-amber-100"
                >
                  {reportError}
                </p>
              ) : null}

              <button
                type="submit"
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
                    download (.xlsx)
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        <section aria-labelledby="titulo-historico" className="flex flex-col">
          <h2
            id="titulo-historico"
            className="mb-4 text-center text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Histórico em Tempo Real
          </h2>

          <div className="flex flex-1 flex-col justify-between rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-white">
                <Activity className="h-5 w-5 text-[#ffd000]" />
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#ffd000]" />
                  Ao vivo (5s)
                </span>
              </div>

              <button
                type="button"
                disabled={refreshingHistory}
                onClick={() => void fetchLiveHistory(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-black/20 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-black/30 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingHistory ? "animate-spin" : ""}`}
                />
                Atualizar
              </button>
            </div>

            {historyError ? (
              <p
                role="alert"
                className="mb-3 rounded-xl bg-black/30 px-3 py-2 text-xs font-medium text-amber-100"
              >
                {historyError}
              </p>
            ) : null}

            <div className="tag-scroll h-68 overflow-x-auto overflow-y-auto rounded-2xl border border-black/10 bg-white shadow-inner">
              {movimentacoes.length === 0 ? (
                <div className="flex h-full items-center justify-center px-4 text-center text-sm font-medium text-zinc-500">
                  Nenhuma passagem registrada na portaria ainda.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="sticky top-0 z-10 border-b-2 border-[#169b42]/25 bg-[#e8f7ee] text-[11px] font-bold uppercase tracking-wider text-[#0f6e2e]">
                    <tr>
                      <th className="px-3.5 py-2.5">Movimentação</th>
                      <th className="px-3.5 py-2.5">Data</th>
                      <th className="px-3.5 py-2.5 text-right">Evento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80">
                    {movimentacoes.map((item) => (
                      <tr
                        key={item.id}
                        className="odd:bg-white even:bg-emerald-50/35 transition-colors hover:bg-emerald-50/80"
                      >
                        <td className="px-3.5 py-2.5">
                          <p className="font-bold text-zinc-900">
                            {item.mensagem}
                          </p>
                          <p className="text-[11px] font-medium text-zinc-500">
                            {item.estacao_id}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-zinc-700">
                          {formatDateBr(item.data_registro)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold shadow-xs ${
                              item.tipo_evento === "SAIDA_ALMOCO"
                                ? "bg-[#ffd000] text-zinc-950"
                                : "bg-[#169b42] text-white"
                            }`}
                          >
                            {item.acao === "saiu" ? "Saiu" : "Voltou"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bloco Exclusivo do ADMIN_PRINCIPAL: Aprovações Pendentes */}
      {admin.papel === "ADMIN_PRINCIPAL" ? (
        <section
          aria-labelledby="titulo-aprovacoes"
          className="w-full rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-8"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-[#ffd000]" />
            <h2
              id="titulo-aprovacoes"
              className="text-xl font-bold text-white sm:text-2xl"
            >
              Solicitações Pendentes ({pendentes.length})
            </h2>
          </div>

          {approvalMessage ? (
            <p
              role="status"
              className="mb-4 rounded-xl bg-black/25 px-4 py-2.5 text-sm font-medium text-white"
            >
              {approvalMessage}
            </p>
          ) : null}

          {pendentes.length === 0 ? (
            <p className="rounded-xl bg-white/15 px-4 py-3 text-sm font-medium text-white">
              Nenhuma conta aguardando aprovação.
            </p>
          ) : (
            <ul className="space-y-3">
              {pendentes.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3.5 text-zinc-900"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{item.email}</p>
                    <p className="text-xs text-zinc-600">@{item.apelido}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={processingApprovalId === item.id}
                      onClick={() => handleApproval(item.id, "APROVADO")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#169b42] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#128036] disabled:opacity-60"
                    >
                      <Check className="h-4 w-4" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={processingApprovalId === item.id}
                      onClick={() => handleApproval(item.id, "RECUSADO")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#e53935] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#c62828] disabled:opacity-60"
                    >
                      <X className="h-4 w-4" />
                      Recusar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* Bloco para ADMIN comum: Lista de Alunos Cadastrados (somente leitura) */}
      {admin.papel !== "ADMIN_PRINCIPAL" ? (
        <section
          aria-labelledby="titulo-alunos-admin"
          className="w-full space-y-4 rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-6 w-6 text-[#ffd000]" />
              <h2
                id="titulo-alunos-admin"
                className="text-xl font-bold text-white sm:text-2xl"
              >
                Alunos Cadastrados
              </h2>
            </div>
            <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-semibold text-white">
              Total: {alunos.length}
            </span>
          </div>

          <div className="tag-scroll max-h-80 overflow-x-auto overflow-y-auto rounded-2xl border border-black/10 bg-white text-zinc-900 shadow-inner">
            {alunos.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm font-medium text-zinc-500">
                Nenhum aluno cadastrado.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b-2 border-[#169b42]/25 bg-[#e8f7ee] text-[11px] font-bold uppercase tracking-wider text-[#0f6e2e]">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Tag UID</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80">
                  {alunos.map((aluno) => (
                    <tr
                      key={`aluno-view-${aluno.id}`}
                      className="odd:bg-white even:bg-emerald-50/35 transition-colors hover:bg-emerald-50/80"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-bold text-zinc-900">
                        ID #{aluno.id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-zinc-700">
                        Tag {aluno.tag_uid}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            aluno.ativo
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-zinc-200 text-zinc-700"
                          }`}
                        >
                          {aluno.ativo ? "ATIVO" : "INATIVO"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : null}

      {/* Bloco Exclusivo do ADMIN_PRINCIPAL: Cadastro e Gestão de Usuários por Tipo */}
      {admin.papel === "ADMIN_PRINCIPAL" ? (
        <section
          aria-labelledby="titulo-usuarios"
          className="w-full space-y-6 rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-6 w-6 text-[#ffd000]" />
              <h2
                id="titulo-usuarios"
                className="text-xl font-bold text-white sm:text-2xl"
              >
                Gestão de Usuários
              </h2>
            </div>
            <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-semibold text-white">
              Total: {totalUsersCount}
            </span>
          </div>

          <form
            onSubmit={handleCreateUser}
            className="space-y-4 rounded-2xl bg-black/15 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-[#ffd000]" />
                <h3 className="text-base font-bold text-white">
                  Cadastrar Novo Usuário
                </h3>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: "ALUNO", label: "Aluno (Tag)" },
                    { value: "ADMIN", label: "Administrador" },
                    { value: "ADMIN_PRINCIPAL", label: "Admin Principal" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setCreateType(option.value);
                      setUserError(null);
                      setUserSuccess(null);
                    }}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      createType === option.value
                        ? "bg-[#ffd000] text-zinc-950"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {createType === "ALUNO" ? (
              <div>
                <p className="mb-3 text-xs text-green-50">
                  Cadastro anônimo: informe apenas o código da tag do cartão.
                </p>
                <label
                  htmlFor="usuario-tag"
                  className="mb-1.5 block text-sm font-bold text-white"
                >
                  Tag de Identificação (UID)
                </label>
                <input
                  id="usuario-tag"
                  type="text"
                  required
                  placeholder="Ex.: 018973 ou A4F1902B"
                  value={tagUid}
                  onChange={(e) => setTagUid(e.target.value)}
                  className="w-full rounded-xl bg-white px-4 py-3 text-base font-medium uppercase text-zinc-900 placeholder:normal-case placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="usuario-email"
                    className="mb-1.5 block text-sm font-bold text-white"
                  >
                    E-mail
                  </label>
                  <input
                    id="usuario-email"
                    type="email"
                    required
                    placeholder="Ex.: joao@escola.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="usuario-apelido"
                    className="mb-1.5 block text-sm font-bold text-white"
                  >
                    Apelido (Login)
                  </label>
                  <input
                    id="usuario-apelido"
                    type="text"
                    required
                    placeholder="Ex.: joao.silva"
                    value={apelido}
                    onChange={(e) => setApelido(e.target.value)}
                    className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="usuario-senha"
                    className="mb-1.5 block text-sm font-bold text-white"
                  >
                    Senha inicial
                  </label>
                  <input
                    id="usuario-senha"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Mín. 6 caracteres"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
                  />
                </div>
              </div>
            )}

            {userError ? (
              <p
                role="alert"
                className="rounded-xl bg-black/35 px-4 py-2.5 text-sm font-medium text-amber-100"
              >
                {userError}
              </p>
            ) : null}

            {userSuccess ? (
              <p
                role="status"
                className="rounded-xl bg-black/25 px-4 py-2.5 text-sm font-medium text-white"
              >
                {userSuccess}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={creatingUser}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffd000] px-6 py-3 text-base font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {creatingUser ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  cadastrando...
                </>
              ) : createType === "ALUNO" ? (
                "cadastrar tag de aluno"
              ) : createType === "ADMIN_PRINCIPAL" ? (
                "cadastrar administrador principal"
              ) : (
                "cadastrar administrador"
              )}
            </button>
          </form>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  {
                    value: "TODOS",
                    label: `Todos (${totalUsersCount})`,
                  },
                  {
                    value: "ADMIN_PRINCIPAL",
                    label: `Admin Principal (${adminPrincipalCount})`,
                  },
                  {
                    value: "ADMIN",
                    label: `Administradores (${regularAdminCount})`,
                  },
                  {
                    value: "ALUNO",
                    label: `Alunos (${alunos.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setUserFilter(tab.value)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd000] ${
                    userFilter === tab.value
                      ? "bg-[#ffd000] text-zinc-950 shadow-sm"
                      : "bg-black/25 text-white hover:bg-black/35"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="tag-scroll max-h-80 overflow-x-auto overflow-y-auto rounded-2xl border border-black/10 bg-white text-zinc-900 shadow-inner">
              {filteredAdmins.length === 0 && filteredAlunos.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm font-medium text-zinc-500">
                  Nenhum usuário encontrado para este filtro.
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="sticky top-0 z-10 border-b-2 border-[#169b42]/25 bg-[#e8f7ee] text-[11px] font-bold uppercase tracking-wider text-[#0f6e2e]">
                    <tr>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Identificação</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80">
                    {filteredAdmins.map((item) => (
                      <tr
                        key={`admin-${item.id}`}
                        className="odd:bg-white even:bg-emerald-50/35 transition-colors hover:bg-emerald-50/80"
                      >
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${
                              item.papel === "ADMIN_PRINCIPAL"
                                ? "bg-[#ffd000] text-zinc-950"
                                : "bg-[#169b42] text-white"
                            }`}
                          >
                            {item.papel === "ADMIN_PRINCIPAL"
                              ? "ADMIN PRINCIPAL"
                              : "ADMIN"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-zinc-900">
                            {item.email}
                          </p>
                          <p className="text-xs font-medium text-zinc-500">
                            @{item.apelido}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-bold">
                          {!item.ativo ? (
                            <span className="inline-flex items-center rounded-full bg-zinc-200 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
                              DESATIVADO
                            </span>
                          ) : item.status === "APROVADO" ? (
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              APROVADO
                            </span>
                          ) : item.status === "PENDENTE" ? (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                              PENDENTE
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                              RECUSADO
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-xs">
                          {item.id === admin.id ? (
                            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-500">
                              Você
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={
                                  updatingUserKey === `ADMIN-${item.id}`
                                }
                                onClick={() => handleToggleAdminAtivo(item)}
                                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold shadow-xs transition-all disabled:opacity-50 ${
                                  item.ativo
                                    ? "bg-[#ffd000] text-zinc-950 hover:bg-[#ffda33]"
                                    : "bg-[#169b42] text-white hover:bg-[#128036]"
                                }`}
                              >
                                {item.ativo ? "Desativar" : "Reativar"}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  updatingUserKey === `ADMIN-${item.id}`
                                }
                                onClick={() =>
                                  handleDeleteUser(
                                    item.papel,
                                    item.id,
                                    `@${item.apelido}`,
                                  )
                                }
                                className="cursor-pointer rounded-full bg-[#e53935] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-[#c62828] disabled:opacity-50"
                              >
                                Excluir
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}

                    {filteredAlunos.map((aluno) => (
                      <tr
                        key={`aluno-${aluno.id}`}
                        className="odd:bg-white even:bg-emerald-50/35 transition-colors hover:bg-emerald-50/80"
                      >
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center rounded-full bg-[#e53935] px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white">
                            ALUNO
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <p className="font-bold text-zinc-900">
                            ID #{aluno.id}
                          </p>
                          <p className="font-mono text-xs font-medium text-zinc-500">
                            Tag {aluno.tag_uid}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-bold">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              aluno.ativo
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-zinc-200 text-zinc-700"
                            }`}
                          >
                            {aluno.ativo ? "ATIVO" : "INATIVO"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={
                                updatingUserKey === `ALUNO-${aluno.id}`
                              }
                              onClick={() => handleToggleAlunoAtivo(aluno)}
                              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold shadow-xs transition-all disabled:opacity-50 ${
                                aluno.ativo
                                  ? "bg-[#ffd000] text-zinc-950 hover:bg-[#ffda33]"
                                  : "bg-[#169b42] text-white hover:bg-[#128036]"
                              }`}
                            >
                              {aluno.ativo ? "Desativar" : "Ativar"}
                            </button>
                            <button
                              type="button"
                              disabled={
                                updatingUserKey === `ALUNO-${aluno.id}`
                              }
                              onClick={() =>
                                handleDeleteUser(
                                  "ALUNO",
                                  aluno.id,
                                  `Aluno #${aluno.id}`,
                                )
                              }
                              className="cursor-pointer rounded-full bg-[#e53935] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-[#c62828] disabled:opacity-50"
                            >
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
