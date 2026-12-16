import { createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { errors, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";

export const ADMIN_SESSION_COOKIE = "tag_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 hours

export type AdminRole = "ADMIN_PRINCIPAL" | "ADMIN";
export type AdminStatus = "PENDENTE" | "APROVADO" | "RECUSADO";

export interface AdminSession {
  id: number;
  email: string;
  apelido: string;
  papel: AdminRole;
  pwd_fp?: string;
}

function getRequiredSecret(envName: "JWT_SECRET" | "JWT_RESET_SECRET"): string {
  const secret = process.env[envName]?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      `${envName} não configurado ou curto demais (mínimo de 16 caracteres).`,
    );
  }
  return secret;
}

function getJwtSecretBytes(): Uint8Array {
  return new TextEncoder().encode(getRequiredSecret("JWT_SECRET"));
}

function getJwtResetSecretBytes(): Uint8Array {
  return new TextEncoder().encode(getRequiredSecret("JWT_RESET_SECRET"));
}

/**
 * Derives a short fingerprint from the current password hash + JWT_SECRET.
 * Changing the password immediately invalidates open sessions and single-use reset links.
 */
export function computePasswordFingerprint(senhaHash: string): string {
  return createHash("sha256")
    .update(`${senhaHash}:${getRequiredSecret("JWT_SECRET")}`)
    .digest("hex")
    .slice(0, 24);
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
    email: session.email,
    apelido: session.apelido,
    papel: session.papel,
    ...(session.pwd_fp ? { pwd_fp: session.pwd_fp } : {}),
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
    const email = typeof payload.email === "string" ? payload.email : "";
    const apelido = typeof payload.apelido === "string" ? payload.apelido : "";
    const papel = payload.papel;
    const pwdFp =
      typeof payload.pwd_fp === "string" ? payload.pwd_fp : undefined;

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !email ||
      !apelido ||
      (papel !== "ADMIN_PRINCIPAL" && papel !== "ADMIN")
    ) {
      return null;
    }

    return {
      id,
      email,
      apelido,
      papel,
      pwd_fp: pwdFp,
    };
  } catch {
    return null;
  }
}

export async function signPasswordResetToken(
  adminId: number,
  senhaHash: string,
): Promise<string> {
  const expiresIn = process.env.RESET_TOKEN_EXPIRES_IN?.trim() || "1h";

  return new SignJWT({
    id: adminId,
    type: "password_reset",
    pwd_fp: computePasswordFingerprint(senhaHash),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(adminId))
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtResetSecretBytes());
}

export type VerifyResetTokenResult =
  | { ok: true; id: number; pwdFp: string }
  | { ok: false; reason: "expired" | "invalid"; error: string };

export async function verifyPasswordResetToken(
  token: string,
): Promise<VerifyResetTokenResult> {
  if (!token) {
    return { ok: false, reason: "invalid", error: "Token inválido." };
  }

  try {
    const { payload } = await jwtVerify(token, getJwtResetSecretBytes());
    const id = Number(payload.id ?? payload.sub);
    const pwdFp = typeof payload.pwd_fp === "string" ? payload.pwd_fp : "";

    if (
      payload.type !== "password_reset" ||
      !Number.isInteger(id) ||
      id <= 0 ||
      !pwdFp
    ) {
      return { ok: false, reason: "invalid", error: "Token inválido." };
    }

    return { ok: true, id, pwdFp };
  } catch (err) {
    if (err instanceof errors.JWTExpired) {
      return {
        ok: false,
        reason: "expired",
        error: "O link de redefinição expirou.",
      };
    }
    return { ok: false, reason: "invalid", error: "Token inválido." };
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
