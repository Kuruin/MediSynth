"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Button } from "@/components/ui/button";
import { IconCheckCircle } from "@/components/ui/icons";
import {
  ErrorState,
  InlineError,
  Loading,
  Skeleton,
} from "@/components/ui/states";
import {
  type Condition,
  EmergencyCardBody,
  ENGLISH,
  FIELD_ORDER,
  type FieldName,
  type Language,
  REQUIRED_FIELDS,
} from "@/components/emergency/card";
import { useConsentGate } from "@/components/patient/consent";
import {
  activateEmergencyCard,
  type ApiClient,
  CardIncompleteError,
  type EmergencyCard,
  type EmergencyCardFields,
  fetchEmergencyCard,
  regenerateEmergencyQr,
  removeEmergencyPhoto,
  saveEmergencyCard,
  startPhotoUpload,
} from "@/lib/api/client";

/*
 * The Emergency card editor (spec #23 story 23): the Patient types each field,
 * answering with details, "None known" or "Prefer not to say" (an empty field
 * never means "none"), picks which optional fields the public card shows, and
 * activates the card once the required fields are answered. The preview is
 * exactly what a first responder will see.
 */

const inputClass =
  "min-h-10 w-full rounded-control border border-border-input bg-canvas pointer-coarse:min-h-11 px-4 text-base text-ink placeholder:text-muted hover:border-ink focus-visible:border-ink";
const checkClass = "size-5 shrink-0 accent-ink";

type AnswerState = EmergencyCardFields["allergies"]["state"];
type BloodGroup = NonNullable<EmergencyCardFields["blood_group"]["value"]>;

const LABELS = ENGLISH.fields;
const ORDER = FIELD_ORDER;
const REQUIRED = REQUIRED_FIELDS;
const CONDITIONS = ENGLISH.conditions;

const BLOOD_GROUPS: BloodGroup[] = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

type TextField =
  "blood_thinners" | "medications" | "implanted_devices" | "languages";
type AllergyRow = { substance: string; reaction: string };
type ContactRow = { name: string; relationship: string; phone: string };

/** What the form holds while the Patient types. */
type Draft = {
  photoVisible: boolean;
  states: Record<FieldName, AnswerState>;
  visible: Record<FieldName, boolean>;
  allergies: AllergyRow[];
  text: Record<TextField, string>;
  conditions: Condition[];
  otherCondition: string;
  bloodGroup: BloodGroup | "";
  contacts: ContactRow[];
};

function draftOf(fields: EmergencyCardFields): Draft {
  const states = {} as Record<FieldName, AnswerState>;
  const visible = {} as Record<FieldName, boolean>;
  for (const name of ORDER) {
    states[name] = fields[name].state ?? null;
    visible[name] = fields[name].visible ?? true;
  }
  const conditions = fields.critical_conditions.value;
  const contacts = fields.emergency_contacts.value ?? [];
  return {
    photoVisible: fields.photo_visible ?? false,
    states,
    visible,
    allergies: fields.allergies.value?.map((a) => ({ ...a })) ?? [
      { substance: "", reaction: "" },
    ],
    text: {
      blood_thinners: fields.blood_thinners.value ?? "",
      medications: fields.medications.value ?? "",
      implanted_devices: fields.implanted_devices.value ?? "",
      languages: fields.languages.value ?? "",
    },
    conditions: conditions?.conditions ?? [],
    otherCondition: conditions?.other ?? "",
    bloodGroup: fields.blood_group.value ?? "",
    contacts: contacts.length
      ? contacts.map((c) => ({ ...c, relationship: c.relationship ?? "" }))
      : [{ name: "", relationship: "", phone: "" }],
  };
}

function answer<T>(state: AnswerState, value: T | null, visible: boolean) {
  // Details left empty are not an answer: the field stays unanswered.
  if (state === "value" && value === null)
    return { state: null, value: null, visible };
  return { state, value: state === "value" ? value : null, visible };
}

