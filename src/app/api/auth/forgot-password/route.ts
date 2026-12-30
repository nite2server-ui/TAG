import { NextResponse, type NextRequest } from "next/server";
import { signPasswordResetToken } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireTursoClient } from "@/lib/turso";
import { isValidEmailFormat, normalizeEmail } from "@/lib/validators";

const GENERIC_SUCCESS_MESSAGE =
  "Se o e-mail estiver cadastrado, enviaremos um link de redefinição.";

function buildResetEmailHtml(
  resetLink: string,
  apelido: string,
  frontendUrl: string,
): string {
  const logoUrl = `${frontendUrl}/tag-logo.jpeg`;

  return `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e4e4e7; border-radius: 16px; overflow: hidden; background-color: #ffffff; color: #18181b;">
      <div style="background-color: #000000; padding: 20px 24px; text-align: center;">
        <img src="${logoUrl}" alt="TAG — Tecnologia de Acesso e Gestão" width="72" height="72" style="border-radius: 50%; object-fit: cover; display: inline-block;" />
        <p style="margin: 10px 0 0; font-size: 13px; color: #d4d4d8;">Tecnologia de Acesso e Gestão · NITE²</p>
      </div>
      <div style="padding: 24px;">
        <h2 style="color: #169b42; margin: 0 0 12px;">Redefinição de Senha</h2>
        <p>Olá, <strong>@${apelido}</strong>.</p>
        <p>Recebemos uma solicitação para redefinir a senha da sua conta administrativa no sistema <strong>TAG</strong>.</p>
        <p style="margin: 24px 0; text-align: center;">
          <a href="${resetLink}" style="display: inline-block; background-color: #ffd000; color: #09090b; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 8px;">
            Redefinir minha senha
          </a>
        </p>
        <p style="font-size: 13px; color: #52525b; margin-bottom: 0;">
          Este link é válido por tempo limitado e funciona apenas uma vez. Se você não solicitou esta alteração, ignore este e-mail.
        </p>
      </div>
    </div>
  `;
}

export async function POST(request: NextRequest) {
  let body: { email?: unknown };
  try {
    body = (await request.json()) as { email?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 },
    );
  }

  const email =
    typeof body.email === "string" ? normalizeEmail(body.email) : "";
  if (!email || !isValidEmailFormat(email)) {
    return NextResponse.json(
      { error: "Informe um e-mail válido." },
      { status: 400 },
    );
  }

  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rate = checkRateLimit(`forgot:${clientIp}:${email}`, 5, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Muitas solicitações. Aguarde ${rate.retryAfterSeconds}s antes de tentar novamente.`,
      },
      { status: 429 },
    );
  }

  try {
    const db = requireTursoClient();

    const result = await db.execute({
      sql: `
        SELECT id, email, apelido, senha_hash, status, ativo
        FROM administradores
        WHERE LOWER(email) = LOWER(?)
        LIMIT 1
      `,
      args: [email],
    });

    const admin = result.rows[0];
    if (
      !admin ||
      String(admin.status) !== "APROVADO" ||
      Number(admin.ativo) !== 1
    ) {
      // Proteção contra enumeração de contas: resposta idêntica ao sucesso
      return NextResponse.json({ message: GENERIC_SUCCESS_MESSAGE });
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!resendKey) {
      console.error("RESEND_API_KEY não configurada para envio de e-mail.");
      return NextResponse.json(
        { error: "Serviço de envio de e-mail indisponível no momento." },
        { status: 500 },
      );
    }

    const resetToken = await signPasswordResetToken(
      Number(admin.id),
      String(admin.senha_hash),
    );

    const frontendUrl = (
      process.env.FRONTEND_URL?.trim() || request.nextUrl.origin
    ).replace(/\/+$/, "");
    const resetLink = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    const from =
      process.env.RESEND_FROM?.trim() || "TAG <onboarding@resend.dev>";

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [String(admin.email)],
        subject: "TAG — Redefinição de senha administrativa",
        html: buildResetEmailHtml(
          resetLink,
          String(admin.apelido),
          frontendUrl,
        ),
      }),
    });

    if (!resendResponse.ok) {
      console.error(
        "Falha ao enviar e-mail via Resend (status " +
          resendResponse.status +
          ").",
      );
      return NextResponse.json(
        { error: "Não foi possível enviar o e-mail de redefinição." },
        { status: 500 },
      );
    }

    return NextResponse.json({ message: GENERIC_SUCCESS_MESSAGE });
  } catch (err) {
    console.error("Erro em POST /api/auth/forgot-password:", err);
    return NextResponse.json(
      { error: "Erro interno ao processar solicitação." },
      { status: 500 },
    );
  }
}
