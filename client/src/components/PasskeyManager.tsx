import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  startRegistration,
  type RegistrationResponseJSON
} from "@simplewebauthn/browser";
import { Fingerprint, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Card, Spinner } from "./ui";
import { webauthnApi } from "../services/api";
import { errorMessage, formatDateTime } from "../utils/format";

function passkeysSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator.credentials?.create === "function"
  );
}

function passkeyErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "Passkey setup was cancelled or timed out, or this device does not allow passkeys.";
    }

    if (error.name === "InvalidStateError") {
      return "This passkey is already registered on this device.";
    }

    if (error.name === "SecurityError") {
      return "Passkeys require a secure origin (HTTPS or localhost).";
    }
  }

  return errorMessage(error);
}

/**
 * Device and credential management for WebAuthn passkeys. Only public-key
 * credential metadata is displayed. No biometric data ever reaches the server.
 */
export default function PasskeyManager() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supported = passkeysSupported();

  const credentials = useQuery({
    queryKey: ["webauthn", "credentials"],
    queryFn: webauthnApi.credentials
  });

  const enroll = useMutation({
    mutationFn: async () => {
      const { options } = await webauthnApi.registerOptions();
      const response = (await startRegistration({
        optionsJSON: options
      })) as RegistrationResponseJSON;
      const friendlyName =
        window.prompt(
          "Name this device (optional, e.g. Office laptop)",
          ""
        ) ?? undefined;

      return webauthnApi.registerVerify({ response, friendlyName });
    },
    onSuccess: () => {
      setError(null);
      setNotice("Passkey enrolled. It is now required after your password at sign-in.");
      void queryClient.invalidateQueries({
        queryKey: ["webauthn", "credentials"]
      });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(passkeyErrorMessage(mutationError));
    }
  });

  const revoke = useMutation({
    mutationFn: (id: string) => webauthnApi.revoke(id),
    onSuccess: () => {
      setError(null);
      setNotice("Passkey revoked.");
      void queryClient.invalidateQueries({
        queryKey: ["webauthn", "credentials"]
      });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(passkeyErrorMessage(mutationError));
    }
  });

  const items = credentials.data?.credentials ?? [];

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
            <Fingerprint className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-navy-900">
              Passkeys and biometric sign-in
            </h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-navy-500">
              Staff sign-in requires your password followed by one of these
              passkeys. Use your device unlock (fingerprint, face, or PIN) for
              the second step. Your biometric data never leaves your device;
              only a public key and device metadata are stored.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          onClick={() => enroll.mutate()}
          loading={enroll.isPending}
          disabled={!supported}
        >
          <Plus className="h-4 w-4" />
          Add passkey
        </Button>
      </div>

      {!supported ? (
        <div className="mt-4">
          <Alert tone="amber">
            This browser or device does not support passkeys, or the page is not
            on a secure origin. Password sign-in remains available.
          </Alert>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-4">
          <Alert tone="green">{notice}</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {credentials.isError ? (
        <div className="mt-4">
          <Alert>{errorMessage(credentials.error)}</Alert>
        </div>
      ) : null}

      {credentials.isLoading ? (
        <Spinner label="Loading passkeys…" />
      ) : items.length > 0 ? (
        <ul className="mt-4 divide-y divide-navy-900/5">
          {items.map((credential) => (
            <li
              key={credential.id}
              className="flex flex-wrap items-center gap-3 py-3"
            >
              <span className="grid h-9 w-9 place-items-center rounded-full bg-navy-50 text-navy-500">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-navy-900">
                    {credential.friendlyName ?? "Passkey"}
                  </p>
                  <Badge tone={credential.backedUp ? "cyan" : "slate"}>
                    {credential.backedUp ? "Synced" : "This device only"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-navy-400">
                  Added {formatDateTime(credential.createdAt)}
                  {credential.lastUsedAt
                    ? ` · Last used ${formatDateTime(credential.lastUsedAt)}`
                    : " · Not used yet"}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={revoke.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Revoke this passkey? That device will no longer be able to sign in with it."
                    )
                  ) {
                    revoke.mutate(credential.id);
                  }
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-navy-500">
          No passkeys registered yet. A passkey is required for staff sign-in.
          Add one from this page after signing in, or enrol one during the login
          migration flow.
        </p>
      )}

      <p className="mt-4 rounded-xl bg-navy-50 px-3.5 py-3 text-[11px] leading-relaxed text-navy-500">
        Passkeys use your device&apos;s built-in authenticator (such as Windows Hello,
        Touch ID, Face ID, Android biometrics, or a device PIN). Biometric
        verification happens on your device; MedVault never receives or stores
        biometric data. Not every device supports every method. If you lose your
        only passkey, contact the operator for the account recovery procedure.
      </p>
    </Card>
  );
}
