import { normalizeTagUid } from "@/lib/access-key";

const APELIDO_REGEX = /^[A-Za-z0-9._-]{3,50}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return email.length >= 5 && email.length <= 160 && EMAIL_REGEX.test(email);
}

export function validatePasswordInput(
  raw: unknown,
): { ok: true; senha: string } | { ok: false; error: string } {
  const senha = typeof raw === "string" ? raw : "";
  if (senha.length < 6 || senha.length > 128) {
    return {
      ok: false,
      error: "A senha deve ter entre 6 e 128 caracteres.",
    };
  }
  return { ok: true, senha };
}

export function validateAdminInput(input: {
  email?: unknown;
  apelido?: unknown;
  senha?: unknown;
}):
  | {
      ok: true;
      data: { email: string; apelido: string; senha: string };
    }
  | { ok: false; error: string } {
  const email =
    typeof input.email === "string" ? normalizeEmail(input.email) : "";
  const apelido = typeof input.apelido === "string" ? input.apelido.trim() : "";

  if (!isValidEmailFormat(email)) {
    return {
      ok: false,
      error: "Informe um e-mail válido.",
    };
  }

  if (!APELIDO_REGEX.test(apelido)) {
    return {
      ok: false,
      error:
        "Apelido inválido. Use de 3 a 50 caracteres (letras, números, ponto, hífen ou underscore).",
    };
  }

  const parsedPassword = validatePasswordInput(input.senha);
  if (!parsedPassword.ok) {
    return parsedPassword;
  }

  return { ok: true, data: { email, apelido, senha: parsedPassword.senha } };
}

export function validateTagUidInput(
  raw: unknown,
): { ok: true; tagUid: string } | { ok: false; error: string } {
  const rawTagUid = typeof raw === "string" ? raw : "";
  const tagUid = normalizeTagUid(rawTagUid);

  if (tagUid.length < 4 || tagUid.length > 32) {
    return {
      ok: false,
      error: "Informe uma tag de identificação válida (4 a 32 caracteres).",
    };
  }

  return { ok: true, tagUid };
}
