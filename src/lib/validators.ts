import { normalizeTagUid } from "@/lib/access-key";

const APELIDO_REGEX = /^[A-Za-z0-9._-]{3,50}$/;

export function validateAdminInput(input: {
  nome_completo?: unknown;
  apelido?: unknown;
  senha?: unknown;
}):
  | {
      ok: true;
      data: { nomeCompleto: string; apelido: string; senha: string };
    }
  | { ok: false; error: string } {
  const nomeCompleto =
    typeof input.nome_completo === "string" ? input.nome_completo.trim() : "";
  const apelido = typeof input.apelido === "string" ? input.apelido.trim() : "";
  const senha = typeof input.senha === "string" ? input.senha : "";

  if (nomeCompleto.length < 3 || nomeCompleto.length > 120) {
    return {
      ok: false,
      error: "Informe o nome completo (entre 3 e 120 caracteres).",
    };
  }

  if (!APELIDO_REGEX.test(apelido)) {
    return {
      ok: false,
      error:
        "Apelido inválido. Use de 3 a 50 caracteres (letras, números, ponto, hífen ou underscore).",
    };
  }

  if (senha.length < 6 || senha.length > 128) {
    return {
      ok: false,
      error: "A senha deve ter entre 6 e 128 caracteres.",
    };
  }

  return { ok: true, data: { nomeCompleto, apelido, senha } };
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
