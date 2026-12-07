"use client";

import type { ReactNode } from "react";
import { IconAlert, IconPhone } from "@/components/ui/icons";
import type {
  EmergencyCard,
  EmergencyCardFieldName,
  EmergencyCardFields,
} from "@/lib/api/client";

/*
 * The Emergency card as a first responder sees it (spec #23 §6.4, story 25):
 * the public view and the editor's preview share this layout. Every fixed
 * label is in English with the Patient's preferred language alongside (Hindi
 * or Marathi; English speakers get English only). What the Patient typed is
 * shown as typed. Large text, ink on white.
 *
 * The Hindi and Marathi wording needs review by native speakers (and the
 * field list by a clinician) before go-live.
 */

export type FieldName = EmergencyCardFieldName;
export type Condition = NonNullable<
  NonNullable<EmergencyCardFields["critical_conditions"]["value"]>["conditions"]
>[number];
export type Language = "en" | "hi" | "mr";
type Sex = EmergencyCard["identity"]["sex"];

export const FIELD_ORDER: FieldName[] = [
  "allergies",
  "blood_thinners",
  "critical_conditions",
  "medications",
  "implanted_devices",
  "blood_group",
  "emergency_contacts",
  "languages",
];

export const REQUIRED_FIELDS = new Set<FieldName>([
  "allergies",
  "blood_thinners",
  "critical_conditions",
  "emergency_contacts",
]);

type Words = {
  title: string;
  fields: Record<FieldName, string>;
  selfReported: string;
  conditions: Record<Condition, string>;
  noneKnown: string;
  preferNotToSay: string;
  years: string;
  sex: Record<Sex, string>;
  lastUpdated: string;
};

export const ENGLISH: Words = {
  title: "Emergency card",
  fields: {
    allergies: "Allergies",
    blood_thinners: "Blood thinners",
    critical_conditions: "Critical conditions",
    medications: "Other current medications",
    implanted_devices: "Implanted devices",
    blood_group: "Blood group",
    emergency_contacts: "Emergency contacts",
    languages: "Languages spoken",
  },
  selfReported: "self-reported",
  conditions: {
    diabetes: "Diabetes",
    epilepsy: "Epilepsy",
    heart_disease: "Heart disease",
    asthma_copd: "Asthma or COPD",
    kidney_disease: "Kidney disease",
    bleeding_disorder: "Bleeding disorder",
    pregnancy: "Pregnancy",
  },
  noneKnown: "None known",
  preferNotToSay: "Prefer not to say",
  years: "years",
  sex: { female: "Female", male: "Male", other: "Other" },
  lastUpdated: "Last updated",
};

const TRANSLATIONS: Record<"hi" | "mr", Words> = {
  hi: {
    title: "आपातकालीन कार्ड",
    fields: {
      allergies: "एलर्जी",
      blood_thinners: "खून पतला करने की दवाएँ",
      critical_conditions: "गंभीर बीमारियाँ",
      medications: "अन्य चल रही दवाएँ",
      implanted_devices: "शरीर में लगे उपकरण",
      blood_group: "ब्लड ग्रुप",
      emergency_contacts: "आपातकालीन संपर्क",
      languages: "बोली जाने वाली भाषाएँ",
    },
    selfReported: "स्वयं बताया गया",
    conditions: {
      diabetes: "मधुमेह",
      epilepsy: "मिर्गी",
      heart_disease: "हृदय रोग",
      asthma_copd: "अस्थमा या सीओपीडी",
      kidney_disease: "गुर्दे की बीमारी",
      bleeding_disorder: "रक्तस्राव विकार",
      pregnancy: "गर्भावस्था",
    },
    noneKnown: "कोई ज्ञात नहीं",
    preferNotToSay: "बताना नहीं चाहते",
    years: "वर्ष",
    sex: { female: "महिला", male: "पुरुष", other: "अन्य" },
    lastUpdated: "अंतिम अपडेट",
  },
  mr: {
    title: "आपत्कालीन कार्ड",
    fields: {
      allergies: "ॲलर्जी",
      blood_thinners: "रक्त पातळ करणारी औषधे",
      critical_conditions: "गंभीर आजार",
      medications: "इतर चालू औषधे",
      implanted_devices: "शरीरात बसवलेली उपकरणे",
      blood_group: "रक्तगट",
      emergency_contacts: "आपत्कालीन संपर्क",
      languages: "बोलल्या जाणाऱ्या भाषा",
    },
    selfReported: "स्वतः सांगितलेला",
    conditions: {
      diabetes: "मधुमेह",
      epilepsy: "अपस्मार",
      heart_disease: "हृदयविकार",
      asthma_copd: "दमा किंवा सीओपीडी",
      kidney_disease: "मूत्रपिंडाचा आजार",
      bleeding_disorder: "रक्तस्रावाचा विकार",
      pregnancy: "गर्भधारणा",
    },
    noneKnown: "कोणतीही माहीत नाही",
    preferNotToSay: "सांगू इच्छित नाही",
    years: "वर्षे",
    sex: { female: "स्त्री", male: "पुरुष", other: "इतर" },
    lastUpdated: "शेवटचा बदल",
  },
};

/** The Patient's language's words, or null for English (shown once). */
function second(language: Language): { lang: Language; words: Words } | null {
  return language === "en"
    ? null
    : { lang: language, words: TRANSLATIONS[language] };
}

