# Glossary

**Patient**
A person whose records MediSynth holds. One account is one Patient.

**Doctor**
A user who has declared a medical registration number. Being a Doctor grants no access to any Patient's records by itself.

**Medical ID**
A Patient's short MediSynth identifier (e.g. `MS-7K3Q-92XD`) that a Doctor uses to request access. It is not ABHA.
_Avoid_: health ID, patient ID

**Access request**
A Doctor's request to see a Patient's records, which the Patient approves or declines.

**Doctor invite**
A Patient's emailed invitation to one Doctor, with a chosen duration. When that Doctor signs in with the invited email address and accepts within 7 days, it becomes an Access grant.
_Avoid_: invitation link, referral

**Access grant**
A Patient's permission for one Doctor to view the Patient's whole record, read-only, until a chosen expiry or until revoked.
_Avoid_: consent (used alone), permission, sharing

**Share link**
A temporary, revocable link (shown as a QR code) that lets anyone holding it view the Patient's whole record read-only, without an account.
_Avoid_: QR (used alone)

**Emergency card**
A permanent, public view of the information first responders need, reached through its own regenerable QR code. It has a fixed set of fields that the Patient fills in themselves: allergies, blood thinners, critical conditions, medications, implanted devices, blood group, emergency contacts, and languages spoken. Each field holds a value, "None known", or "Prefer not to say"; an empty field never means "none".
_Avoid_: health card, QR (used alone)

**Processing consent**
The Patient's recorded agreement to a specific version of MediSynth's terms for processing their data. Withdrawing it means deleting the account.
_Avoid_: consent (used alone)

**Access log**
The record of every grant, revocation, Access request, view, Share link open, Emergency card view, and deletion. A Patient can read the entries about their own records.
_Avoid_: history, activity

**Linked WhatsApp number**
A WhatsApp number a Patient has proved they hold by sending a one-time code from it. MediSynth acts only on messages from Linked WhatsApp numbers.

**Upload**
One file a patient submits (a PDF, scan, or photo). An Upload may contain several Reports.
_Avoid_: document, file (when the domain object is meant)

**Report**
One clinical document inside an Upload: a lab report, prescription, discharge summary, and so on. A Report can span several pages. Its date is the date of the clinical event, not the date it was uploaded.
_Avoid_: upload, test result

**Finding**
One fact extracted from a Report: a test with its value, unit, and reference range; a medication; or a diagnosis.
_Avoid_: result, value, data point

**Report type**
The kind of Report: lab report, prescription, discharge summary, imaging report, or other. Findings are extracted only from lab reports (tests) and prescriptions (medications); other types get a Patient summary only.

**Catalogue test**
A lab test in MediSynth's fixed catalogue, which different Reports name differently ("Hb", "Haemoglobin", "HGB"). Only Findings matched to a Catalogue test can be trended over time.
_Avoid_: standard test, normalised test

**Correction**
A patient's change to an extracted Finding. The original extracted value is kept, and anyone viewing the Finding can see it was corrected by the patient.
_Avoid_: edit, override

**Patient summary**
A plain-language explanation of one Report, in English, Hindi, or Marathi.
_Avoid_: AI summary, report summary

**Timeline**
A patient's Findings ordered by their Report's date.
_Avoid_: history (when ordering by upload date is meant)
