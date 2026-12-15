import { NextResponse, type NextRequest } from "next/server";
import { requireActiveAdminFromRequest } from "@/lib/admin-session";
import { fetchRecentMovements } from "@/lib/movimentacoes";
import { requireTursoClient } from "@/lib/turso";

export async function GET(request: NextRequest) {
  const session = await requireActiveAdminFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawLimit = searchParams.get("limit");
  const limit = rawLimit ? Number(rawLimit) : 30;

  if (!Number.isFinite(limit) || limit <= 0) {
    return NextResponse.json(
      { error: "Parâmetro limit inválido." },
      { status: 400 },
    );
  }

  try {
    const db = requireTursoClient();
    const movimentacoes = await fetchRecentMovements(db, limit);

    return NextResponse.json(
      { movimentacoes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("Erro em GET /api/admin/historico:", err);
    return NextResponse.json(
      { error: "Erro interno ao carregar histórico em tempo real." },
      { status: 500 },
    );
  }
}
