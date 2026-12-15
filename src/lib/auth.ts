import { timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";

export const ADMIN_SESSION_COOKIE = "tag_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 hours

export type AdminRole = "ADMIN_PRINCIPAL" | "ADMIN";
export type AdminStatus = "PENDENTE" | "APROVADO" | "RECUSADO";

export interface AdminSession {
  id: number;
  nome_completo: string;
  apelido: string;
  papel: AdminRole;
}

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET não configurado ou curto demais (mínimo de 16 caracteres).",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signAdminToken(session: AdminSession): Promise<string> {
  return new SignJWT({
    id: session.id,
    nome_completo: session.nome_completo,
    apelido: session.apelido,
    papel: session.papel,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(session.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecretBytes());
}

export async function verifyAdminToken(
  token: string,
): Promise<AdminSession | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    const id = Number(payload.id ?? payload.sub);
    const nomeCompleto =
      typeof payload.nome_completo === "string" ? payload.nome_completo : "";
    const apelido = typeof payload.apelido === "string" ? payload.apelido : "";
    const papel = payload.papel;

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !nomeCompleto ||
      !apelido ||
      (papel !== "ADMIN_PRINCIPAL" && papel !== "ADMIN")
    ) {
      return null;
    }

    return {
      id,
      nome_completo: nomeCompleto,
      apelido,
      papel,
    };
  } catch {
    return null;
  }
}

export function setAdminSessionCookie(
  response: NextResponse,
  token: string,
): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearAdminSessionCookie(response: NextResponse): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getAdminSessionFromRequest(
  request: NextRequest,
): Promise<AdminSession | null> {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

export async function getAdminSessionFromCookies(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

export function isValidEsp32ApiKey(providedKey: string | null): boolean {
  const expectedKey = process.env.ESP32_API_KEY?.trim();
  if (!expectedKey || !providedKey) {
    return false;
  }

  const providedBuf = Buffer.from(providedKey.trim(), "utf8");
  const expectedBuf = Buffer.from(expectedKey, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}
