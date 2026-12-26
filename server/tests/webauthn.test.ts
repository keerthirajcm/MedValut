import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { AuditLogModel } from "../src/models/AuditLog";
import { AuthTransactionModel } from "../src/models/AuthTransaction";
import { DoctorModel } from "../src/models/Doctor";
import { PatientModel } from "../src/models/Patient";
import { UserModel } from "../src/models/User";
import { WebAuthnChallengeModel } from "../src/models/WebAuthnChallenge";
import { WebAuthnCredentialModel } from "../src/models/WebAuthnCredential";
import { hashPassword } from "../src/utils/crypto";
import type { UserRole } from "../src/models/User";
import {
  buildAuthenticationResponse,
  buildRegistrationResponse,
  ensureCredentialForUser,
  loginAccount,
  passwordLogin
} from "./helpers/webauthn";

const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-webauthn";
const ORIGIN = env.clientOrigins[0];
const PASSWORD = "TestPass1234";

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

async function cleanup(): Promise<void> {
  await Promise.all([
    AuthTransactionModel.collection.deleteMany({}),
    WebAuthnChallengeModel.collection.deleteMany({}),
    WebAuthnCredentialModel.collection.deleteMany({}),
    AuditLogModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({})
  ]);
}

async function createUser(role: UserRole, name: string) {
  return UserModel.create({
    email: `${unique(role)}@example.test`,
    passwordHash: await hashPassword(PASSWORD),
    name,
    role,
    status: "active"
  });
}

async function createDoctor() {
  const user = await createUser("doctor", "Dr. Passkey Test");
  await DoctorModel.create({
    userId: user._id,
    fullName: "Dr. Passkey Test",
    specialization: "General Medicine",
    licenseNumber: unique("LIC")
  });
  return user;
}

async function login(
  role: UserRole,
  email: string
): Promise<ReturnType<typeof request.agent>> {
  const agent = request.agent(app);
  await loginAccount(agent, { role, email, password: PASSWORD });
  return agent;
}

beforeAll(async () => {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2_000 });

    if (!mongoose.connection.name.includes("test")) {
      throw new Error("Refusing to run database tests outside a test database.");
    }

    await cleanup();
    await Promise.all([
      AuthTransactionModel.syncIndexes(),
      WebAuthnChallengeModel.syncIndexes(),
      WebAuthnCredentialModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
      DoctorModel.syncIndexes(),
      PatientModel.syncIndexes(),
      UserModel.syncIndexes()
    ]);

    databaseAvailable = true;
  } catch {
    databaseAvailable = false;
  }
});

beforeEach(async () => {
  if (databaseAvailable) {
    await cleanup();
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

describe("WebAuthn enrolment", () => {
  it("requires authentication and a staff role", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const anonymous = await request(app)
      .post("/api/webauthn/register/options")
      .set("Origin", ORIGIN);
    expect(anonymous.status).toBe(401);

    const patient = await createUser("patient", "Fictional Patient");
    await PatientModel.create({
      patientCode: unique("MV-WA"),
      fullName: "Fictional Patient",
      userId: patient._id,
      createdBy: patient._id,
      allergies: []
    });
    const patientAgent = await login("patient", patient.email);
    const forbidden = await patientAgent
      .post("/api/webauthn/register/options")
      .set("Origin", ORIGIN);
    expect(forbidden.status).toBe(403);
  });

  it("issues a registration challenge bound to the signed-in account", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = await login("doctor", doctor.email);

    const response = await agent
      .post("/api/webauthn/register/options")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    expect(response.body.options.rp.id).toBe(env.webauthnRpId);
    expect(response.body.options.challenge).toBeTruthy();
    expect(response.body.options.authenticatorSelection.userVerification).toBe(
      "required"
    );
    expect(response.body.options.excludeCredentials).toHaveLength(1);

    const challenge = await WebAuthnChallengeModel.findOne({
      userId: doctor._id,
      type: "registration"
    }).exec();
    expect(challenge?.challenge).toBe(response.body.options.challenge);
    expect(challenge?.preAuthId).toBeUndefined();
  });

  it("rejects verification when no live challenge exists", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = await login("doctor", doctor.email);

    const response = await agent
      .post("/api/webauthn/register/verify")
      .set("Origin", ORIGIN)
      .send({ response: { id: "fake" } });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain("expired");
  });

  it("supports enrolment during login for accounts without a passkey", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = request.agent(app);

    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });

    expect(passwordResponse.status).toBe(200);
    expect(passwordResponse.body.stage).toBe("passkey_required");
    expect(passwordResponse.body.enrollmentRequired).toBe(true);
    expect(
      (await agent.get("/api/auth/me")).status
    ).toBe(401);

    const optionsResponse = await agent
      .post("/api/webauthn/enroll/options")
      .set("Origin", ORIGIN);
    expect(optionsResponse.status).toBe(200);
    expect(optionsResponse.body.options.excludeCredentials).toEqual([]);

    const challenge = await WebAuthnChallengeModel.findOne({
      userId: doctor._id,
      type: "registration"
    }).exec();
    expect(String(challenge?.preAuthId)).toMatch(/^[a-f0-9]{24}$/);

    const registration = buildRegistrationResponse({
      challenge: optionsResponse.body.options.challenge
    });
    const verifyResponse = await agent
      .post("/api/webauthn/enroll/verify")
      .set("Origin", ORIGIN)
      .send({ response: registration.response, friendlyName: "Migration key" });

    expect(verifyResponse.status).toBe(201);
    expect(verifyResponse.body.stage).toBe("passkey_required");
    expect(verifyResponse.body.enrollmentRequired).toBe(false);
    expect((await agent.get("/api/auth/me")).status).toBe(401);

    const authOptions = await agent
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);
    expect(authOptions.status).toBe(200);

    const response = buildAuthenticationResponse({
      credentialId: registration.credentialId,
      challenge: authOptions.body.options.challenge,
      counter: 1
    });
    const sessionResponse = await agent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({ challengeId: authOptions.body.challengeId, response });

    expect(sessionResponse.status).toBe(200);
    expect(sessionResponse.body.user.role).toBe("doctor");
    expect((await agent.get("/api/auth/me")).status).toBe(200);
  });
});