function fieldsOf(d: Draft): EmergencyCardFields {
  const text = (name: TextField) =>
    answer(d.states[name], d.text[name].trim() || null, d.visible[name]);
  const allergies = d.allergies
    .map((a) => ({
      substance: a.substance.trim(),
      reaction: a.reaction.trim(),
    }))
    .filter((a) => a.substance || a.reaction);
  const contacts = d.contacts
    .map((c) => ({
      name: c.name.trim(),
      relationship: c.relationship.trim() || null,
      phone: c.phone.trim(),
    }))
    .filter((c) => c.name || c.phone);
  const other = d.otherCondition.trim() || null;
  return {
    photo_visible: d.photoVisible,
    allergies: answer(
      d.states.allergies,
      allergies.length ? allergies : null,
      true,
    ),
    blood_thinners: text("blood_thinners"),
    critical_conditions: answer(
      d.states.critical_conditions,
      d.conditions.length || other ? { conditions: d.conditions, other } : null,
      true,
    ),
    medications: text("medications"),
    implanted_devices: text("implanted_devices"),
    blood_group: answer(
      d.states.blood_group,
      d.bloodGroup || null,
      d.visible.blood_group,
    ),
    emergency_contacts: answer(
      "value",
      contacts.length ? contacts : null,
      true,
    ),
    languages: text("languages"),
  };
}

function missingOf(fields: EmergencyCardFields): FieldName[] {
  return ORDER.filter(
    (name) => REQUIRED.has(name) && fields[name].state == null,
  );
}

export function emergencyCardQueryKey(userId: string | undefined) {
  return ["emergency-card", userId] as const;
}

/** PUT a file to a signed Storage URL (the only direct Storage call: ADR 0003). */
async function putFile(url: string, file: File): Promise<void> {
  const response = await fetch(url, {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type },
  });
  if (!response.ok) throw new Error(`upload failed with ${response.status}`);
}

