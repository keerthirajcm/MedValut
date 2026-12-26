import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, ShieldCheck, UserRound } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  PatientAvatar,
  Select,
  Spinner,
  Textarea
} from "../../components/ui";
import {
  patientPortalApi,
  type PatientSelfProfileInput
} from "../../services/api";
import type { BloodGroup } from "../../types/api";
import { errorMessage, formatDate } from "../../utils/format";

const BLOOD_GROUPS: BloodGroup[] = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-"
];

interface FormState {
  fullName: string;
  dateOfBirth: string;
  sex: "" | "male" | "female" | "other";
  bloodGroup: "" | BloodGroup;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  allergies: string;
}

const EMPTY_FORM: FormState = {
  fullName: "",
  dateOfBirth: "",
  sex: "",
  bloodGroup: "",
  phone: "",
  address: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  allergies: ""
};

export default function PatientProfilePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["patient-portal", "me"],
    queryFn: patientPortalApi.me
  });
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!profile.data) {
      return;
    }

    const patient = profile.data.patient;
    setForm({
      fullName: patient.fullName,
      dateOfBirth: patient.dateOfBirth
        ? patient.dateOfBirth.slice(0, 10)
        : "",
      sex: patient.sex ?? "",
      bloodGroup: patient.bloodGroup ?? "",
      phone: patient.phone ?? "",
      address: patient.address ?? "",
      emergencyContactName: patient.emergencyContactName ?? "",
      emergencyContactPhone: patient.emergencyContactPhone ?? "",
      allergies: patient.allergies.join(", ")
    });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: (input: PatientSelfProfileInput) =>
      patientPortalApi.updateProfile(input),
    onSuccess: () => {
      setNotice("Your profile has been updated.");
      void queryClient.invalidateQueries({ queryKey: ["patient-portal", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    }
  });

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setNotice(null);
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    save.mutate({
      fullName: form.fullName.trim(),
      dateOfBirth: form.dateOfBirth || undefined,
      sex: form.sex || undefined,
      bloodGroup: form.bloodGroup || undefined,
      phone: form.phone.trim() || undefined,
      address: form.address.trim() || undefined,
      emergencyContactName: form.emergencyContactName.trim() || undefined,
      emergencyContactPhone: form.emergencyContactPhone.trim() || undefined,
      allergies: form.allergies
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    });
  };

  if (profile.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Patient portal" title="My profile" />
        <Alert>{errorMessage(profile.error)}</Alert>
      </div>
    );
  }

  if (profile.isLoading || !profile.data) {
    return <Spinner label="Loading your profile…" />;
  }

  const patient = profile.data.patient;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="My profile"
        description="Keep your contact and clinical details current for your care team."
      />

      <div className="grid gap-4 lg:grid-cols-[0.34fr_0.66fr]">
        <Card>
          <div className="flex items-center gap-3">
            <PatientAvatar name={patient.fullName} size="lg" />
            <div>
              <p className="text-sm font-semibold text-navy-900">
                {patient.fullName}
              </p>
              <p className="text-xs text-navy-500">{patient.patientCode}</p>
            </div>
          </div>
          <dl className="mt-4 space-y-2 text-xs">
            {[
              ["Email", patient.email ?? "—"],
              ["Registered", formatDate(patient.createdAt)],
              ["Status", patient.status]
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between rounded-lg bg-navy-50 px-3 py-2"
              >
                <dt className="capitalize text-navy-400">{label}</dt>
                <dd className="font-medium capitalize text-navy-800">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 flex items-start gap-1.5 rounded-lg bg-cyan-50/70 px-3 py-2 text-[11px] text-cyan-900">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Your email address is your sign-in identity and cannot be changed
            here.
          </p>
        </Card>

        <Card>
          <form className="space-y-4" onSubmit={submit}>
            <div className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-cyan-700" />
              <h2 className="text-sm font-semibold text-navy-900">
                Personal details
              </h2>
            </div>

            {notice ? <Alert tone="green">{notice}</Alert> : null}
            {save.isError ? <Alert>{errorMessage(save.error)}</Alert> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required>
                <Input
                  required
                  value={form.fullName}
                  onChange={(event) => setField("fullName", event.target.value)}
                />
              </Field>
              <Field label="Date of birth">
                <Input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(event) =>
                    setField("dateOfBirth", event.target.value)
                  }
                />
              </Field>
              <Field label="Sex">
                <Select
                  value={form.sex}
                  onChange={(event) =>
                    setField("sex", event.target.value as FormState["sex"])
                  }
                >
                  <option value="">Not specified</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </Select>
              </Field>
              <Field label="Blood group">
                <Select
                  value={form.bloodGroup}
                  onChange={(event) =>
                    setField(
                      "bloodGroup",
                      event.target.value as FormState["bloodGroup"]
                    )
                  }
                >
                  <option value="">Not specified</option>
                  {BLOOD_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Mobile">
                <Input
                  value={form.phone}
                  onChange={(event) => setField("phone", event.target.value)}
                />
              </Field>
              <Field label="Emergency contact">
                <Input
                  value={form.emergencyContactName}
                  onChange={(event) =>
                    setField("emergencyContactName", event.target.value)
                  }
                />
              </Field>
              <Field label="Emergency contact phone">
                <Input
                  value={form.emergencyContactPhone}
                  onChange={(event) =>
                    setField("emergencyContactPhone", event.target.value)
                  }
                />
              </Field>
              <Field label="Allergies" hint="Separate multiple allergies with commas.">
                <Input
                  value={form.allergies}
                  onChange={(event) => setField("allergies", event.target.value)}
                />
              </Field>
            </div>

            <Field label="Address">
              <Textarea
                value={form.address}
                onChange={(event) => setField("address", event.target.value)}
              />
            </Field>

            <div className="flex justify-end">
              <Button type="submit" loading={save.isPending}>
                <Save className="h-4 w-4" />
                Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
