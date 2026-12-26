import { useQuery } from "@tanstack/react-query";
import { Lock, Settings } from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  PageHeader,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import PasskeyManager from "../../components/PasskeyManager";
import { errorMessage } from "../../utils/format";

export default function AdminSettingsPage() {
  const settings = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: adminApi.settings
  });

  if (settings.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Settings" />
        <Alert>{errorMessage(settings.error)}</Alert>
      </div>
    );
  }

  if (settings.isLoading || !settings.data) {
    return <Spinner label="Loading platform settings…" />;
  }

  const data = settings.data.settings;

  const rows: Array<[string, string]> = [
    ["Application", data.application],
    ["Session duration", `${data.sessionHours} hours`],
    ["Temporary access grant", `${data.accessGrantMinutes} minutes`],
    ["Maximum upload size", `${data.maxUploadMb} MB`],
    ["QR access policy", data.qrPolicy],
    ["QR token expiry", data.qrTokenExpiry]
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        description="Read-only platform configuration. Secrets are never exposed through the API."
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-cyan-700" />
            <h2 className="text-sm font-semibold text-navy-900">
              Platform configuration
            </h2>
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            {rows.map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between rounded-lg bg-navy-50 px-3 py-2"
              >
                <dt className="text-navy-500">{label}</dt>
                <dd className="font-semibold capitalize text-navy-800">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="h-fit">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-navy-900">
              Secret handling
            </h2>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Badge tone={data.secretsExposed ? "rose" : "green"}>
              {data.secretsExposed ? "Secrets exposed" : "No secrets exposed"}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-navy-600">
            Database credentials, JWT signing keys, and storage paths are never
            returned by this endpoint. Change them through the server
            environment, not the interface.
          </p>
        </Card>
      </div>

      <PasskeyManager />
    </div>
  );
}
