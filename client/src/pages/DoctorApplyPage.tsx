import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Card, Field, Input, PageHeader, Select } from "../components/ui";
import { authApi } from "../services/api";
import { errorMessage } from "../utils/format";

const initial = {
  fullName: "", dateOfBirth: "", gender: "male", email: "", mobile: "", address: "", city: "", state: "", pinCode: "",
  medicalQualification: "", specialization: "", yearsOfExperience: "", medicalCouncilName: "", medicalRegistrationNumber: "", medicalRegistrationYear: "",
  hospitalName: "", workplaceAddress: "", declarationAccepted: false
};

type DocState = { profilePhoto?: File; medicalDegree?: File; medicalCouncilRegistration?: File; governmentId?: File; specializationCertificate?: File; postgraduateCertificate?: File; experienceCertificate?: File; hospitalAffiliationCertificate?: File; supportingDocuments?: File[]; };

export default function DoctorApplyPage() {
  const [form, setForm] = useState<any>(initial);
  const [docs, setDocs] = useState<DocState>({});
  const [result, setResult] = useState<any>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const set = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));

  const submit = useMutation({
    mutationFn: async () => {
      const required: Array<keyof DocState> = ["profilePhoto", "medicalDegree", "medicalCouncilRegistration", "governmentId"];
      for (const key of required) {
        if (!docs[key]) throw new Error(`Missing required document: ${String(key)}`);
      }
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.set(k, String(v)));
      (Object.entries(docs) as Array<[string, any]>).forEach(([k, v]) => {
        if (!v) return;
        if (Array.isArray(v)) v.forEach((f) => fd.append(k, f));
        else fd.set(k, v);
      });
      return authApi.registerDoctor(fd);
    },
    onSuccess: (data) => { setResult(data); setLocalError(null); },
    onError: (err) => setLocalError(errorMessage(err))
  });

  const canSubmit = useMemo(() => {
    return form.fullName && form.email && form.mobile && form.specialization && form.medicalRegistrationNumber && form.declarationAccepted;
  }, [form]);

  if (result) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card className="space-y-4">
          <PageHeader eyebrow="Doctor registration" title="Application submitted" description="Your application was saved. Verify your email using the link sent to you, then wait for admin review." />
          <Alert tone="green" title="Application reference">{result.application?.applicationRef}</Alert>
          <div className="text-sm text-slate-700 space-y-1">
            <p><span className="font-semibold">Status:</span> {result.application?.status}</p>
            <p><span className="font-semibold">Email verification:</span> {result.emailDelivery?.verificationEmailSent ? "Verification email sent" : "SMTP not configured; ask admin to verify delivery setup"}</p>
            <p><span className="font-semibold">Tracking URL:</span> <span className="break-all">{result.tracking?.trackingUrl}</span></p>
          </div>
          <Alert tone="cyan" title="Important">Doctor IDs are assigned only after admin approval. Do not use the application reference as a login ID.</Alert>
          <div className="flex gap-3">
            <Link to="/login" className="text-sm font-semibold text-brand-navy hover:text-brand-teal">Back to login</Link>
            <Link to={`/doctor-application/status?ref=${encodeURIComponent(result.application?.applicationRef || "")}&token=${encodeURIComponent(result.tracking?.trackingToken || "")}`} className="text-sm font-semibold text-brand-navy hover:text-brand-teal">Track application</Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <PageHeader eyebrow="Doctor access" title="Register as a Doctor" description="Submit your professional details and documents for admin verification. No doctor account or Doctor ID is created until approval." />
        <Link to="/login" className="text-sm font-semibold text-brand-navy hover:text-brand-teal">Back to login</Link>
      </div>
      {localError ? <Alert tone="rose" title="Could not submit application">{localError}</Alert> : null}
      <div className="grid gap-6">
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold text-brand-navy">Personal information</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Full name"><Input value={form.fullName} onChange={(e) => set("fullName", e.target.value)} required /></Field>
            <Field label="Date of birth"><Input type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} required /></Field>
            <Field label="Gender">
              <Select value={form.gender} onChange={(e) => set("gender", e.target.value)}>
                <option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Mobile number"><Input value={form.mobile} onChange={(e) => set("mobile", e.target.value)} required /></Field>
            <Field label="Email address"><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required /></Field>
            <Field label="PIN code"><Input value={form.pinCode} onChange={(e) => set("pinCode", e.target.value)} required /></Field>
            <Field label="Address"><Input value={form.address} onChange={(e) => set("address", e.target.value)} required /></Field>
            <Field label="City"><Input value={form.city} onChange={(e) => set("city", e.target.value)} required /></Field>
            <Field label="State"><Input value={form.state} onChange={(e) => set("state", e.target.value)} required /></Field>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold text-brand-navy">Professional information</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Medical qualification"><Input value={form.medicalQualification} onChange={(e) => set("medicalQualification", e.target.value)} required /></Field>
            <Field label="Specialization"><Input value={form.specialization} onChange={(e) => set("specialization", e.target.value)} required /></Field>
            <Field label="Years of experience"><Input type="number" min="0" max="80" value={form.yearsOfExperience} onChange={(e) => set("yearsOfExperience", e.target.value)} required /></Field>
            <Field label="Medical council name"><Input value={form.medicalCouncilName} onChange={(e) => set("medicalCouncilName", e.target.value)} required /></Field>
            <Field label="Registration number"><Input value={form.medicalRegistrationNumber} onChange={(e) => set("medicalRegistrationNumber", e.target.value)} required /></Field>
            <Field label="Registration year"><Input type="number" min="1900" max="2100" value={form.medicalRegistrationYear} onChange={(e) => set("medicalRegistrationYear", e.target.value)} required /></Field>
            <Field label="Current hospital/clinic"><Input value={form.hospitalName} onChange={(e) => set("hospitalName", e.target.value)} required /></Field>
            <Field label="Workplace address"><Input value={form.workplaceAddress} onChange={(e) => set("workplaceAddress", e.target.value)} required /></Field>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold text-brand-navy">Documents (PDF/JPEG/PNG, max 10 MB each)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Profile photo (required)"><Input type="file" accept="image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, profilePhoto: e.target.files?.[0] }))} /></Field>
            <Field label="Medical degree certificate (required)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, medicalDegree: e.target.files?.[0] }))} /></Field>
            <Field label="Medical council registration certificate (required)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, medicalCouncilRegistration: e.target.files?.[0] }))} /></Field>
            <Field label="Government ID proof (required)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, governmentId: e.target.files?.[0] }))} /></Field>
            <Field label="Specialization certificate (optional)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, specializationCertificate: e.target.files?.[0] }))} /></Field>
            <Field label="Postgraduate certificate (optional)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, postgraduateCertificate: e.target.files?.[0] }))} /></Field>
            <Field label="Experience certificate (optional)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, experienceCertificate: e.target.files?.[0] }))} /></Field>
            <Field label="Hospital affiliation / clinic proof (optional)"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, hospitalAffiliationCertificate: e.target.files?.[0] }))} /></Field>
            <Field label="Supporting documents (optional, multiple)"><Input type="file" multiple accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDocs((p) => ({ ...p, supportingDocuments: Array.from(e.target.files || []) }))} /></Field>
          </div>
          <Alert tone="amber" title="Admin verification required">Uploaded documents are stored privately and reviewed by an administrator. They are never trusted automatically.</Alert>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold text-brand-navy">Declaration</h2>
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={form.declarationAccepted} onChange={(e) => set("declarationAccepted", e.target.checked)} />
            <span>I confirm that the information and documents I submitted are authentic and belong to me. I understand that false information may lead to rejection or account action.</span>
          </label>
          <div className="flex gap-3">
            <Button onClick={() => submit.mutate()} loading={submit.isPending} disabled={!canSubmit}>Submit for admin review</Button>
            <Link to="/login" className="inline-flex items-center text-sm font-semibold text-slate-600 hover:text-brand-navy">Cancel</Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