export function EmergencyCardScreen({
  auth,
  api,
  uploadFile = putFile,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  uploadFile?: (url: string, file: File) => Promise<void>;
}) {
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
  const consented = useConsentGate(api, userId, me.data?.role);
  const card = useQuery({
    queryKey: emergencyCardQueryKey(userId),
    queryFn: () => fetchEmergencyCard(api),
    enabled: consented,
  });

  if (session && (me.isError || card.isError)) {
    return (
      <AppPage title="Emergency card">
        <ErrorState title="We couldn’t load your Emergency card">
          Try again in a moment.
        </ErrorState>
      </AppPage>
    );
  }
  if (!session || !consented || !card.data || !userId) {
    return (
      <AppPage title="Emergency card">
        <Loading
          label="Loading…"
          className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
        >
          <Skeleton className="h-96 rounded-tile" />
          <Skeleton className="h-72 rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return (
    <EmergencyCardEditor
      api={api}
      userId={userId}
      card={card.data}
      language={me.data?.patient?.preferred_language ?? "en"}
      uploadFile={uploadFile}
    />
  );
}

function EmergencyCardEditor({
  api,
  userId,
  card,
  language,
  uploadFile,
}: {
  api: ApiClient;
  userId: string;
  card: EmergencyCard;
  language: Language;
  uploadFile: (url: string, file: File) => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => draftOf(card.fields));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fields = fieldsOf(draft);
  const missing = missingOf(fields);

  const edit = (change: (d: Draft) => Draft) => {
    setDraft((d) => change(d));
    setDirty(true);
  };
  const stored = (next: EmergencyCard) => {
    if (next.qr_token) keepQrToken(userId, next.qr_token);
    queryClient.setQueryData(emergencyCardQueryKey(userId), next);
  };
  const failed = (e: unknown) => {
    if (e instanceof CardIncompleteError) {
      setError(
        `An active card needs every required field: ${e.missing.map((n) => LABELS[n]).join(", ")}.`,
      );
    } else {
      setError(
        "That didn't save. Each allergy needs its reaction, and each contact a name and a phone number.",
      );
    }
  };

  const save = useMutation({
    mutationFn: async (activate: boolean) => {
      let next = card;
      if (dirty || !activate) next = await saveEmergencyCard(api, fields);
      if (activate) next = await activateEmergencyCard(api);
      return next;
    },
    onMutate: () => setError(null),
    onSuccess: (next) => {
      stored(next);
      setDirty(false);
    },
    onError: failed,
  });

  const photo = useMutation({
    mutationFn: async (file: File | null) => {
      if (file === null) return removeEmergencyPhoto(api);
      await uploadFile(await startPhotoUpload(api), file);
    },
    onMutate: () => setError(null),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: emergencyCardQueryKey(userId),
      }),
    onError: () =>
      setError("The photo didn't upload. Try a JPEG or PNG under 5 MB."),
  });

  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES) {
      setError("Choose a JPEG, PNG or WebP photo under 5 MB.");
      return;
    }
    photo.mutate(file);
  };

  const setState = (name: FieldName, state: AnswerState) =>
    edit((d) => ({ ...d, states: { ...d.states, [name]: state } }));
  const setVisible = (name: FieldName, visible: boolean) =>
    edit((d) => ({ ...d, visible: { ...d.visible, [name]: visible } }));
  const typed = (name: FieldName, change: (d: Draft) => Draft) =>
    edit((d) => change({ ...d, states: { ...d.states, [name]: "value" } }));

  const status = card.active ? (
    <p className="flex items-center gap-2 font-semibold text-success">
      <IconCheckCircle size={20} />
      Your card is active.
    </p>
  ) : missing.length ? (
    <p className="text-body">
      Answer these to activate: {missing.map((n) => LABELS[n]).join(", ")}.
    </p>
  ) : (
    <p className="font-semibold text-ink">Ready to activate.</p>
  );

  return (
    <AppPage
      title="Emergency card"
      description="First responders see this card when they scan its QR code. For each field, enter the details, or say there are none known, or that you prefer not to say."
    >
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-6 sm:rounded-tile sm:border sm:border-border sm:p-8">
          <div
            className="rounded-control bg-subtle px-4 py-3"
            aria-live="polite"
          >
            {status}
          </div>
          <form
            className="flex flex-col gap-10"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(false);
            }}
          >
            <PhotoField
              hasPhoto={card.has_photo}
              visible={draft.photoVisible}
              busy={photo.isPending}
              onChoose={choosePhoto}
              onRemove={() => photo.mutate(null)}
              onVisible={(v) => edit((d) => ({ ...d, photoVisible: v }))}
            />

            <AnswerField
              name="allergies"
              hint="Medicines, foods or anything else, with the reaction."
              state={draft.states.allergies}
              onState={setState}
            >
              {draft.allergies.map((row, i) => (
                <div key={i} className="grid grid-cols-2 gap-2">
                  <input
                    aria-label={`Allergy ${i + 1}`}
                    placeholder="e.g. Penicillin"
                    className={inputClass}
                    value={row.substance}
                    onChange={(e) =>
                      typed("allergies", (d) => ({
                        ...d,
                        allergies: d.allergies.map((a, j) =>
                          j === i ? { ...a, substance: e.target.value } : a,
                        ),
                      }))
                    }
                  />
                  <input
                    aria-label={`Reaction ${i + 1}`}
                    placeholder="e.g. Rash, swelling"
                    className={inputClass}
                    value={row.reaction}
                    onChange={(e) =>
                      typed("allergies", (d) => ({
                        ...d,
                        allergies: d.allergies.map((a, j) =>
                          j === i ? { ...a, reaction: e.target.value } : a,
                        ),
                      }))
                    }
                  />
                </div>
              ))}
              <SmallButton
                onClick={() =>
                  typed("allergies", (d) => ({
                    ...d,
                    allergies: [
                      ...d.allergies,
                      { substance: "", reaction: "" },
                    ],
                  }))
                }
              >
                Add another allergy
              </SmallButton>
            </AnswerField>

            <TextAnswer
              name="blood_thinners"
              hint="e.g. warfarin, apixaban, aspirin, clopidogrel."
              draft={draft}
              onState={setState}
              onType={typed}
            />

            <AnswerField
              name="critical_conditions"
              state={draft.states.critical_conditions}
              onState={setState}
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(Object.keys(CONDITIONS) as Condition[]).map((c) => (
                  <label
                    key={c}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-ink"
                  >
                    <input
                      type="checkbox"
                      className={checkClass}
                      checked={draft.conditions.includes(c)}
                      onChange={(e) =>
                        typed("critical_conditions", (d) => ({
                          ...d,
                          conditions: e.target.checked
                            ? [...d.conditions, c]
                            : d.conditions.filter((x) => x !== c),
                        }))
                      }
                    />
                    {CONDITIONS[c]}
                  </label>
                ))}
              </div>
              <input
                aria-label="Other critical condition"
                placeholder="Anything else critical"
                className={inputClass}
                value={draft.otherCondition}
                onChange={(e) =>
                  typed("critical_conditions", (d) => ({
                    ...d,
                    otherCondition: e.target.value,
                  }))
                }
              />
            </AnswerField>

            <TextAnswer
              name="medications"
              draft={draft}
              onState={setState}
              onType={typed}
              onVisible={setVisible}
            />
            <TextAnswer
              name="implanted_devices"
              hint="e.g. pacemaker, insulin pump, stent."
              draft={draft}
              onState={setState}
              onType={typed}
              onVisible={setVisible}
            />

            <AnswerField
              name="blood_group"
              hint="Self-reported: the card says so."
              state={draft.states.blood_group}
              onState={setState}
              visible={draft.visible.blood_group}
              onVisible={setVisible}
            >
              <select
                aria-label="Blood group"
                className={inputClass}
                value={draft.bloodGroup}
                onChange={(e) =>
                  typed("blood_group", (d) => ({
                    ...d,
                    bloodGroup: e.target.value as BloodGroup | "",
                  }))
                }
              >
                <option value="">Choose</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </AnswerField>

            <fieldset className="flex flex-col gap-3">
              <Legend name="emergency_contacts" />
              <p className="text-label font-normal text-muted">
                At least one, up to two.
              </p>
              {draft.contacts.map((row, i) => (
                <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(["name", "relationship", "phone"] as const).map((part) => (
                    <input
                      key={part}
                      aria-label={`${part[0]!.toUpperCase()}${part.slice(1)} ${i + 1}`}
                      placeholder={
                        part === "name"
                          ? "Name"
                          : part === "phone"
                            ? "Phone"
                            : "Relationship"
                      }
                      type={part === "phone" ? "tel" : "text"}
                      className={inputClass}
                      value={row[part]}
                      onChange={(e) =>
                        edit((d) => ({
                          ...d,
                          contacts: d.contacts.map((c, j) =>
                            j === i ? { ...c, [part]: e.target.value } : c,
                          ),
                        }))
                      }
                    />
                  ))}
                </div>
              ))}
              {draft.contacts.length < 2 && (
                <SmallButton
                  onClick={() =>
                    edit((d) => ({
                      ...d,
                      contacts: [
                        ...d.contacts,
                        { name: "", relationship: "", phone: "" },
                      ],
                    }))
                  }
                >
                  Add a second contact
                </SmallButton>
              )}
            </fieldset>

            <TextAnswer
              name="languages"
              hint="e.g. Marathi, Hindi, English."
              draft={draft}
              onState={setState}
              onType={typed}
              onVisible={setVisible}
            />

            <InlineError>{error}</InlineError>
            <div className="flex flex-col gap-3 border-t border-border pt-8 sm:flex-row">
              <Button type="submit" size="lg" loading={save.isPending}>
                Save
              </Button>
              {!card.active && (
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={missing.length > 0 || save.isPending}
                  onClick={() => save.mutate(true)}
                >
                  Activate card
                </Button>
              )}
            </div>
          </form>
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24">
          {card.active && (
            <EmergencyQr
              api={api}
              userId={userId}
              hasQr={card.has_qr}
              onIssued={stored}
            />
          )}
          <EmergencyCardPreview
            card={card}
            fields={fields}
            language={language}
          />
        </div>
      </div>
    </AppPage>
  );
}

