import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON
} from "@simplewebauthn/server";
import type { HydratedDocument, Types } from "mongoose";
import { env } from "../config/env";
import { WebAuthnChallengeModel } from "../models/WebAuthnChallenge";
import {
  WebAuthnCredentialModel,
  type WebAuthnCredentialDocument
} from "../models/WebAuthnCredential";
import type { UserDocument } from "../models/User";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";

function challengeExpiry(): Date {
  return new Date(Date.now() + env.webauthnChallengeTtlSeconds * 1000);
}

async function saveChallenge(
  userId: string,
  type: "registration" | "authentication",
  challenge: string,
  preAuthId?: Types.ObjectId
): Promise<string> {
  // Only one live ceremony per operation type (and pre-auth transaction) is
  // allowed. Starting a new one invalidates the previous challenge, which
  // prevents a stale tab from completing a ceremony after the user restarts it.
  await WebAuthnChallengeModel.deleteMany({
    userId,
    type,
    ...(preAuthId
      ? { preAuthId }
      : { preAuthId: { $exists: false } })
  }).exec();

  const record = await WebAuthnChallengeModel.create({
    userId,
    challenge,
    type,
    preAuthId,
    expiresAt: challengeExpiry()
  });

  return record._id.toString();
}

function challengeScope(preAuthId?: Types.ObjectId) {
  return preAuthId
    ? { preAuthId }
    : { preAuthId: { $exists: false } };
}

