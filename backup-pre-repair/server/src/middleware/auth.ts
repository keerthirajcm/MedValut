import type { NextFunction, Request, Response } from "express";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";
import {
  SESSION_COOKIE,
  verifySessionToken
} from "../utils/jwt";

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;

    if (!token) {
      throw new HttpError(401, "Authentication required.");
    }

    const payload = verifySessionToken(token);
    const user = await UserModel.findById(payload.sub).exec();

    if (
      !user ||
      user.status !== "active" ||
      user.role !== payload.role ||
      user.tokenVersion !== payload.tokenVersion
    ) {
      throw new HttpError(401, "Your session is no longer valid.");
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role
    };

    next();
  } catch (error) {
    next(
      error instanceof HttpError
        ? error
        : new HttpError(401, "Authentication required.")
    );
  }
}