function Legend({ name }: { name: FieldName }) {
  return (
    <legend className="mb-1 text-heading text-ink">
      {LABELS[name]}
      {REQUIRED.has(name) && (
        <span className="ms-2 align-middle text-label font-normal text-muted">
          Required
        </span>
      )}
    </legend>
  );
}

const STATE_CHOICES: { state: AnswerState; label: string }[] = [
  { state: "value", label: "Enter details" },
  { state: "none_known", label: "None known" },
  { state: "prefer_not_to_say", label: "Prefer not to say" },
];

function AnswerField({
  name,
  hint,
  state,
  onState,
  visible,
  onVisible,
  children,
}: {
  name: FieldName;
  hint?: string;
  state: AnswerState;
  onState: (name: FieldName, state: AnswerState) => void;
  visible?: boolean;
  onVisible?: (name: FieldName, visible: boolean) => void;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <Legend name={name} />
      {hint && <p className="text-label font-normal text-muted">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {STATE_CHOICES.map((choice) => (
          <label
            key={choice.label}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-control pointer-coarse:min-h-11 border border-border-strong px-3 text-ink transition-colors duration-150 hover:border-border-input has-checked:border-ink has-checked:bg-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={`${name}-state`}
              className="size-5 accent-ink focus-visible:outline-none"
              checked={state === choice.state}
              onChange={() => onState(name, choice.state)}
            />
            {choice.label}
          </label>
        ))}
      </div>
      {state === "value" && children}
      {onVisible && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label font-normal text-ink">
          <input
            type="checkbox"
            className={checkClass}
            checked={visible ?? true}
            onChange={(e) => onVisible(name, e.target.checked)}
          />
          Show on the public card
        </label>
      )}
    </fieldset>
  );
}

