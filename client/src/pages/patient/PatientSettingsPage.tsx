import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, ShieldCheck } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  PageHeader
} from "../../components/ui";
import { patientPortalApi } from "../../services/api";
import { errorMessage } from "../../utils/format";

export default function PatientSettingsPage() {
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  const [notice, setNotice] = useState<string | null>(null);

  const changePassword = useMutation({
    mutationFn: patientPortalApi.changePassword,
    onSuccess: () => {
      setNotice("Password updated. Other sessions have been signed out.");
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    }
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    changePassword.mutate(form);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Settings"
        description="Manage the security of your MedVault account."
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <form className="space-y-4" onSubmit={submit}>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-cyan-700" />
              <h2 className="text-sm font-semibold text-navy-900">
                Change password
              </h2>
            </div>

            {notice ? <Alert tone="green">{notice}</Alert> : null}
            {changePassword.isError ? (
              <Alert>{errorMessage(changePassword.error)}</Alert>
            ) : null}

            <Field label="Current password" required>
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={form.currentPassword}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    currentPassword: event.target.value
                  }))
                }
              />
            </Field>
            <Field label="New password" required>
              <Input
                type="password"
                autoComplete="new-password"
                required
                value={form.newPassword}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    newPassword: event.target.value
                  }))
                }
              />
            </Field>
            <Field label="Confirm new password" required>
              <Input
                type="password"
                autoComplete="new-password"
                required
                value={form.confirmPassword}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    confirmPassword: event.target.value
                  }))
                }
              />
            </Field>

            <div className="flex justify-end">
              <Button type="submit" loading={changePassword.isPending}>
                Update password
              </Button>
            </div>
          </form>
        </Card>

        <Card className="h-fit">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-navy-900">
              Account protection
            </h2>
          </div>
          <ul className="mt-3 space-y-2 text-sm text-navy-600">
            <li>Passwords are hashed with bcrypt and never stored in plain text.</li>
            <li>Session cookies are httpOnly and invalidated after a password change.</li>
            <li>All access to your records is written to an append-only audit trail.</li>
            <li>Login attempts are rate-limited server-side.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
