import { NextResponse, type NextRequest } from "next/server";
import { requireActiveAdminFromRequest } from "@/lib/admin-session";

export async function GET(request: NextRequest) {
  try {
    const admin = await requireActiveAdminFromRequest(request);
    if (!admin) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    return NextResponse.json({ admin });
  } catch (err) {
    console.error("Erro em GET /api/admin/me:", err);
    return NextResponse.json(
      { error: "Erro interno ao verificar sessão." },
      { status: 500 },
    );
  }
}