function TextAnswer({
  name,
  hint,
  draft,
  onState,
  onType,
  onVisible,
}: {
  name: TextField;
  hint?: string;
  draft: Draft;
  onState: (name: FieldName, state: AnswerState) => void;
  onType: (name: FieldName, change: (d: Draft) => Draft) => void;
  onVisible?: (name: FieldName, visible: boolean) => void;
}) {
  return (
    <AnswerField
      name={name}
      hint={hint}
      state={draft.states[name]}
      onState={onState}
      visible={draft.visible[name]}
      onVisible={onVisible}
    >
      <textarea
        aria-label={`${LABELS[name]} details`}
        rows={2}
        maxLength={500}
        className={`${inputClass} py-3`}
        value={draft.text[name]}
        onChange={(e) =>
          onType(name, (d) => ({
            ...d,
            text: { ...d.text, [name]: e.target.value },
          }))
        }
      />
    </AnswerField>
  );
}

function PhotoField({
  hasPhoto,
  visible,
  busy,
  onChoose,
  onRemove,
  onVisible,
}: {
  hasPhoto: boolean;
  visible: boolean;
  busy: boolean;
  onChoose: (file: File | undefined) => void;
  onRemove: () => void;
  onVisible: (visible: boolean) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-heading text-ink">Your photo</legend>
      <p className="text-label font-normal text-muted">
        Helps a first responder know the card is yours. Stored privately.
      </p>
      <label className="flex flex-col gap-2 text-label text-ink">
        Photo
        <input
          type="file"
          accept={PHOTO_TYPES.join(",")}
          disabled={busy}
          className="text-label font-normal text-body file:me-3 file:min-h-11 file:cursor-pointer file:rounded-control file:border file:border-border-strong file:bg-canvas file:px-4 file:text-label file:text-ink hover:file:border-ink"
          onChange={(e) => {
            onChoose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {hasPhoto && (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label font-normal text-ink">
            <input
              type="checkbox"
              className={checkClass}
              checked={visible}
              onChange={(e) => onVisible(e.target.checked)}
            />
            Show photo on the public card
          </label>
          <SmallButton onClick={onRemove}>Remove photo</SmallButton>
        </>
      )}
    </fieldset>
  );
}

function SmallButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 self-start rounded-control px-1 text-label text-ink underline decoration-border-input underline-offset-4 hover:decoration-ink"
    >
      {children}
    </button>
  );
}

