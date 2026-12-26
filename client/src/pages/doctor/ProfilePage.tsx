import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Save, ShieldCheck, Stethoscope } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  Spinner
} from "../../components/ui";
import { doctorApi } from "../../services/api";
import PasskeyManager from "../../components/PasskeyManager";
import { errorMessage } from "../../utils/format";

interface ProfileForm {
  fullName: string;
  specialization: string;
  phone: string;
}

export default function DoctorProfilePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["doctor", "profile"],
    queryFn: doctorApi.profile
  });

  const [form, setForm] = useState<ProfileForm>({
    fullName: "",
    specialization: "",
    phone: ""
  });
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!profile.data) {
      return;
    }

    setForm({
      fullName: profile.data.doctor.fullName,
      specialization: profile.data.doctor.specialization,
      phone: profile.data.doctor.phone ?? ""
    });
  }, [profile.data]);

  const saveProfile = useMutation({
    mutationFn: doctorApi.updateProfile,
    onSuccess: () => {
      setProfileNotice("Your professional profile has been updated.");
      void queryClient.invalidateQueries({ queryKey: ["doctor", "profile"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    }
  });

  const changePassword = useMutation({
    mutationFn: doctorApi.changePassword,
    onSuccess: () => {
      setPasswordNotice("Password updated. Other sessions have been signed out.");
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: ""
      });
    }
  });

  const submitProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileNotice(null);
    saveProfile.mutate({
      fullName: form.fullName.trim(),
      specialization: form.specialization.trim(),
      phone: form.phone.trim() || undefined
    });
  };

  const submitPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordNotice(null);
    changePassword.mutate(passwordForm);
  };

  if (profile.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Clinical workspace" title="Profile" />
        <Alert>{errorMessage(profile.error)}</Alert>
      </div>
    );
  }

  if (profile.isLoading || !profile.data) {
    return <Spinner label="Loading your profile…" />;
  }

  const doctor = profile.data.doctor;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Clinical workspace"
        title="Profile"
        description="Your professional details and account security."
      />

      <div className="grid gap-4 lg:grid-cols-[0.6fr_0.4fr]">
        <Card>
          <form className="space-y-4" onSubmit={submitProfile}>
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-cyan-700" />
              <h2 className="text-sm font-semibold text-navy-900">
                Professional details
              </h2>
            </div>

            {profileNotice ? <Alert tone="green">{profileNotice}</Alert> : null}
            {saveProfile.isError ? (
              <Alert>{errorMessage(saveProfile.error)}</Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required>
                <Input
                  required
                  value={form.fullName}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      fullName: event.target.value
                    }))
                  }
                />
              </Field>
              <Field label="Specialization" required>
                <Input
                  required
                  value={form.specialization}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      specialization: event.target.value
                    }))
                  }
                />
              </Field>
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      phone: event.target.value
                    }))
                  }
                />
              </Field>
              <Field label="Doctor ID" hint="Permanent sign-in identifier, assigned on approval.">
                <Input disabled value={doctor.doctorId ?? "—"} />
              </Field>
              <Field label="License number" hint="Managed by administration.">
                <Input disabled value={doctor.licenseNumber} />
              </Field>
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={saveProfile.isPending}>
                <Save className="h-4 w-4" />
                Save profile
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-navy-900">
                Account
              </h2>
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-navy-50 px-3 py-2">
                <dt className="text-navy-400">License</dt>
                <dd className="font-medium text-navy-800">
                  {doctor.licenseNumber}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-navy-50 px-3 py-2">
                <dt className="text-navy-400">Role</dt>
                <dd>
                  <Badge tone="cyan">Doctor</Badge>
                </dd>
              </div>
            </dl>
          </Card>

          <Card>
            <form className="space-y-3" onSubmit={submitPassword}>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-cyan-700" />
                <h2 className="text-sm font-semibold text-navy-900">
                  Change password
                </h2>
              </div>

              {passwordNotice ? (
                <Alert tone="green">{passwordNotice}</Alert>
              ) : null}
              {changePassword.isError ? (
                <Alert>{errorMessage(changePassword.error)}</Alert>
              ) : null}

              <Field label="Current password" required>
                <Input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={passwordForm.currentPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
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
                  value={passwordForm.newPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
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
                  value={passwordForm.confirmPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      confirmPassword: event.target.value
                    }))
                  }
                />
              </Field>

              <Button
                type="submit"
                size="sm"
                className="w-full"
                loading={changePassword.isPending}
              >
                Update password
              </Button>
            </form>
          </Card>

          <PasskeyManager />
        </div>
      </div>
    </div>
  );
}
