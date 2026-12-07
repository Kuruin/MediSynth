# Demo script: 8 Dec 2026 (Avishkar)

The exact clicks for the MVP core flow, walked end to end on the local stack on 7 Dec 2026.
One story: **Neha Verma**, 65, uploads her reports, fixes a wrong value, lets her doctor see
her record, then takes that access back. About 8 minutes.

## Before the demo

1. Start Docker Desktop, then the stack, from the repo root:

   ```sh
   npx supabase start
   cd apps/api && uv run uvicorn medisynth.api:app --port 8000   # terminal 1
   cd apps/api && uv run medisynth-worker --watch                 # terminal 2 (keep it running)
   npm run dev -w main                                            # terminal 3
   ```

   `apps/api/.env` must hold `MEDISYNTH_SUPABASE_SECRET_KEY` (the `SECRET_KEY` from
   `npx supabase status`), or the worker won't start.

2. Open **http://localhost:3000** (not 127.0.0.1) in two separate browser profiles, or one
   normal and one private window: one for the Patient, one for the Doctor. The sign-in session
   is per browser, so one window can't be both.
3. Open **Mailpit** at http://127.0.0.1:54324 in a third tab. Every sign-in code lands there.
4. Have the sample files ready in a folder you can reach from the file picker (see
   [Fake reports](#fake-reports-to-upload)).
5. Do a full rehearsal with the rehearsal accounts, then use the fresh demo accounts on stage
   so the audience sees onboarding from the start.

## Test accounts

Email sign-in only: there are no passwords. Each sign-in sends a 6-digit code to Mailpit.

| Role    | On stage (create live)        | Rehearsal (already set up locally) | Profile to enter                                                                            |
| ------- | ----------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| Patient | `neha.patient@medisynth.test` | `asha.patient@medisynth.test`      | Name **Neha Verma**, date of birth **15 Mar 1961**, Female, English                         |
| Doctor  | `dr.arjun@medisynth.test`     | `dr.rao@medisynth.test`            | **Dr. Arjun Rao**, General medicine, registration `TEST-12345`, Maharashtra Medical Council |

The rehearsal accounts already have a Medical ID, one Upload (S018), a revoked Doctor and an
active Emergency card. A role is chosen once per account, so a new demo run needs new emails
(for example `neha.patient2@medisynth.test`).

## Fake reports to upload

All synthetic, from `apps/api/fixtures/synthetic-reports/`. Upload them **unchanged**: the
local extractor matches a file by its SHA-256, so a re-saved, renamed-and-edited or re-exported
copy becomes one "Other" report with no Findings.

| File       | Use it for                          | What appears on the Timeline                                                                                             |
| ---------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `S018.pdf` | The main upload (step 2)            | Two lab reports and a prescription dated Feb 2026 for Neha Verma: 13 Findings, MCV and Uric Acid flagged, four medicines |
| `S001.pdf` | The upload you delete (step 8)      | A lipid profile from Feb 2025, TG flagged                                                                                |
| `S009.jpg` | Optional: "Take a photo" on a phone | A phone photo of a lab report, 5 Findings (printed for a different name, Pooja Iyer)                                     |

Don't use `S023.pdf` (discharge summary, no Findings) or `S015.pdf` (a different patient's
prescription) in the story.

## The story

Every link below is a tile on **Your reports**. The tabs at the top (**Reports**, **Timeline**,
**Sharing**, **Emergency**) reach the same places, and the **Account** menu holds Medical ID,
Doctor access, Access log, Settings, the light/dark switch and **Sign out**.

### 1. Sign in, consent, Medical ID (Patient window)

1. Click **Get started**.
2. Type the Patient email, click **Email me a code**.
3. In Mailpit, open the newest email, copy the 6-digit code, paste it into **Code**, click
   **Sign in**.
4. On **Set up your account**, pick **Patient**. Fill in the profile from the table, click
   **Create my Medical ID**.
5. On **Before you start**, point out what the AI and other services do and that records stay in
   India, then click **I agree**.
6. On **Your reports**, click **Your Medical ID**. Read the ID out (`MS-XXXX-XXXX`) and leave this
   page open: the Doctor needs it.

### 2. Upload a report and watch it process

1. Go back to **Your reports** (browser Back), click **Choose a file** and pick `S018.pdf`.
2. Under **Your uploads** the row reads **Uploaded**, then **Processed** within a few seconds
   (processing is too quick to catch on screen locally; say so).
3. Click **Your Timeline**: a prescription and two lab reports, newest first, with **Flagged on
   the report** on MCV and S. Uric Acid. Point at the disclaimer at the top.
4. Click **Open the original file** under a report to show the file is kept.
5. Back on **Your reports**, also upload `S001.pdf` (for step 8). It joins the Timeline as a
   Feb 2025 lipid profile.

### 3. Correct a Finding, delete one

1. On **Your Timeline**, under **Haemoglobin (Hb)**, click **Correct**.
2. Change **Value** from `14.9` to `13.9`, click **Save correction**. The row now shows
   **Corrected by patient** and "On the report: Value 14.9".
3. Under **HCT**, click **Delete**, then **Yes, delete**. HCT disappears.

### 4. Doctor access: request, approve, view, revoke

1. **Doctor window:** sign in with the Doctor email (code from Mailpit). Pick **Doctor**, fill in
   the profile, click **Create my Doctor account**. Point out **Registration not verified**.
2. Click **Request access**, type the Patient's Medical ID, click **Send request**.
3. **Patient window:** go to **Your reports** → **Doctors asking for access**. Show the Doctor's
   name and unverified registration. Leave **30 days**, click **Approve**.
4. **Doctor window:** click **Your Patients** → **Neha Verma**. The Timeline is read-only and
   shows the corrected Haemoglobin and no HCT. Click **Open the original file** on one report.
5. **Patient window:** **Doctors asking for access** → under Dr. Arjun Rao click **Revoke
   access** → **Yes, revoke**.
6. **Doctor window:** reload the record. It says "You don't have access to this record", and
   **Your Patients** is empty.

### 5. Share link

1. **Patient window:** **Your reports** → **Share your record**. Pick **1 hour**, click **Create
   Share link**.
2. Copy the link (or scan the QR with a phone) and open it in a private window, signed out: the
   whole record, read-only, with the expiry time.
3. Back in the Patient window, under **Working links** click **Turn off** → **Yes, turn off**.
4. Reload the private window: the record no longer loads.

### 6. Emergency card

1. **Patient window:** **Your reports** → **Emergency card**.
2. Fill in, using **Enter details** on each:
   - **Allergies:** Penicillin, reaction "Rash, swelling"
   - **Blood thinners:** Clopidogrel 75 mg daily (it is on her prescription)
   - **Critical conditions:** tick **Diabetes**, type "High blood pressure" under other
   - **Blood group:** B+
   - **Emergency contact:** Rohan Verma, Son, +91 90000 00001 (a fake number)
3. Click **Save**, then **Activate card**. The preview beside the form (below it on a phone)
   fills in as you go.
4. Scan the card's QR with a phone, or open its link in the private window: the public card,
   with "Typed by the patient and not checked by a doctor".

### 7. Access log

1. **Patient window:** **Your reports** → **Who has seen your record** (also on the Medical ID
   page).
2. Point at **Dr. Arjun Rao viewed your records** and **Dr. Arjun Rao opened an uploaded file**,
   then the Share link and Emergency card opens: every view is recorded.

### 8. Delete an Upload

1. **Patient window:** **Your reports**. Under **Your uploads**, on the newer row (the S001
   upload, listed first), click **Delete** → **Yes, delete**.
2. The row disappears; **Your Timeline** no longer has the Feb 2025 lipid profile.

## If something goes wrong

- **Stuck on Uploaded:** the worker isn't running. Start `uv run medisynth-worker --watch` in
  `apps/api`; it picks up the waiting job.
- **No Findings after processing:** the file isn't byte-for-byte a fixture. Re-copy it from
  `apps/api/fixtures/synthetic-reports/`.
- **No code in Mailpit:** check the email address, and wait a minute before asking for
  another code.
- **"Open the original file" does nothing:** the browser blocked the pop-up; allow pop-ups for
  localhost.
