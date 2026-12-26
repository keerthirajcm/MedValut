import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject
} from "node:crypto";
import type { Types } from "mongoose";
import request from "supertest";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON
} from "@simplewebauthn/server";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { app } from "../../src/app";
import { env } from "../../src/config/env";
import { UserModel, type UserRole } from "../../src/models/User";
import { WebAuthnCredentialModel } from "../../src/models/WebAuthnCredential";

export const TEST_ORIGIN = env.clientOrigins[0];

type Agent = ReturnType<typeof request.agent>;
type ObjectIdLike = Types.ObjectId | string;

// Private keys for software authenticators created during this test process.
// They never leave the test; the server only ever receives signed assertions.
const privateKeys = new Map<string, KeyObject>();

function cosePublicKey(publicKey: KeyObject): Buffer {
  const jwk = publicKey.export({ format: "jwk" });
  const x = Buffer.from(jwk.x as string, "base64url");
  const y = Buffer.from(jwk.y as string, "base64url");

  return Buffer.from(
    isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, new Uint8Array(x)],
        [-3, new Uint8Array(y)]
      ])
    )
  );
}

function generateCredential(): {
  credentialId: string;
  publicKey: Buffer;
  privateKey: KeyObject;
} {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256"
  });

  return {
    credentialId: randomBytes(16).toString("base64url"),
    publicKey: cosePublicKey(publicKey),
    privateKey
  };
}

/**
 * Creates a software WebAuthn credential directly in the test database. Used to
 * simulate an account that has already completed enrolment so unrelated tests
 * can reach the authenticated application.
 */
export async function provisionCredential(
  userId: ObjectIdLike,
  friendlyName = "Test authenticator"
): Promise<string> {
  const generated = generateCredential();

  await WebAuthnCredentialModel.create({
    userId,
    credentialId: generated.credentialId,
    publicKey: generated.publicKey,
    counter: 0,
    transports: [],
    deviceType: "singleDevice",
    backedUp: false,
    friendlyName,
    status: "active"
  });

  privateKeys.set(generated.credentialId, generated.privateKey);
  return generated.credentialId;
}

export async function ensureCredentialForUser(
  userId: ObjectIdLike
): Promise<string> {
  const existing = await WebAuthnCredentialModel.findOne({
    userId,
    status: "active"
  })
    .sort({ createdAt: -1 })
    .exec();

  if (existing && privateKeys.has(existing.credentialId)) {
    return existing.credentialId;
  }

  return provisionCredential(userId);
}

export function buildAuthenticationResponse(input: {
  credentialId: string;
  challenge: string;
  counter?: number;
}): AuthenticationResponseJSON {
  const privateKey = privateKeys.get(input.credentialId);

  if (!privateKey) {
    throw new Error(
      `No software private key for credential ${input.credentialId}.`
    );
  }

  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: "webauthn.get",
      challenge: input.challenge,
      origin: TEST_ORIGIN,
      crossOrigin: false
    })
  );

  const authData = Buffer.alloc(37);
  createHash("sha256").update(env.webauthnRpId).digest().copy(authData, 0);
  authData[32] = 0x05; // User Present + User Verified.
  authData.writeUInt32BE(input.counter ?? 1, 33);

  const signature = sign(
    "sha256",
    Buffer.concat([authData, sha256Buffer(clientDataJSON)]),
    privateKey
  );

  return {
    id: input.credentialId,
    rawId: input.credentialId,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: clientDataJSON.toString("base64url"),
      authenticatorData: authData.toString("base64url"),
      signature: signature.toString("base64url"),
      userHandle: null
    }
  } as AuthenticationResponseJSON;
}

