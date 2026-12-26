import { Link } from "react-router-dom";
import { FileText, Lock, PenLine } from "lucide-react";
import type { MedicalRecord } from "../types/api";
import { formatDate } from "../utils/format";
import { resolveRef } from "../utils/refs";
import { Badge, PatientAvatar } from "./ui";

export function RecordStatusBadge({ status }: { status: MedicalRecord["status"] }) {
  return status === "finalized" ? (
    <Badge tone="green">
      <Lock className="h-3 w-3" />
      Finalized
    </Badge>
  ) : (
    <Badge tone="amber">
      <PenLine className="h-3 w-3" />
      Draft
    </Badge>
  );
}

export function RecordRow({
  record,
  href,
  showPatient = false
}: {
  record: MedicalRecord;
  href: string;
  showPatient?: boolean;
}) {
  const patient = resolveRef(record.patientId);
  const doctor = resolveRef(record.doctorId);

  return (
    <Link
      to={href}
      className="group flex items-center gap-4 rounded-xl border border-navy-900/8 bg-white px-4 py-3.5 transition hover:border-cyan-600/30 hover:bg-cyan-50/30"
    >
      {showPatient && patient ? (
        <PatientAvatar name={patient.fullName} size="sm" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy-50 text-navy-500">
          <FileText className="h-4 w-4" />
        </span>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-navy-900">
            {showPatient && patient ? patient.fullName : record.diagnosis}
          </p>
          <RecordStatusBadge status={record.status} />
        </div>
        <p className="mt-0.5 truncate text-xs text-navy-500">
          {showPatient && patient
            ? `${patient.patientCode} · ${record.diagnosis}`
            : `Seen ${formatDate(record.encounterDate)}${
                doctor ? ` · ${doctor.fullName}` : ""
              }`}
        </p>
      </div>

      <div className="hidden shrink-0 text-right sm:block">
        <p className="text-xs font-medium text-navy-700">
          {formatDate(record.finalizedAt ?? record.encounterDate)}
        </p>
        <p className="text-[10px] uppercase tracking-wide text-navy-400">
          {record.status === "finalized" ? "Sealed" : "Updated"}
        </p>
      </div>

      <span className="text-navy-300 transition group-hover:translate-x-0.5 group-hover:text-cyan-600">
        →
      </span>
    </Link>
  );
}