/** The public card as a first responder will see it: required fields, plus the optional ones the Patient chose to show. */
export function EmergencyCardPreview({
  card,
  fields,
  language = "en",
}: {
  card: EmergencyCard;
  fields: EmergencyCardFields;
  language?: Language;
}) {
  return (
    <section
      aria-label="Preview of your public Emergency card"
      className="rounded-tile border-2 border-ink bg-canvas p-6"
    >
      <EmergencyCardBody
        eyebrow="Emergency card · Preview"
        photoAlt="Your photo"
        content={{
          identity: card.identity,
          fields,
          photoUrl: fields.photo_visible ? card.photo_url : null,
          updatedAt: card.updated_at,
          language,
        }}
      />
    </section>
  );
}

/*
 * The QR (story 24). The API stores only a hash of its token and returns the
 * token once, when it is made, so this browser keeps it to show the QR again.
 * Elsewhere the Patient can make a new QR, which stops the old one working.
 */

const qrKey = (userId: string) => `medisynth.emergency-qr.${userId}`;
const QR_EVENT = "medisynth:emergency-qr";

function keepQrToken(userId: string, token: string) {
  localStorage.setItem(qrKey(userId), token);
  window.dispatchEvent(new Event(QR_EVENT));
}

function onQrChange(callback: () => void) {
  window.addEventListener(QR_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(QR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function useKeptQrToken(userId: string) {
  return useSyncExternalStore(
    onQrChange,
    () => localStorage.getItem(qrKey(userId)),
    () => null,
  );
}

export function publicCardUrl(token: string) {
  return `${window.location.origin}/emergency#${token}`;
}

function EmergencyQr({
  api,
  userId,
  hasQr,
  onIssued,
}: {
  api: ApiClient;
  userId: string;
  hasQr: boolean;
  onIssued: (card: EmergencyCard) => void;
}) {
  const kept = useKeptQrToken(userId);
  const token = hasQr ? kept : null;
  const [confirming, setConfirming] = useState(false);
  const regenerate = useMutation({
    mutationFn: () => regenerateEmergencyQr(api),
    onSuccess: (next) => {
      setConfirming(false);
      onIssued(next);
    },
  });

  const makeNew = confirming ? (
    <div className="flex flex-col gap-3">
      <p className="text-body">
        {hasQr
          ? "Your old QR code will stop working, including any printed copy."
          : "Your card gets a QR code that opens it."}
      </p>
      <Button
        variant={hasQr ? "destructive" : "primary"}
        loading={regenerate.isPending}
        onClick={() => regenerate.mutate()}
      >
        Yes, make a new QR code
      </Button>
      <Button
        variant="secondary"
        disabled={regenerate.isPending}
        onClick={() => setConfirming(false)}
      >
        Cancel
      </Button>
    </div>
  ) : (
    <Button variant="secondary" onClick={() => setConfirming(true)}>
      Make a new QR code
    </Button>
  );

  return (
    <section
      aria-label="Your Emergency card QR code"
      className="flex flex-col gap-4 rounded-tile border border-border p-5"
    >
      <h2 className="text-heading text-ink">Your QR code</h2>
      {token ? (
        <>
          <p className="text-body">
            Anyone who scans it sees your public card. Print it, or save it as
            your phone&apos;s lock screen.
          </p>
          {/* Dark on white in both themes, so every scanner reads it. */}
          <div className="flex justify-center rounded-tile border border-border bg-white p-6">
            <QRCodeSVG
              value={publicCardUrl(token)}
              size={208}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#111110"
              role="img"
              aria-label="QR code of your Emergency card"
            />
          </div>
          <a
            href={publicCardUrl(token)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center self-start text-label text-ink underline decoration-border-input underline-offset-4 hover:decoration-ink"
          >
            Open your public card
          </a>
        </>
      ) : (
        <p className="text-body">
          {hasQr
            ? "Your QR code was made on another device or browser, and it can only be shown where it was made. Keep using it, or make a new one here."
            : "Your card doesn't have a QR code yet."}
        </p>
      )}
      <div>{makeNew}</div>
      <InlineError>
        {regenerate.isError
          ? "We couldn't make a new QR code. Try again in a moment."
          : null}
      </InlineError>
    </section>
  );
}