export interface WebAuthnCredentialView {
  id: string;
  friendlyName: string | null;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export function serializeWebAuthnCredential(
  credential: WebAuthnCredentialDocument
): WebAuthnCredentialView {
  return {
    id: credential._id.toString(),
    friendlyName: credential.friendlyName ?? null,
    deviceType: credential.deviceType,
    backedUp: credential.backedUp,
    transports: credential.transports,
    createdAt: credential.createdAt.toISOString(),
    lastUsedAt: credential.lastUsedAt?.toISOString() ?? null
  };
}

export async function countActiveCredentials(userId: string): Promise<number> {
  return WebAuthnCredentialModel.countDocuments({
    userId,
    status: "active"
  }).exec();
}

export async function beginRegistration(
  user: HydratedDocument<UserDocument>,
  preAuthId?: Types.ObjectId
): Promise<{ options: unknown; challengeId: string }> {
  const existing = await WebAuthnCredentialModel.find({
    userId: user._id,
    status: "active"
  })
    .select("credentialId transports")
    .exec();

  const options = await generateRegistrationOptions({
    rpName: env.webauthnRpName,
    rpID: env.webauthnRpId,
    userID: new Uint8Array(Buffer.from(user._id.toString(), "utf8")),
    userName: user.email,
    userDisplayName: user.name,
    attestationType: "none",
    excludeCredentials: existing.map((credential) => ({
      id: credential.credentialId,
      transports: credential.transports
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required"
    }
  });

  const challengeId = await saveChallenge(
    user._id.toString(),
    "registration",
    options.challenge,
    preAuthId
  );

  return { options, challengeId };
}

export async function finishRegistration(
  user: HydratedDocument<UserDocument>,
  response: unknown,
  friendlyName?: string,
  preAuthId?: Types.ObjectId
): Promise<WebAuthnCredentialDocument> {
  const challenge = await WebAuthnChallengeModel.findOne({
    userId: user._id,
    type: "registration",
    ...challengeScope(preAuthId),
    expiresAt: { $gt: new Date() }
  })
    .sort({ createdAt: -1 })
    .exec();

  if (!challenge) {
    throw new HttpError(
      400,
      "This passkey setup request has expired. Please try again."
    );
  }

  // Single-use challenge: consume it before verifying.
  await WebAuthnChallengeModel.deleteOne({ _id: challenge._id }).exec();

  const registration = await verifyRegistrationResponse({
    response: response as RegistrationResponseJSON,
    expectedChallenge: challenge.challenge,
    expectedOrigin: [...env.webauthnExpectedOrigins],
    expectedRPID: env.webauthnRpId,
    requireUserVerification: true
  }).catch(() => null);

  if (!registration?.verified || !registration.registrationInfo) {
    throw new HttpError(
      400,
      "Passkey verification failed. Please try again."
    );
  }

  const info = registration.registrationInfo;
  const duplicate = await WebAuthnCredentialModel.findOne({
    credentialId: info.credential.id
  }).exec();

  if (duplicate) {
    throw new HttpError(409, "This passkey is already registered.");
  }

  const transports =
    (response as RegistrationResponseJSON).response.transports ?? [];

  return WebAuthnCredentialModel.create({
    userId: user._id,
    credentialId: info.credential.id,
    publicKey: Buffer.from(info.credential.publicKey),
    counter: info.credential.counter,
    transports,
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
    friendlyName: friendlyName?.trim() || undefined,
    status: "active"
  });
}

export async function beginAuthentication(
  user: HydratedDocument<UserDocument>,
  preAuthId?: Types.ObjectId
): Promise<{ options: unknown; challengeId: string }> {
  const credentials = await WebAuthnCredentialModel.find({
    userId: user._id,
    status: "active"
  })
    .select("credentialId transports")
    .exec();

  if (credentials.length === 0) {
    throw new HttpError(
      403,
      "No passkey is registered for this account. Register a passkey to continue."
    );
  }

  const options = await generateAuthenticationOptions({
    rpID: env.webauthnRpId,
    allowCredentials: credentials.map((credential) => ({
      id: credential.credentialId,
      transports: credential.transports
    })),
    userVerification: "required"
  });

  const challengeId = await saveChallenge(
    user._id.toString(),
    "authentication",
    options.challenge,
    preAuthId
  );

  return { options, challengeId };
}

export async function finishAuthentication(
  challengeId: string,
  response: unknown,
  preAuthId?: Types.ObjectId
): Promise<{
  user: HydratedDocument<UserDocument>;
  credential: WebAuthnCredentialDocument;
}> {
  const challenge = await WebAuthnChallengeModel.findOneAndDelete({
    _id: challengeId,
    type: "authentication",
    ...challengeScope(preAuthId),
    expiresAt: { $gt: new Date() }
  }).exec();

  if (!challenge) {
    throw new HttpError(
      401,
      "This passkey request has expired. Start the sign-in again."
    );
  }

  const user = await UserModel.findById(challenge.userId).exec();

  if (!user || user.status !== "active") {
    throw new HttpError(401, "Passkey sign-in failed.");
  }

  const authResponse = response as AuthenticationResponseJSON;
  const credential = await WebAuthnCredentialModel.findOne({
    userId: user._id,
    credentialId: authResponse.id,
    status: "active"
  })
    .select("+publicKey")
    .exec();

  if (!credential) {
    throw new HttpError(401, "Passkey sign-in failed.");
  }

  const verification = await verifyAuthenticationResponse({
    response: authResponse,
    expectedChallenge: challenge.challenge,
    expectedOrigin: [...env.webauthnExpectedOrigins],
    expectedRPID: env.webauthnRpId,
    credential: {
      id: credential.credentialId,
      publicKey: new Uint8Array(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports
    },
    requireUserVerification: true
  }).catch(() => null);

  if (!verification?.verified) {
    throw new HttpError(401, "Passkey sign-in failed.");
  }

  const { authenticationInfo } = verification;

  // A signature counter that moves backwards can indicate a cloned
  // authenticator. Authenticators that always report 0 are exempt.
  if (
    credential.counter > 0 &&
    authenticationInfo.newCounter > 0 &&
    authenticationInfo.newCounter <= credential.counter
  ) {
    throw new HttpError(401, "Passkey sign-in failed.");
  }

  credential.counter = authenticationInfo.newCounter;
  credential.lastUsedAt = new Date();
  credential.deviceType = authenticationInfo.credentialDeviceType;
  credential.backedUp = authenticationInfo.credentialBackedUp;
  await credential.save();

  return { user, credential };
}

export async function listCredentials(
  userId: string
): Promise<WebAuthnCredentialView[]> {
  const credentials = await WebAuthnCredentialModel.find({
    userId,
    status: "active"
  })
    .sort({ createdAt: -1 })
    .exec();

  return credentials.map(serializeWebAuthnCredential);
}

export async function revokeCredential(
  userId: string,
  credentialId: string
): Promise<WebAuthnCredentialDocument> {
  const credential = await WebAuthnCredentialModel.findOne({
    _id: credentialId,
    userId,
    status: "active"
  }).exec();

  if (!credential) {
    throw new HttpError(404, "Passkey not found.");
  }

  // Requiring a passkey to sign in means removing the last credential would
  // lock the user out. The operator-assisted recovery procedure is the safe
  // path for lost devices.
  const activeCount = await countActiveCredentials(userId);

  if (activeCount <= 1) {
    throw new HttpError(
      409,
      "You cannot revoke your only passkey. Add another passkey first, or use the account recovery procedure if your device is lost."
    );
  }

  credential.status = "revoked";
  credential.revokedAt = new Date();
  credential.revokedBy = credential.userId;
  await credential.save();

  return credential;
}
