"use client";

import { AppShell } from "@/components/patient/app-shell";
import { useParams } from "next/navigation";
import { PatientRecordScreen } from "@/components/doctor/patient-record";
import { api, supabase } from "@/lib/supabase";

export default function PatientRecordPage() {
  const { patientId } = useParams<{ patientId: string }>();
  return (
    <AppShell variant="doctor">
      <PatientRecordScreen
        auth={supabase.auth}
        api={api}
        patientId={patientId}
      />
    </AppShell>
  );
}
