import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import {
  GET as getAlunos,
  POST as createAluno,
} from "../src/app/api/admin/alunos/route";
import {
  GET as getAprovacoes,
  PATCH as patchAprovacoes,
} from "../src/app/api/admin/aprovacoes/route";
import { POST as cadastroAdmin } from "../src/app/api/admin/cadastro/route";
import { GET as getHistorico } from "../src/app/api/admin/historico/route";
import { POST as loginAdmin } from "../src/app/api/admin/login/route";
import { POST as logoutAdmin } from "../src/app/api/admin/logout/route";
import { GET as getAdminMe } from "../src/app/api/admin/me/route";
import { GET as getRelatorio } from "../src/app/api/admin/relatorio/route";
import {
  DELETE as deleteUsuario,
  GET as getUsuarios,
  PATCH as patchUsuarios,
  POST as createUsuario,
} from "../src/app/api/admin/usuarios/route";
import { POST as forgotPassword } from "../src/app/api/auth/forgot-password/route";
import { POST as resetPassword } from "../src/app/api/auth/reset-password/route";
import { POST as registrarPonto } from "../src/app/api/ponto/route";
import { POST as consultaResponsavel } from "../src/app/api/responsavel/consulta/route";
import { GET as getRelatorioIndividual } from "../src/app/api/responsavel/relatorio/route";
import { ADMIN_SESSION_COOKIE, hashPassword } from "../src/lib/auth";
import { getRecifeNow } from "../src/lib/datetime";
import { clearRateLimitStore } from "../src/lib/rate-limit";
import { requireTursoClient, resetTursoClientCache } from "../src/lib/turso";

