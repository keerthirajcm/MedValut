import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Field, Input, Modal, Select, Textarea } from "../../../components/ui";
import { patientApi } from "../../../services/api";
import type { BloodGroup, Patient } from "../../../types/api";
import { errorMessage } from "../../../utils/format";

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

export default function EditPatientDialog({
  open,
  onClose,
  patient,
  onUpdated
}: {
  open: boolean;
  onClose: () => void;
  patient: Patient;
  onUpdated: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    fullName: patient.fullName,
    dateOfBirth: patient.dateOfBirth?.slice(0, 10) ?? "",
    sex: patient.sex ?? "female",
    bloodGroup: patient.bloodGroup ?? "O+",
    phone: patient.phone ?? "",
    email: patient.email ?? "",
    address: patient.address ?? "",
    emergencyContactName: patient.emergencyContactName ?? "",
    emergencyContactPhone: patient.emergencyContactPhone ?? "",
    allergies: patient.allergies.join(", ")
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setForm({
      fullName: patient.fullName,
      dateOfBirth: patient.dateOfBirth?.slice(0, 10) ?? "",
      sex: patient.sex ?? "female",
      bloodGroup: patient.bloodGroup ?? "O+",
      phone: patient.phone ?? "",
      email: patient.email ?? "",
      address: patient.address ?? "",
      emergencyContactName: patient.emergencyContactName ?? "",
      emergencyContactPhone: patient.emergencyContactPhone ?? "",
      allergies: patient.allergies.join(", ")
    });
    setPhoto(null);
    setError(null);
  }, [open, patient]);

  const update = useMutation({
    mutationFn: () =>
      patientApi.update(patient.id, {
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
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["patient", patient.id]
      });
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      onUpdated();
      onClose();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit patient details"
      description="Changes are audited. Clinical records are never modified here."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => update.mutate()} loading={update.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required className="sm:col-span-2">
          <Input
            value={form.fullName}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                fullName: event.target.value
              }))
            }
          />
        </Field>
        <Field label="Date of birth" required>
          <Input
            type="date"
            value={form.dateOfBirth}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                dateOfBirth: event.target.value
              }))
            }
          />
        </Field>
        <Field label="Sex" required>
          <Select
            value={form.sex}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                sex: event.target.value as NonNullable<Patient["sex"]>
              }))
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
              setForm((current) => ({
                ...current,
                bloodGroup: event.target.value as BloodGroup
              }))
            }
          >
            {BLOOD_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Phone">
          <Input
            value={form.phone}
            onChange={(event) =>
              setForm((current) => ({ ...current, phone: event.target.value }))
            }
          />
        </Field>
        <Field label="Email">
          <Input
            type="email"
            value={form.email}
            onChange={(event) =>
              setForm((current) => ({ ...current, email: event.target.value }))
            }
          />
        </Field>
        <Field label="Allergies" hint="Comma-separated">
          <Input
            value={form.allergies}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                allergies: event.target.value
              }))
            }
          />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Textarea
            value={form.address}
            onChange={(event) =>
              setForm((current) => ({ ...current, address: event.target.value }))
            }
            className="min-h-20"
          />
        </Field>
        <Field label="Emergency contact name">
          <Input
            value={form.emergencyContactName}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                emergencyContactName: event.target.value
              }))
            }
          />
        </Field>
        <Field label="Emergency contact phone">
          <Input
            value={form.emergencyContactPhone}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                emergencyContactPhone: event.target.value
              }))
            }
          />
        </Field>
        <Field label="Replace photo" className="sm:col-span-2">
          <Input
            type="file"
            accept="image/jpeg,image/png"
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
        </Field>
        {error ? (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
