import { NextResponse, type NextRequest } from "next/server";
import { normalizeTagUid } from "@/lib/access-key";
import { isValidEsp32ApiKey } from "@/lib/auth";
import { getRecifeNow, parseUtcSqlDatetime } from "@/lib/datetime";
import { requireTursoClient } from "@/lib/turso";

const DUPLICATE_WINDOW_MS = 3 * 60 * 1000;

export async function POST(request: NextRequest) {
  if (!process.env.ESP32_API_KEY?.trim()) {
    return NextResponse.json(
      { error: "Chave da API não configurada." },
      { status: 500 },
    );
  }

  if (!isValidEsp32ApiKey(request.headers.get("x-api-key"))) {
    return NextResponse.json(
      { error: "Chave de API inválida." },
      { status: 401 },
    );
  }

  let body: { tag_uid?: unknown; estacao_id?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  if (typeof body.tag_uid !== "string" || !body.tag_uid.trim()) {
    return NextResponse.json({ error: "Informe tag_uid." }, { status: 400 });
  }

  if (body.estacao_id !== undefined && typeof body.estacao_id !== "string") {
    return NextResponse.json(
      { error: "estacao_id inválido." },
      { status: 400 },
    );
  }

  const tagUid = normalizeTagUid(body.tag_uid);
  const estacaoId =
    typeof body.estacao_id === "string" && body.estacao_id.trim()
      ? body.estacao_id.trim()
      : "portaria-principal";

  if (!tagUid || estacaoId.length > 100) {
    return NextResponse.json(
      { error: "Identificadores inválidos." },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();

    // 1. Registra a leitura NFC bruta, sem dados pessoais.
    const leituraResult = await db.execute({
      sql: `
        INSERT INTO leituras_nfc (tag_uid, estacao_id)
        VALUES (?, ?)
      `,
      args: [tagUid, estacaoId],
    });

    const leituraId = Number(leituraResult.lastInsertRowid);

    // 2. Localiza o cadastro técnico associado à tag.
    const alunoResult = await db.execute({
      sql: `
        SELECT id
        FROM alunos
        WHERE tag_uid = ? AND ativo = 1
        LIMIT 1
      `,
      args: [tagUid],
    });

    const aluno = alunoResult.rows[0];

    if (!aluno) {
      return NextResponse.json(
        {
          message: "Leitura armazenada, mas cartão não cadastrado ou inativo.",
          leitura_id: leituraId,
        },
        { status: 404 },
      );
    }

    const alunoId = Number(aluno.id);
    const now = new Date();

    const { dataRegistro, horaRegistro, utcSqlDatetime } = getRecifeNow(now);

    // 3. Impede registros duplicados em menos de 3 minutos.
    const lastRecordResult = await db.execute({
      sql: `
        SELECT criado_em_utc
        FROM registros_ponto
        WHERE aluno_id = ?
        ORDER BY id DESC
        LIMIT 1
      `,
      args: [alunoId],
    });

    const lastRecord = lastRecordResult.rows[0];

    if (typeof lastRecord?.criado_em_utc === "string") {
      const lastDate = parseUtcSqlDatetime(lastRecord.criado_em_utc);

      if (lastDate) {
        const diffMs = now.getTime() - lastDate.getTime();

        if (diffMs >= 0 && diffMs < DUPLICATE_WINDOW_MS) {
          return NextResponse.json(
            {
              error: "Leitura duplicada. Aguarde 3 minutos.",
              leitura_id: leituraId,
            },
            { status: 429 },
          );
        }
      }
    }

    // 4. Primeiro scan do dia = saída; segundo scan da mesma tag no dia = entrada/retorno.
    const todayCountResult = await db.execute({
      sql: `
        SELECT COUNT(*) AS total
        FROM registros_ponto
        WHERE aluno_id = ? AND data_registro = ?
      `,
      args: [alunoId, dataRegistro],
    });

    const totalHoje = Number(todayCountResult.rows[0]?.total ?? 0);

    const tipoEvento = totalHoje % 2 === 0 ? "SAIDA_ALMOCO" : "RETORNO_TARDE";

    // 5. Vincula o registro processado à leitura NFC.
    const registroResult = await db.execute({
      sql: `
        INSERT INTO registros_ponto (
          leitura_id,
          aluno_id,
          data_registro,
          hora_registro,
          tipo_evento,
          criado_em_utc
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [
        leituraId,
        alunoId,
        dataRegistro,
        horaRegistro,
        tipoEvento,
        utcSqlDatetime,
      ],
    });

    return NextResponse.json(
      {
        id: Number(registroResult.lastInsertRowid),
        leitura_id: leituraId,
        estacao_id: estacaoId,
        data_registro: dataRegistro,
        hora_registro: horaRegistro,
        tipo_evento: tipoEvento,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Erro em POST /api/ponto:", error);

    return NextResponse.json(
      { error: "Erro interno ao registrar ponto." },
      { status: 500 },
    );
  }
}
