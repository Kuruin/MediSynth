"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ErrorText, inputClass } from "@/components/form";
import { FINDING_FIELD_LABELS } from "@/components/record/timeline";
import { shownValue } from "@/lib/findings";
import {
  type ApiClient,
  correctFinding,
  deleteFinding,
  type FindingCorrection,
  type FindingField,
  type TimelineData,
  type TimelineFinding,
} from "@/lib/api/client";

/*
 * The Patient's own controls under a Finding on their Timeline: correct it
 * (the printed value is kept and shown beside the correction) or delete it.
 * Both update the cached Timeline in place rather than reloading it, so a
 * correction doesn't log another record view.
 */

const FIELDS: Record<TimelineFinding["kind"], FindingField[]> = {
  test: ["test_as_printed", "value_as_printed", "unit", "range_as_printed"],
  medication: [
    "name_as_printed",
    "dose",
    "frequency",
    "duration",
    "instructions",
  ],
};

const smallButton =
  "inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-soft focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:opacity-60";
const primaryButton =
  "inline-flex min-h-11 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ink/90 focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:opacity-60";

function mapFindings(
  data: TimelineData | undefined,
  change: (findings: TimelineFinding[]) => TimelineFinding[],
): TimelineData | undefined {
  if (!data) return data;
  return {
    reports: data.reports.map((r) => ({ ...r, findings: change(r.findings) })),
  };
}

export function FindingActions({
  api,
  finding,
  queryKey,
}: {
  api: ApiClient;
  finding: TimelineFinding;
  /** The cached Timeline this Finding is shown from. */
  queryKey: readonly unknown[];
}) {
  const [mode, setMode] = useState<"idle" | "correct" | "delete">("idle");
  const queryClient = useQueryClient();
  const name = shownValue(
    finding,
    finding.kind === "test" ? "test_as_printed" : "name_as_printed",
  );

  const correct = useMutation({
    mutationFn: (body: FindingCorrection) =>
      correctFinding(api, finding.id, body),
    onSuccess: (updated) => {
      queryClient.setQueryData<TimelineData>(queryKey, (data) =>
        mapFindings(data, (fs) =>
          fs.map((f) => (f.id === updated.id ? updated : f)),
        ),
      );
      setMode("idle");
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteFinding(api, finding.id),
    onSuccess: () => {
      queryClient.setQueryData<TimelineData>(queryKey, (data) =>
        mapFindings(data, (fs) => fs.filter((f) => f.id !== finding.id)),
      );
    },
  });

  if (mode === "correct") {
    return (
      <CorrectionForm
        finding={finding}
        saving={correct.isPending}
        error={
          correct.error
            ? "We couldn't save your correction. Try again in a moment."
            : null
        }
        onSave={(body) => correct.mutate(body)}
        onCancel={() => {
          correct.reset();
          setMode("idle");
        }}
      />
    );
  }

  if (mode === "delete") {
    return (
      <div className="mt-2 flex flex-col gap-2 rounded-xl bg-surface-soft p-3">
        <p className="text-sm text-ink">
          Delete {name}? It disappears from your Timeline and from every Doctor
          or link you share it with.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButton}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? "Deleting…" : "Yes, delete"}
          </button>
          <button
            type="button"
            className={smallButton}
            disabled={remove.isPending}
            onClick={() => {
              remove.reset();
              setMode("idle");
            }}
          >
            Keep it
          </button>
        </div>
        <ErrorText
          error={
            remove.error
              ? "We couldn't delete it. Try again in a moment."
              : null
          }
        />
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        className={smallButton}
        aria-label={`Correct ${name}`}
        onClick={() => setMode("correct")}
      >
        Correct
      </button>
      <button
        type="button"
        className={smallButton}
        aria-label={`Delete ${name}`}
        onClick={() => setMode("delete")}
      >
        Delete
      </button>
    </div>
  );
}

function CorrectionForm({
  finding,
  saving,
  error,
  onSave,
  onCancel,
}: {
  finding: TimelineFinding;
  saving: boolean;
  error: string | null;
  onSave: (body: FindingCorrection) => void;
  onCancel: () => void;
}) {
  const fields = FIELDS[finding.kind];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f, shownValue(finding, f) ?? ""])),
  );
  const [unchanged, setUnchanged] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const body: FindingCorrection = {};
    for (const field of fields) {
      const value = values[field]!.trim();
      if (value && value !== (shownValue(finding, field) ?? "")) {
        body[field] = value;
      }
    }
    if (Object.keys(body).length === 0) {
      setUnchanged(true);
      return;
    }
    setUnchanged(false);
    onSave(body);
  }

  return (
    <form
      onSubmit={submit}
      className="mt-2 flex flex-col gap-3 rounded-xl bg-surface-soft p-3"
    >
      <p className="text-sm text-ink-body">
        Fix what was read wrong. The value printed on the report is kept and
        shown next to your correction.
      </p>
      {fields.map((field) => (
        <label
          key={field}
          className="flex flex-col gap-1 text-sm font-medium text-ink"
        >
          {FINDING_FIELD_LABELS[field]}
          <input
            className={inputClass}
            value={values[field]}
            maxLength={500}
            onChange={(e) =>
              setValues((v) => ({ ...v, [field]: e.target.value }))
            }
          />
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryButton} disabled={saving}>
          {saving ? "Saving…" : "Save correction"}
        </button>
        <button
          type="button"
          className={smallButton}
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
      <ErrorText
        error={unchanged ? "Change a value to save a correction." : error}
      />
    </form>
  );
}