function loadSchemaStatements(): string[] {
  const schemaPath = resolve(process.cwd(), "db", "schema.sql");
  const raw = readFileSync(schemaPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  return raw
    .split(";")
    .map((stmt) => stmt.trim())
    .filter(Boolean);
}

function jsonRequest(
  url: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Integração das rotas da API com schema oficial Turso", () => {
  let tempDir = "";
  let principalCookie = "";
  let regularAdminCookie = "";
  const createdTagUid = "A4F1902B";
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "tag-api-test-"));
    const dbFile = join(tempDir, "test.db");

    process.env.TURSO_DATABASE_URL = `file:${dbFile}`;
    delete process.env.TURSO_AUTH_TOKEN;
    process.env.ESP32_API_KEY = "chave-secreta-esp32-teste";
    process.env.JWT_SECRET = "segredo-jwt-muito-forte-para-testes-1234";
    process.env.JWT_RESET_SECRET = "segredo-reset-distinto-para-testes-5678";
    process.env.RESET_TOKEN_EXPIRES_IN = "1h";
    process.env.FRONTEND_URL = "https://tag-test.vercel.app";
    process.env.RESEND_API_KEY = "re_test_key_123";
    clearRateLimitStore();

    resetTursoClientCache();
    const db = requireTursoClient();

    for (const sql of loadSchemaStatements()) {
      await db.execute(sql);
    }

    const senhaHash = await hashPassword("SenhaForte123");
    await db.execute({
      sql: `
        INSERT INTO administradores (email, apelido, senha_hash, papel, status, ativo)
        VALUES ('principal@escola.com', 'admin.principal', ?, 'ADMIN_PRINCIPAL', 'APROVADO', 1)
      `,
      args: [senhaHash],
    });
  });

  afterAll(() => {
    resetTursoClientCache();
    process.env = originalEnv;
    if (tempDir) {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore Windows SQLite file lock on temp dir teardown
      }
    }
  });

  it("cadastra novo admin como PENDENTE e bloqueia login até aprovação (403)", async () => {
    const cadRes = await cadastroAdmin(
      jsonRequest("http://localhost/api/admin/cadastro", "POST", {
        email: "maria@escola.com",
        apelido: "maria.sec",
        senha: "Password123",
      }),
    );
    expect(cadRes.status).toBe(201);

    const dupRes = await cadastroAdmin(
      jsonRequest("http://localhost/api/admin/cadastro", "POST", {
        email: "outra@escola.com",
        apelido: "MARIA.SEC",
        senha: "Password123",
      }),
    );
    expect(dupRes.status).toBe(409);

    const pendingLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "maria@escola.com",
        senha: "Password123",
      }),
    );
    expect(pendingLoginRes.status).toBe(403);
  });

  it("autentica ADMIN_PRINCIPAL, lista e aprova admin pendente, e restringe aprovações ao principal", async () => {
    const wrongPassRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        apelido: "admin.principal",
        senha: "Errada",
      }),
    );
    expect(wrongPassRes.status).toBe(401);

    const loginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "principal@escola.com",
        senha: "SenhaForte123",
      }),
    );
    expect(loginRes.status).toBe(200);

    const token = loginRes.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    expect(token).toBeTruthy();
    principalCookie = `${ADMIN_SESSION_COOKIE}=${token}`;

    const meRes = await getAdminMe(
      new NextRequest("http://localhost/api/admin/me", {
        headers: { cookie: principalCookie },
      }),
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { admin: { papel: string } };
    expect(meJson.admin.papel).toBe("ADMIN_PRINCIPAL");

    const listRes = await getAprovacoes(
      new NextRequest("http://localhost/api/admin/aprovacoes", {
        headers: { cookie: principalCookie },
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      pendentes: Array<{ id: number; apelido: string }>;
    };
    expect(listJson.pendentes).toHaveLength(1);
    expect(listJson.pendentes[0].apelido).toBe("maria.sec");

    const approveRes = await patchAprovacoes(
      jsonRequest(
        "http://localhost/api/admin/aprovacoes",
        "PATCH",
        { id: listJson.pendentes[0].id, status: "APROVADO" },
        { cookie: principalCookie },
      ),
    );
    expect(approveRes.status).toBe(200);

    const mariaLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        apelido: "maria.sec",
        senha: "Password123",
      }),
    );
    expect(mariaLoginRes.status).toBe(200);
    const mariaToken = mariaLoginRes.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    regularAdminCookie = `${ADMIN_SESSION_COOKIE}=${mariaToken}`;

    const forbiddenAprovRes = await getAprovacoes(
      new NextRequest("http://localhost/api/admin/aprovacoes", {
        headers: { cookie: regularAdminCookie },
      }),
    );
    expect(forbiddenAprovRes.status).toBe(403);

    const forbiddenUsersRes = await getUsuarios(
      new NextRequest("http://localhost/api/admin/usuarios", {
        headers: { cookie: regularAdminCookie },
      }),
    );
    expect(forbiddenUsersRes.status).toBe(403);
  });

  it("permite ao ADMIN_PRINCIPAL gerenciar usuários por tipo e cadastrar alunos e adms", async () => {
    const createDirectAdminRes = await createUsuario(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "POST",
        {
          tipo: "ADMIN",
          email: "carlos@escola.com",
          apelido: "carlos.portaria",
          senha: "Password123",
        },
        { cookie: principalCookie },
      ),
    );
    expect(createDirectAdminRes.status).toBe(201);

    const carlosLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "carlos@escola.com",
        senha: "Password123",
      }),
    );
    expect(carlosLoginRes.status).toBe(200);

    const createAlunoViaUsuariosRes = await createUsuario(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "POST",
        {
          tipo: "ALUNO",
          tag_uid: "018973",
        },
        { cookie: principalCookie },
      ),
    );
    expect(createAlunoViaUsuariosRes.status).toBe(201);
    const alunoData = (await createAlunoViaUsuariosRes.json()) as {
      usuario: { id: number; tag_uid: string; ativo: boolean };
    };
    expect(alunoData.usuario.tag_uid).toBe("018973");

    const listAlunosOnlyRes = await getUsuarios(
      new NextRequest("http://localhost/api/admin/usuarios?tipo=ALUNO", {
        headers: { cookie: principalCookie },
      }),
    );
    expect(listAlunosOnlyRes.status).toBe(200);
    const listAlunosJson = (await listAlunosOnlyRes.json()) as {
      contagem: { admin_principal: number; admin: number; aluno: number };
      usuarios: Array<{ tipo: string; tag_uid?: string }>;
    };
    expect(listAlunosJson.contagem.admin_principal).toBe(1);
    expect(listAlunosJson.contagem.admin).toBe(2);
    expect(listAlunosJson.contagem.aluno).toBe(1);
    expect(listAlunosJson.usuarios).toHaveLength(1);
    expect(listAlunosJson.usuarios[0].tag_uid).toBe("018973");

    const toggleRes = await patchUsuarios(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "PATCH",
        { tipo: "ALUNO", id: alunoData.usuario.id, ativo: false },
        { cookie: principalCookie },
      ),
    );
    expect(toggleRes.status).toBe(200);

    // Desativa e reativa conta de ADMIN (carlos.portaria)
    const createdAdminJson = (await createDirectAdminRes.json()) as {
      usuario: { id: number };
    };
    const carlosToken = carlosLoginRes.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const carlosCookie = `${ADMIN_SESSION_COOKIE}=${carlosToken}`;

    // Não-principal não pode desativar admin (403)
    const nonPrincipalDeactivate = await patchUsuarios(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "PATCH",
        { tipo: "ADMIN", id: createdAdminJson.usuario.id, ativo: false },
        { cookie: regularAdminCookie },
      ),
    );
    expect(nonPrincipalDeactivate.status).toBe(403);

    // Admin principal não pode desativar a própria conta (400)
    const mePrincipal = await getAdminMe(
      new NextRequest("http://localhost/api/admin/me", {
        headers: { cookie: principalCookie },
      }),
    );
    const principalId = (
      (await mePrincipal.json()) as { admin: { id: number } }
    ).admin.id;
    const selfDeactivate = await patchUsuarios(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "PATCH",
        { tipo: "ADMIN_PRINCIPAL", id: principalId, ativo: false },
        { cookie: principalCookie },
      ),
    );
    expect(selfDeactivate.status).toBe(400);

    // Desativação de carlos.portaria bloqueia sessão atual (401) e novo login (403)
    const deactivateCarlosRes = await patchUsuarios(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "PATCH",
        { tipo: "ADMIN", id: createdAdminJson.usuario.id, ativo: false },
        { cookie: principalCookie },
      ),
    );
    expect(deactivateCarlosRes.status).toBe(200);

    const deactivatedSessionRes = await getAdminMe(
      new NextRequest("http://localhost/api/admin/me", {
        headers: { cookie: carlosCookie },
      }),
    );
    expect(deactivatedSessionRes.status).toBe(401);

    const deactivatedHistRes = await getHistorico(
      new NextRequest("http://localhost/api/admin/historico", {
        headers: { cookie: carlosCookie },
      }),
    );
    expect(deactivatedHistRes.status).toBe(401);

    const deactivatedLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        apelido: "carlos.portaria",
        senha: "Password123",
      }),
    );
    expect(deactivatedLoginRes.status).toBe(403);

    // Reativação devolve acesso ao login
    const reactivateCarlosRes = await patchUsuarios(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "PATCH",
        { tipo: "ADMIN", id: createdAdminJson.usuario.id, ativo: true },
        { cookie: principalCookie },
      ),
    );
    expect(reactivateCarlosRes.status).toBe(200);

    const reactivatedLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        apelido: "carlos.portaria",
        senha: "Password123",
      }),
    );
    expect(reactivatedLoginRes.status).toBe(200);

    // Excluir aluno (somente ADMIN_PRINCIPAL)
    const nonPrincipalDelete = await deleteUsuario(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "DELETE",
        { tipo: "ALUNO", id: alunoData.usuario.id },
        { cookie: regularAdminCookie },
      ),
    );
    expect(nonPrincipalDelete.status).toBe(403);

    const selfDelete = await deleteUsuario(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "DELETE",
        { tipo: "ADMIN_PRINCIPAL", id: principalId },
        { cookie: principalCookie },
      ),
    );
    expect(selfDelete.status).toBe(400);

    const deleteAlunoRes = await deleteUsuario(
      jsonRequest(
        "http://localhost/api/admin/usuarios",
        "DELETE",
        { tipo: "ALUNO", id: alunoData.usuario.id },
        { cookie: principalCookie },
      ),
    );
    expect(deleteAlunoRes.status).toBe(200);
  });

  it("cadastra aluno apenas com tag_uid e bloqueia Tag UID duplicado", async () => {
    const createRes = await createAluno(
      jsonRequest(
        "http://localhost/api/admin/alunos",
        "POST",
        { tag_uid: "a4f1902b" },
        { cookie: regularAdminCookie },
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      aluno: { tag_uid: string; ativo: boolean };
    };
    expect(created.aluno.tag_uid).toBe(createdTagUid);

    const dupTagRes = await createAluno(
      jsonRequest(
        "http://localhost/api/admin/alunos",
        "POST",
        { tag_uid: createdTagUid },
        { cookie: regularAdminCookie },
      ),
    );
    expect(dupTagRes.status).toBe(409);

    const listAlunosRes = await getAlunos(
      new NextRequest("http://localhost/api/admin/alunos", {
        headers: { cookie: regularAdminCookie },
      }),
    );
    expect(listAlunosRes.status).toBe(200);
    const listAlunos = (await listAlunosRes.json()) as {
      alunos: Array<{ tag_uid: string }>;
    };
    expect(listAlunos.alunos.some((a) => a.tag_uid === createdTagUid)).toBe(
      true,
    );
  });

  it("registra leitura em leituras_nfc e movimentação em registros_ponto com janela de 3 min (429)", async () => {
    const badKeyRes = await registrarPonto(
      jsonRequest(
        "http://localhost/api/ponto",
        "POST",
        { tag_uid: createdTagUid },
        { "x-api-key": "chave-errada" },
      ),
    );
    expect(badKeyRes.status).toBe(401);

    const notFoundRes = await registrarPonto(
      jsonRequest(
        "http://localhost/api/ponto",
        "POST",
        { tag_uid: "FFFFFFFF" },
        { "x-api-key": "chave-secreta-esp32-teste" },
      ),
    );
    expect(notFoundRes.status).toBe(404);

    const firstTap = await registrarPonto(
      jsonRequest(
        "http://localhost/api/ponto",
        "POST",
        { tag_uid: createdTagUid },
        { "x-api-key": "chave-secreta-esp32-teste" },
      ),
    );
    expect(firstTap.status).toBe(201);
    const firstData = (await firstTap.json()) as {
      id: number;
      leitura_id: number;
      tipo_evento: string;
    };
    expect(firstData.tipo_evento).toBe("SAIDA_ALMOCO");
    expect(firstData.leitura_id).toBeGreaterThan(0);

    const dupTap = await registrarPonto(
      jsonRequest(
        "http://localhost/api/ponto",
        "POST",
        { tag_uid: createdTagUid, estacao_id: "portaria-2" },
        { "x-api-key": "chave-secreta-esp32-teste" },
      ),
    );
    expect(dupTap.status).toBe(429);

    const db = requireTursoClient();
    const fiveMinAgoUtc = new Date(Date.now() - 5 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    await db.execute({
      sql: "UPDATE registros_ponto SET criado_em_utc = ? WHERE id = ?",
      args: [fiveMinAgoUtc, firstData.id],
    });

    const secondTap = await registrarPonto(
      jsonRequest(
        "http://localhost/api/ponto",
        "POST",
        { tag_uid: createdTagUid },
        { "x-api-key": "chave-secreta-esp32-teste" },
      ),
    );
    expect(secondTap.status).toBe(201);
    const secondData = (await secondTap.json()) as { tipo_evento: string };
    expect(secondData.tipo_evento).toBe("RETORNO_TARDE");
  });

  it("permite consulta individual por tag_uid e data, bloqueando tag inválida e data futura", async () => {
    const invalidTagRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: "99999999",
      }),
    );
    expect(invalidTagRes.status).toBe(404);

    const validateRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: createdTagUid.toLowerCase(),
      }),
    );
    expect(validateRes.status).toBe(200);
    const validateJson = (await validateRes.json()) as {
      aluno_id: number;
      tag_uid: string;
    };
    expect(validateJson.tag_uid).toBe(createdTagUid);

    const futureRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: createdTagUid,
        data: "2099-12-31",
      }),
    );
    expect(futureRes.status).toBe(400);

    const todayRecife = getRecifeNow().dataRegistro;
    const currentMes = todayRecife.slice(0, 7);

    const monthRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: createdTagUid,
        mes: currentMes,
      }),
    );
    expect(monthRes.status).toBe(200);
    const monthJson = (await monthRes.json()) as {
      mes: string;
      dias: Array<{ data: string; resumo: string }>;
    };
    expect(monthJson.dias).toHaveLength(1);
    expect(monthJson.dias[0].data).toBe(todayRecife);
    expect(monthJson.dias[0].resumo).toBe("Saiu e voltou");

    const futureMonthRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: createdTagUid,
        mes: "2099-12",
      }),
    );
    expect(futureMonthRes.status).toBe(400);

    const individualXlsxRes = await getRelatorioIndividual(
      new NextRequest(
        `http://localhost/api/responsavel/relatorio?tag_uid=${createdTagUid}&mes=${currentMes}`,
      ),
    );
    expect(individualXlsxRes.status).toBe(200);
    const indBuf = await individualXlsxRes.arrayBuffer();
    const indWorkbook = XLSX.read(Buffer.from(indBuf), { type: "buffer" });
    const indSheet = indWorkbook.Sheets[indWorkbook.SheetNames[0]];
    const indRows = XLSX.utils.sheet_to_json<Record<string, string>>(indSheet);
    expect(indRows).toHaveLength(1);
    expect(indRows[0]["ID do Aluno"]).toMatch(/^#\d+$/);
    expect(indRows[0]["Tag UID"]).toBe(createdTagUid);
    expect(indRows[0].Movimentação).toBe("Saiu e voltou");

    const dayRes = await consultaResponsavel(
      jsonRequest("http://localhost/api/responsavel/consulta", "POST", {
        tag_uid: createdTagUid,
        data: todayRecife,
      }),
    );
    expect(dayRes.status).toBe(200);
    const dayJson = (await dayRes.json()) as {
      saida_almoco: string | null;
      retorno_tarde: string | null;
    };
    expect(dayJson.saida_almoco).toMatch(/^\d{2}:\d{2}$/);
    expect(dayJson.retorno_tarde).toMatch(/^\d{2}:\d{2}$/);
  });

  it("retorna histórico em tempo real apenas para administradores autenticados", async () => {
    const unauthHist = await getHistorico(
      new NextRequest("http://localhost/api/admin/historico"),
    );
    expect(unauthHist.status).toBe(401);

    const authHist = await getHistorico(
      new NextRequest("http://localhost/api/admin/historico?limit=10", {
        headers: { cookie: regularAdminCookie },
      }),
    );
    expect(authHist.status).toBe(200);
    const histJson = (await authHist.json()) as {
      movimentacoes: Array<{
        aluno_id: number;
        tag_uid: string;
        acao: string;
        mensagem: string;
      }>;
    };
    expect(histJson.movimentacoes.length).toBeGreaterThanOrEqual(2);
    expect(histJson.movimentacoes[0].tag_uid).toBe(createdTagUid);
    expect(histJson.movimentacoes[0].aluno_id).toBeGreaterThan(0);
    expect(histJson.movimentacoes[0].mensagem).toContain(
      `Aluno #${histJson.movimentacoes[0].aluno_id}`,
    );
  });

  it("gera relatório .xlsx autenticado no backend contendo tag_uid e movimentações", async () => {
    const unauthRes = await getRelatorio(
      new NextRequest(
        "http://localhost/api/admin/relatorio?mes=2026-12&semana=todas",
      ),
    );
    expect(unauthRes.status).toBe(401);

    const todayRecife = getRecifeNow().dataRegistro;
    const currentMes = todayRecife.slice(0, 7);

    const reportRes = await getRelatorio(
      new NextRequest(
        `http://localhost/api/admin/relatorio?mes=${currentMes}&semana=todas`,
        { headers: { cookie: regularAdminCookie } },
      ),
    );
    expect(reportRes.status).toBe(200);
    expect(reportRes.headers.get("content-type")).toContain("spreadsheetml");
    expect(reportRes.headers.get("content-disposition")).toContain(".xlsx");

    const arrayBuf = await reportRes.arrayBuffer();
    const workbook = XLSX.read(Buffer.from(arrayBuf), { type: "buffer" });
    expect(workbook.SheetNames).toEqual(["Frequencia", "Resumo por Tag"]);

    const sheet = workbook.Sheets.Frequencia;
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);

    expect(rows.length).toBe(2);
    expect(rows[0]["ID do Aluno"]).toMatch(/^#\d+$/);
    expect(rows[0]["Tag UID"]).toBe(createdTagUid);
    expect(rows[0].Evento).toBe("Saída para o almoço");
    expect(rows[1].Evento).toBe("Retorno para a escola");

    const summarySheet = workbook.Sheets["Resumo por Tag"];
    const summaryRows =
      XLSX.utils.sheet_to_json<Record<string, string | number>>(summarySheet);
    expect(summaryRows).toHaveLength(1);
    expect(summaryRows[0]["ID do Aluno"]).toMatch(/^#\d+$/);
    expect(summaryRows[0]["Tag UID"]).toBe(createdTagUid);
    expect(summaryRows[0].Saídas).toBe(1);
    expect(summaryRows[0].Retornos).toBe(1);
    expect(summaryRows[0]["Dias sem retorno"]).toBe(0);
    expect(summaryRows[0]["Data sem retorno 1"]).toBe("");

    // Insere uma saída sem retorno em outro dia do mês para validar colunas dinâmicas de datas
    const db = requireTursoClient();
    const alunoRow = await db.execute({
      sql: "SELECT id FROM alunos WHERE tag_uid = ? LIMIT 1",
      args: [createdTagUid],
    });
    const alunoId = Number(alunoRow.rows[0].id);
    const extraDate = `${currentMes}-02`;
    await db.execute({
      sql: `
        INSERT INTO registros_ponto (aluno_id, data_registro, hora_registro, tipo_evento)
        VALUES (?, ?, '12:05:00', 'SAIDA_ALMOCO')
      `,
      args: [alunoId, extraDate],
    });

    const reportWithMissingRes = await getRelatorio(
      new NextRequest(
        `http://localhost/api/admin/relatorio?mes=${currentMes}&semana=todas`,
        { headers: { cookie: regularAdminCookie } },
      ),
    );
    expect(reportWithMissingRes.status).toBe(200);
    const missingBuf = await reportWithMissingRes.arrayBuffer();
    const missingWb = XLSX.read(Buffer.from(missingBuf), { type: "buffer" });
    const missingSummary = XLSX.utils.sheet_to_json<
      Record<string, string | number>
    >(missingWb.Sheets["Resumo por Tag"]);
    expect(missingSummary[0].Saídas).toBe(2);
    expect(missingSummary[0].Retornos).toBe(1);
    expect(missingSummary[0]["Dias sem retorno"]).toBe(1);
    expect(missingSummary[0]["Data sem retorno 1"]).toBe(
      `02/${currentMes.slice(5, 7)}/${currentMes.slice(0, 4)}`,
    );

    const logoutRes = await logoutAdmin();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.cookies.get(ADMIN_SESSION_COOKIE)?.value).toBe("");
  });

  it("executa fluxo completo de recuperação de senha com token exclusivo, uso único e revogação de sessões", async () => {
    clearRateLimitStore();

    // Sessão ativa de Carlos antes da troca de senha
    const preLoginRes = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "carlos@escola.com",
        senha: "Password123",
      }),
    );
    expect(preLoginRes.status).toBe(200);
    const carlosOldCookie = `${ADMIN_SESSION_COOKIE}=${preLoginRes.cookies.get(ADMIN_SESSION_COOKIE)?.value}`;

    // E-mail inexistente retorna a mesma resposta genérica (200)
    const unknownRes = await forgotPassword(
      jsonRequest("http://localhost/api/auth/forgot-password", "POST", {
        email: "naoexiste@escola.com",
      }),
    );
    expect(unknownRes.status).toBe(200);
    const unknownJson = (await unknownRes.json()) as { message: string };

    // Mock da API do Resend para capturar o link enviado ao e-mail real
    let capturedHtml = "";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(async (_url, init) => {
        const payload = JSON.parse(String(init?.body ?? "{}")) as {
          to?: string[];
          html?: string;
        };
        expect(payload.to).toEqual(["carlos@escola.com"]);
        capturedHtml = payload.html ?? "";
        return new Response(JSON.stringify({ id: "email_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });

    const knownRes = await forgotPassword(
      jsonRequest("http://localhost/api/auth/forgot-password", "POST", {
        email: "CARLOS@ESCOLA.COM",
      }),
    );
    expect(knownRes.status).toBe(200);
    const knownJson = (await knownRes.json()) as { message: string };
    expect(knownJson.message).toBe(unknownJson.message);

    fetchSpy.mockRestore();

    const tokenMatch = /reset-password\?token=([^"&]+)/.exec(capturedHtml);
    expect(tokenMatch).toBeTruthy();
    const resetToken = decodeURIComponent(tokenMatch![1]);

    // Token adulterado deve falhar (400)
    const tamperedRes = await resetPassword(
      jsonRequest("http://localhost/api/auth/reset-password", "POST", {
        token: `${resetToken}x`,
        newPassword: "NovaSenha456",
      }),
    );
    expect(tamperedRes.status).toBe(400);

    // Token expirado deve falhar com mensagem específica (400)
    const expiredToken = await new SignJWT({
      id: 1,
      type: "password_reset",
      pwd_fp: "abc",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("-10s")
      .sign(new TextEncoder().encode(process.env.JWT_RESET_SECRET));
    const expiredRes = await resetPassword(
      jsonRequest("http://localhost/api/auth/reset-password", "POST", {
        token: expiredToken,
        newPassword: "NovaSenha456",
      }),
    );
    expect(expiredRes.status).toBe(400);
    const expiredJson = (await expiredRes.json()) as { error: string };
    expect(expiredJson.error).toContain("expirou");

    // Token válido redefine a senha (200)
    const okResetRes = await resetPassword(
      jsonRequest("http://localhost/api/auth/reset-password", "POST", {
        token: resetToken,
        newPassword: "NovaSenha456",
      }),
    );
    expect(okResetRes.status).toBe(200);

    // Uso único: tentar reutilizar o mesmo token deve falhar (400)
    const replayRes = await resetPassword(
      jsonRequest("http://localhost/api/auth/reset-password", "POST", {
        token: resetToken,
        newPassword: "OutraSenha789",
      }),
    );
    expect(replayRes.status).toBe(400);

    // Sessão aberta antes da troca de senha foi imediatamente revogada (401)
    const oldSessionCheck = await getAdminMe(
      new NextRequest("http://localhost/api/admin/me", {
        headers: { cookie: carlosOldCookie },
      }),
    );
    expect(oldSessionCheck.status).toBe(401);

    // Senha antiga não funciona mais (401); senha nova entra (200)
    const oldPassLogin = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "carlos@escola.com",
        senha: "Password123",
      }),
    );
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await loginAdmin(
      jsonRequest("http://localhost/api/admin/login", "POST", {
        login: "carlos@escola.com",
        senha: "NovaSenha456",
      }),
    );
    expect(newPassLogin.status).toBe(200);
  });
});
