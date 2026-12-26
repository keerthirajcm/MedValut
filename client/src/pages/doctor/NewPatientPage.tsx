import { useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ImagePlus,
  QrCode,
  RotateCcw,
  ShieldCheck
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  PatientAvatar,
  Select,
  Textarea
} from "../../components/ui";
import { patientApi, type PatientInput } from "../../services/api";
import type { BloodGroup, CreatePatientResponse } from "../../types/api";
import { ageFromDate, errorMessage, formatDate } from "../../utils/format";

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

const initialForm = {
  fullName: "",
  dateOfBirth: "",
  sex: "female" as PatientInput["sex"],
  bloodGroup: "O+" as BloodGroup,
  phone: "",
  email: "",
  address: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  allergies: ""
};

export default function NewPatientPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initialForm);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatePatientResponse | null>(null);

  const setField = <K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K]
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const create = useMutation({
    mutationFn: patientApi.create,
    onSuccess: (result) => {
      setCreated(result);
      setForm(initialForm);
      setPhoto(null);
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const onPhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPhoto(event.target.files?.[0] ?? null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    create.mutate({
      fullName: form.fullName.trim(),
      dateOfBirth: form.dateOfBirth,
      sex: form.sex,
      bloodGroup: form.bloodGroup,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      address: form.address.trim() || undefined,
      emergencyContactName: form.emergencyContactName.trim() || undefined,
      emergencyContactPhone: form.emergencyContactPhone.trim() || undefined,
      allergies: form.allergies
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      photo
    });
  };

  if (created) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Registration complete"
          title="Patient identity issued"
          description="The medical ID and QR card are active immediately. The raw QR token is never stored — only its hash."
        />

        <div className="grid gap-4 lg:grid-cols-[1fr_0.8fr]">
          <Card>
            <div className="flex items-start gap-4">
              <PatientAvatar name={created.patient.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-navy-950">
                    {created.patient.fullName}
                  </h2>
                  <Badge tone="green">
                    <CheckCircle2 className="h-3 w-3" />
                    Active
                  </Badge>
                </div>
                <p className="mt-0.5 text-sm font-medium text-navy-500">
                  {created.patient.patientCode}
                </p>

                <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  {[
                    ["Date of birth", formatDate(created.patient.dateOfBirth)],
                    [
                      "Age",
                      ageFromDate(created.patient.dateOfBirth) !== null
                        ? `${ageFromDate(created.patient.dateOfBirth)} years`
                        : "—"
                    ],
                    ["Blood group", created.patient.bloodGroup],
                    ["Sex", created.patient.sex],
                    ["Phone", created.patient.phone ?? "—"],
                    ["Email", created.patient.email ?? "—"]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-navy-50 px-3 py-2">
                      <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                        {label}
                      </dt>
                      <dd className="mt-0.5 truncate font-medium capitalize text-navy-800">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to={`/app/patients/${created.patient.id}`}>
                    <Button size="sm">
                      Open patient file
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setCreated(null)}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Register another
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
              <QrCode className="h-3.5 w-3.5" />
              MedVault identity card
            </span>
            <img
              src={created.qrImage}
              alt={`QR code for ${created.patient.fullName}`}
              className="mt-4 w-48 rounded-xl border border-navy-900/10 bg-white p-2"
            />
            <p className="mt-3 text-sm font-semibold text-navy-900">
              {created.patient.fullName}
            </p>
            <p className="text-xs text-navy-500">{created.patient.patientCode}</p>
            <a
              href={created.qrImage}
              download={`${created.patient.patientCode}-qr.png`}
              className="mt-4 w-full"
            >
              <Button variant="secondary" size="sm" className="w-full">
                Download QR image
              </Button>
            </a>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-navy-400">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-600" />
              {created.accessExpiresAt
                ? `Access grant active until ${new Date(
                    created.accessExpiresAt
                  ).toLocaleTimeString()}`
                : "Existing treatment relationship still applies."}
            </p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient registry"
        title="Register a patient"
        description="Required fields create the permanent medical ID. You can complete the rest during the visit."
      />

      <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold text-navy-900">
              Identity
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required className="sm:col-span-2">
                <Input
                  value={form.fullName}
                  onChange={(event) => setField("fullName", event.target.value)}
                  placeholder="e.g. Ananya Mehta"
                  required
                />
              </Field>

              <Field label="Date of birth" required>
                <Input
                  type="date"
                  value={form.dateOfBirth}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(event) =>
                    setField("dateOfBirth", event.target.value)
                  }
                  required
                />
              </Field>

              <Field label="Sex" required>
                <Select
                  value={form.sex}
                  onChange={(event) =>
                    setField("sex", event.target.value as PatientInput["sex"])
                  }
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </Select>
              </Field>

              <Field label="Blood group" required>
                <Select
                  value={form.bloodGroup}
                  onChange={(event) =>
                    setField("bloodGroup", event.target.value as BloodGroup)
                  }
                >
                  {BLOOD_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Known allergies" hint="Comma-separated, optional">
                <Input
                  value={form.allergies}
                  onChange={(event) =>
                    setField("allergies", event.target.value)
                  }
                  placeholder="Penicillin, latex"
                />
              </Field>
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold text-navy-900">Contact</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(event) => setField("phone", event.target.value)}
                  placeholder="+91 98765 43210"
                />
              </Field>
              <Field label="Email">
                <Input
                  type="email"
                  value={form.email}
                  onChange={(event) => setField("email", event.target.value)}
                  placeholder="patient@example.com"
                />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <Textarea
                  value={form.address}
                  onChange={(event) => setField("address", event.target.value)}
                  placeholder="Street, city, postal code"
                  className="min-h-20"
                />
              </Field>
              <Field label="Emergency contact name">
                <Input
                  value={form.emergencyContactName}
                  onChange={(event) =>
                    setField("emergencyContactName", event.target.value)
                  }
                  placeholder="Family member or guardian"
                />
              </Field>
              <Field label="Emergency contact phone">
                <Input
                  value={form.emergencyContactPhone}
                  onChange={(event) =>
                    setField("emergencyContactPhone", event.target.value)
                  }
                  placeholder="+91 98765 43210"
                />
              </Field>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold text-navy-900">
              Patient photo
            </h2>
            <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-navy-900/20 bg-navy-50/50 px-4 py-8 text-center transition hover:border-cyan-600/40 hover:bg-cyan-50/30">
              <ImagePlus className="h-6 w-6 text-navy-400" />
              <span className="mt-2 text-sm font-medium text-navy-700">
                {photo ? photo.name : "Choose an image"}
              </span>
              <span className="mt-1 text-xs text-navy-400">
                JPEG or PNG, up to 10 MB
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                onChange={onPhotoChange}
              />
            </label>
            {photo ? (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="mt-2 text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                Remove photo
              </button>
            ) : null}
          </Card>

          <Card>
            <h2 className="text-sm font-semibold text-navy-900">
              What happens next
            </h2>
            <ol className="mt-3 space-y-3 text-sm text-navy-600">
              {[
                "A permanent medical ID is generated.",
                "A QR card is issued; only its hash is stored.",
                "You receive a 30-minute access grant automatically."
              ].map((item, index) => (
                <li key={item} className="flex gap-2.5">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-cyan-50 text-[10px] font-bold text-cyan-700">
                    {index + 1}
                  </span>
                  {item}
                </li>
              ))}
            </ol>
          </Card>

          {error ? <Alert>{error}</Alert> : null}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={create.isPending}
          >
            {create.isPending ? "Issuing identity…" : "Register & issue QR card"}
          </Button>
        </div>
      </form>
    </div>
  );
}