describe("WebAuthn sign-in", () => {
  it("requires password verification before a passkey challenge", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const response = await request(app)
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(401);
  });

  it("rejects an unknown or expired challenge on verification", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    // Provision a passkey first so the password stage creates an
    // authentication-scoped transaction instead of an enrolment transaction.
    await login("doctor", doctor.email);
    const agent = request.agent(app);
    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    expect(passwordResponse.body.stage).toBe("passkey_required");
    expect(passwordResponse.body.enrollmentRequired).toBe(false);

    const response = await agent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({
        challengeId: new mongoose.Types.ObjectId().toString(),
        response: { id: "fake" }
      });

    expect(response.status).toBe(401);
  });

  it("retires the password-only passkey login endpoints", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    for (const path of ["/api/webauthn/login/options", "/api/webauthn/login/verify"]) {
      const response = await request(app)
        .post(path)
        .set("Origin", ORIGIN)
        .send({ email: "doctor@example.test", role: "doctor" });
      expect(response.status).toBe(404);
    }
  });
});

describe("WebAuthn credential management", () => {
  it("lists credentials without exposing public keys", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = await login("doctor", doctor.email);

    const response = await agent
      .get("/api/webauthn/credentials")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    expect(response.body.credentials).toHaveLength(1);
    expect(response.body.credentials[0].publicKey).toBeUndefined();
  });

  it("rejects invalid credential identifiers on revocation", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = await login("doctor", doctor.email);

    const response = await agent
      .delete("/api/webauthn/credentials/not-an-object-id")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(400);
  });

  it("refuses to revoke the only passkey on an account", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = await login("doctor", doctor.email);

    const list = await agent
      .get("/api/webauthn/credentials")
      .set("Origin", ORIGIN);
    const credentialId = list.body.credentials[0].id as string;

    const response = await agent
      .delete(`/api/webauthn/credentials/${credentialId}`)
      .set("Origin", ORIGIN);

    expect(response.status).toBe(409);
    expect(
      await WebAuthnCredentialModel.countDocuments({
        userId: doctor._id,
        status: "active"
      })
    ).toBe(1);
  });
});

