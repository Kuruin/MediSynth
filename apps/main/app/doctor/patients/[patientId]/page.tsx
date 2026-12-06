"use client";

import { useParams } from "next/navigation";
import { PatientRecordScreen } from "@/components/doctor/patient-record";
import { api, supabase } from "@/lib/supabase";

export default function PatientRecordPage() {
  const { patientId } = useParams<{ patientId: string }>();
  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-4 py-8 sm:px-5 sm:py-12">
      <PatientRecordScreen
        auth={supabase.auth}
        api={api}
        patientId={patientId}
      />
    </main>
  );
}