function sha256Buffer(value: Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * Builds a WebAuthn registration response using the "none" attestation format.
 * The matching private key is retained in memory for the follow-up
 * authentication ceremony.
 */
export function buildRegistrationResponse(input: {
  challenge: string;
  challengeId?: string;
}): {
  response: RegistrationResponseJSON;
  credentialId: string;
} {
  const generated = generateCredential();
  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: "webauthn.create",
      challenge: input.challenge,
      origin: TEST_ORIGIN,
      crossOrigin: false
    })
  );

  const rpIdHash = createHash("sha256").update(env.webauthnRpId).digest();
  const flags = Buffer.from([0x45]); // User Present + User Verified + attested data.
  const counter = Buffer.alloc(4);
  const aaguid = Buffer.alloc(16);
  const credentialIdBytes = Buffer.from(generated.credentialId, "base64url");
  const credentialIdLength = Buffer.alloc(2);
  credentialIdLength.writeUInt16BE(credentialIdBytes.length, 0);

  const authData = Buffer.concat([
    rpIdHash,
    flags,
    counter,
    aaguid,
    credentialIdLength,
    credentialIdBytes,
    generated.publicKey
  ]);

  const attestationObject = Buffer.from(
    isoCBOR.encode(
      new Map<string, string | Map<string, never> | Uint8Array>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", new Uint8Array(authData)]
      ])
    )
  );

  privateKeys.set(generated.credentialId, generated.privateKey);

  return {
    response: {
      id: generated.credentialId,
      rawId: generated.credentialId,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: clientDataJSON.toString("base64url"),
        attestationObject: attestationObject.toString("base64url"),
        transports: []
      }
    } as RegistrationResponseJSON,
    credentialId: generated.credentialId
  };
}

export async function passwordLogin(
  agent: Agent,
  input: { role: UserRole; email: string; password: string }
): Promise<request.Response> {
  return agent
    .post("/api/auth/login")
    .set("Origin", TEST_ORIGIN)
    .send(input);
}

/**
 * Runs the full two-stage login for a staff account. A software credential is
 * provisioned first when requested so tests that are not about the login policy
 * can still exercise authenticated behaviour.
 */
export async function loginAccount(
  agent: Agent,
  input: {
    role: UserRole;
    email: string;
    password: string;
    provisionCredential?: boolean;
  }
): Promise<Agent> {
  const { role, email, password } = input;
  const user = await UserModel.findOne({ email }).exec();

  if (!user) {
    throw new Error(`Test login user not found: ${email}`);
  }

  if (role !== "patient" && input.provisionCredential !== false) {
    await ensureCredentialForUser(user._id);
  }

  const passwordResponse = await passwordLogin(agent, { role, email, password });

  if (role === "patient") {
    if (passwordResponse.status !== 200 || !("user" in passwordResponse.body)) {
      throw new Error(
        `Patient login failed (${passwordResponse.status}): ${JSON.stringify(
          passwordResponse.body
        )}`
      );
    }

    return agent;
  }

  if (
    passwordResponse.status !== 200 ||
    passwordResponse.body?.stage !== "passkey_required"
  ) {
    throw new Error(
      `Password stage failed (${passwordResponse.status}): ${JSON.stringify(
        passwordResponse.body
      )}`
    );
  }

  const optionsResponse = await agent
    .post("/api/webauthn/passkey/options")
    .set("Origin", TEST_ORIGIN);

  if (optionsResponse.status !== 200) {
    throw new Error(
      `Passkey options failed (${optionsResponse.status}): ${JSON.stringify(
        optionsResponse.body
      )}`
    );
  }

  const credential = await WebAuthnCredentialModel.findOne({
    userId: user._id,
    status: "active"
  })
    .sort({ createdAt: -1 })
    .exec();

  if (!credential || !privateKeys.has(credential.credentialId)) {
    throw new Error("No usable software credential exists for the test account.");
  }

  const response = buildAuthenticationResponse({
    credentialId: credential.credentialId,
    challenge: optionsResponse.body.options.challenge,
    counter: credential.counter + 1
  });

  const verifyResponse = await agent
    .post("/api/webauthn/passkey/verify")
    .set("Origin", TEST_ORIGIN)
    .send({ challengeId: optionsResponse.body.challengeId, response });

  if (verifyResponse.status !== 200) {
    throw new Error(
      `Passkey verification failed (${verifyResponse.status}): ${JSON.stringify(
        verifyResponse.body
      )}`
    );
  }

  return agent;
}

export { request, app, privateKeys };