describe("mandatory second factor policy", () => {
  it("does not issue a session after password verification alone", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    // Register a passkey first, so this is the normal returning-user path.
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });

    expect(passwordResponse.status).toBe(200);
    expect(passwordResponse.body.stage).toBe("passkey_required");
    expect(passwordResponse.body.enrollmentRequired).toBe(false);
    expect(
      (passwordResponse.headers["set-cookie"] as unknown as string[]).some(
        (cookie) =>
          cookie.startsWith("medvault_session=") &&
          !cookie.startsWith("medvault_session=;")
      )
    ).toBe(false);

    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect(
      (await agent.get("/api/patients/lookup?patientCode=MV-0000")).status
    ).toBe(401);
  });

  it("issues a session for a valid passkey and admin role", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const admin = await createUser("admin", "Admin Passkey Test");
    const agent = request.agent(app);
    await loginAccount(agent, {
      role: "admin",
      email: admin.email,
      password: PASSWORD
    });

    const me = await agent.get("/api/auth/me").set("Origin", ORIGIN);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe("admin");
  });

  it("rejects an invalid passkey signature without issuing a session", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    expect(passwordResponse.status).toBe(200);

    const optionsResponse = await agent
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);
    expect(optionsResponse.status).toBe(200);

    const credential = await WebAuthnCredentialModel.findOne({
      userId: doctor._id,
      status: "active"
    }).exec();
    const response = buildAuthenticationResponse({
      credentialId: credential!.credentialId,
      challenge: optionsResponse.body.options.challenge,
      counter: 1
    });

    // Corrupt the signature while keeping the credential and challenge valid.
    const signatureBytes = Buffer.from(response.response.signature, "base64url");
    signatureBytes[0] ^= 0xff;
    response.response.signature = signatureBytes.toString("base64url");

    const verifyResponse = await agent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({ challengeId: optionsResponse.body.challengeId, response });

    expect(verifyResponse.status).toBe(401);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("treats a cancelled passkey prompt as no session and cancels the pre-auth state", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });

    // The browser cancels the ceremony, so no verify request is sent. The
    // client calls the cancel endpoint instead.
    const cancelResponse = await agent
      .post("/api/auth/preauth/cancel")
      .set("Origin", ORIGIN);
    expect(cancelResponse.status).toBe(200);

    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await agent
          .post("/api/webauthn/passkey/options")
          .set("Origin", ORIGIN)
      ).status
    ).toBe(401);
  });

  it("rejects an expired pre-authentication transaction", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });

    await AuthTransactionModel.updateMany(
      { userId: doctor._id, consumedAt: { $exists: false } },
      { $set: { expiresAt: new Date(Date.now() - 1_000) } }
    ).exec();

    const response = await agent
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(401);
    expect(response.body.error.message).toContain("expired");
  });

  it("rejects pre-authentication token reuse after a failed ceremony", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    const cookies = passwordResponse.headers["set-cookie"] as unknown as string[];
    const preAuthCookie = cookies
      .find((cookie) => cookie.startsWith("medvault_preauth="))!
      .split(";")[0];

    const failed = await agent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({
        challengeId: new mongoose.Types.ObjectId().toString(),
        response: { id: "fake" }
      });
    expect(failed.status).toBe(401);

    // Replaying the same pre-authentication cookie must fail even though the
    // cookie value was never rotated.
    const replay = await request(app)
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN)
      .set("Cookie", preAuthCookie);
    expect(replay.status).toBe(401);
  });

  it("rejects challenge replay across login transactions", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const agent = request.agent(app);
    await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    const optionsResponse = await agent
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);

    const credential = await WebAuthnCredentialModel.findOne({
      userId: doctor._id,
      status: "active"
    }).exec();
    const response = buildAuthenticationResponse({
      credentialId: credential!.credentialId,
      challenge: optionsResponse.body.options.challenge,
      counter: credential!.counter + 1
    });

    const first = await agent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({ challengeId: optionsResponse.body.challengeId, response });
    expect(first.status).toBe(200);

    // Start a brand-new login and replay the first challenge with the new
    // pre-authentication transaction. The challenge belongs to the old
    // transaction, so it must not verify.
    const secondAgent = request.agent(app);
    await passwordLogin(secondAgent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });

    const replay = await secondAgent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({ challengeId: optionsResponse.body.challengeId, response });

    expect(replay.status).toBe(401);
    expect((await secondAgent.get("/api/auth/me")).status).toBe(401);
  });

  it("never accepts a credential belonging to a different role", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    await login("doctor", doctor.email);

    const admin = await createUser("admin", "Admin Role Test");
    await ensureCredentialForUser(admin._id);

    const adminAgent = request.agent(app);
    const passwordResponse = await passwordLogin(adminAgent, {
      role: "admin",
      email: admin.email,
      password: PASSWORD
    });
    expect(passwordResponse.status).toBe(200);
    expect(passwordResponse.body.enrollmentRequired).toBe(false);

    const optionsResponse = await adminAgent
      .post("/api/webauthn/passkey/options")
      .set("Origin", ORIGIN);
    expect(optionsResponse.status).toBe(200);

    const doctorCredential = await WebAuthnCredentialModel.findOne({
      userId: doctor._id,
      status: "active"
    }).exec();
    const allowedIds = (
      optionsResponse.body.options.allowCredentials as { id: string }[]
    ).map((entry) => entry.id);
    expect(allowedIds).not.toContain(doctorCredential!.credentialId);

    const response = buildAuthenticationResponse({
      credentialId: doctorCredential!.credentialId,
      challenge: optionsResponse.body.options.challenge,
      counter: 1
    });
    const verifyResponse = await adminAgent
      .post("/api/webauthn/passkey/verify")
      .set("Origin", ORIGIN)
      .send({ challengeId: optionsResponse.body.challengeId, response });

    expect(verifyResponse.status).toBe(401);
    expect((await adminAgent.get("/api/auth/me")).status).toBe(401);
  });

  it("requires a full password and passkey login after logout", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const agent = request.agent(app);
    await loginAccount(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    expect((await agent.get("/api/auth/me")).status).toBe(200);

    const logout = await agent.post("/api/auth/logout").set("Origin", ORIGIN);
    expect(logout.status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);

    // Password alone is still not enough after logout.
    const passwordResponse = await passwordLogin(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    expect(passwordResponse.status).toBe(200);
    expect(passwordResponse.body.stage).toBe("passkey_required");
    expect((await agent.get("/api/auth/me")).status).toBe(401);

    await loginAccount(agent, {
      role: "doctor",
      email: doctor.email,
      password: PASSWORD
    });
    expect((await agent.get("/api/auth/me")).status).toBe(200);
  });
});