/** "Emergency card", with the Patient's language alongside. */
export function CardTitle({ language }: { language: Language }) {
  const native = second(language);
  return (
    <Both en={ENGLISH.title} other={native?.words.title} lang={native?.lang} />
  );
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** English text with its translation beneath, marked with its language. */
function Both({
  en,
  other,
  lang,
}: {
  en: string;
  other: string | undefined;
  lang: Language | undefined;
}) {
  return (
    <>
      <span>{en}</span>
      {other && (
        <span lang={lang} className="block font-devanagari">
          {other}
        </span>
      )}
    </>
  );
}

/** A translation in brackets, inline after its English word. */
function Aside({ lang, children }: { lang: Language; children: ReactNode }) {
  return (
    <span lang={lang} className="font-devanagari">
      {" ("}
      {children})
    </span>
  );
}

export type CardContent = {
  identity: EmergencyCard["identity"];
  fields: EmergencyCardFields;
  photoUrl: string | null;
  updatedAt: string | null;
  language: Language;
};

/**
 * The card's body: name, age, sex, photo, then the required fields and the
 * optional ones the Patient answered and made visible, in display order.
 */
export function EmergencyCardBody({
  content,
  eyebrow,
  photoAlt,
}: {
  content: CardContent;
  eyebrow: ReactNode;
  photoAlt: string;
}) {
  const { identity, fields, photoUrl, updatedAt, language } = content;
  const native = second(language);
  const shown = FIELD_ORDER.filter(
    (name) =>
      REQUIRED_FIELDS.has(name) ||
      (fields[name].visible !== false && fields[name].state != null),
  );
  return (
    <>
      <p className="flex items-start gap-2 text-base font-semibold text-danger">
        <IconAlert size={20} className="mt-0.5 shrink-0" />
        <span>{eyebrow}</span>
      </p>
      <div className="mt-4 flex items-center gap-4">
        {photoUrl && fields.photo_visible !== false && (
          // A short-lived signed URL: next/image would cache it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={photoAlt}
            className="size-24 shrink-0 rounded-tile object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
          />
        )}
        <div>
          <p className="text-display text-ink">{identity.full_name}</p>
          <p className="mt-1 text-xl text-body tabular-nums">
            {identity.age} {ENGLISH.years}
            {native && <Aside lang={native.lang}>{native.words.years}</Aside>}
            {" · "}
            {ENGLISH.sex[identity.sex]}
            {native && (
              <Aside lang={native.lang}>{native.words.sex[identity.sex]}</Aside>
            )}
          </p>
        </div>
      </div>
      <dl className="mt-6 flex flex-col gap-5">
        {shown.map((name) => (
          <div key={name} className="border-t border-border pt-4">
            <dt className="text-base font-semibold text-muted">
              {name === "blood_group" ? (
                <Both
                  en={`${ENGLISH.fields.blood_group} (${ENGLISH.selfReported})`}
                  other={
                    native
                      ? `${native.words.fields.blood_group} (${native.words.selfReported})`
                      : undefined
                  }
                  lang={native?.lang}
                />
              ) : (
                <Both
                  en={ENGLISH.fields[name]}
                  other={native?.words.fields[name]}
                  lang={native?.lang}
                />
              )}
            </dt>
            <dd className="mt-1 text-2xl/snug font-semibold text-ink">
              <Value name={name} fields={fields} native={native} />
            </dd>
          </div>
        ))}
      </dl>
      {updatedAt && (
        <p className="mt-6 text-base text-muted tabular-nums">
          {ENGLISH.lastUpdated}{" "}
          {new Date(updatedAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
      )}
    </>
  );
}

function Value({
  name,
  fields,
  native,
}: {
  name: FieldName;
  fields: EmergencyCardFields;
  native: { lang: Language; words: Words } | null;
}) {
  const field = fields[name];
  if (field.state == null)
    return <span className="font-normal text-muted">Not answered yet</span>;
  if (field.state === "none_known")
    return (
      <Both
        en={ENGLISH.noneKnown}
        other={native?.words.noneKnown}
        lang={native?.lang}
      />
    );
  if (field.state === "prefer_not_to_say")
    return (
      <Both
        en={ENGLISH.preferNotToSay}
        other={native?.words.preferNotToSay}
        lang={native?.lang}
      />
    );
  switch (name) {
    case "allergies":
      return (
        <ul>
          {fields.allergies.value?.map((a, i) => (
            <li key={i}>
              {a.substance}: {a.reaction}
            </li>
          ))}
        </ul>
      );
    case "critical_conditions": {
      const value = fields.critical_conditions.value;
      const conditions = value?.conditions ?? [];
      const english = conditions.map((c) => ENGLISH.conditions[c]);
      const other = value?.other ? [value.other] : [];
      return (
        <>
          {english.length > 0 && (
            <Both
              en={english.join(", ")}
              other={
                native?.words &&
                conditions.map((c) => native.words.conditions[c]).join(", ")
              }
              lang={native?.lang}
            />
          )}
          {other.length > 0 && <span className="block">{other[0]}</span>}
        </>
      );
    }
    case "emergency_contacts":
      return (
        <ul className="flex flex-col gap-2">
          {fields.emergency_contacts.value?.map((c, i) => (
            <li key={i}>
              <a
                href={telHref(c.phone)}
                aria-label={`Call ${c.name}`}
                className="flex min-h-14 items-center gap-3 rounded-control border border-border-strong px-4 py-2 transition-colors duration-150 hover:border-ink"
              >
                <IconPhone size={24} className="shrink-0" />
                <span>
                  {c.name}
                  {c.relationship ? ` (${c.relationship})` : ""}:{" "}
                  <span className="tabular-nums underline underline-offset-4">
                    {c.phone}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      );
    case "blood_group":
      return <>{fields.blood_group.value}</>;
    default:
      return <>{fields[name].value as string}</>;
  }
}
