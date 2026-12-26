import jwt from "jsonwebtoken";
import type { UserRole } from "../models/User";
import { env } from "../config/env";

const JWT_ISSUER = "medvault";
const JWT_AUDIENCE = "medvault-api";

export const SESSION_COOKIE = env.isProduction
  ? "__Host-medvault_session"
  : "medvault_session";

export interface SessionPayload {
  sub: string;
  role: UserRole;
  tokenVersion: number;
}

export function signSessionToken(input: {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}): string {
  return jwt.sign(
    { role: input.role, tokenVersion: input.tokenVersion },
    env.jwtSecret,
    {
      subject: input.userId,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithm: "HS256",
      expiresIn: `${env.sessionHours}h`
    }
  );
}

export function verifySessionToken(token: string): SessionPayload {
  const decoded = jwt.verify(token, env.jwtSecret, {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: ["HS256"]
  });

  if (typeof decoded === "string" || !decoded.sub) {
    throw new Error("Invalid session token.");
  }

  return {
    sub: decoded.sub,
    role: decoded.role as UserRole,
    tokenVersion: Number(decoded.tokenVersion ?? 0)
  };
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: env.isProduction,
  path: "/",
  maxAge: env.sessionHours * 60 * 60 * 1000
};
