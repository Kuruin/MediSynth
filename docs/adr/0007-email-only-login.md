# Email-only login for the MVP

Login is by email one-time code or magic link through Supabase Auth, sent via Amazon SES in Mumbai (Resend free as a stop-gap until SES production access). Phone OTP is deliberately left out: SMS in India requires TRAI DLT registration, which needs a registered business entity, costs about Rs 5,900 and takes weeks. WhatsApp OTP is the pilot path, and DLT SMS comes with go-live. Decided in [Phone OTP login in India](https://github.com/Kuruin/MediSynth/issues/11) and [Transactional email provider](https://github.com/Kuruin/MediSynth/issues/16).
