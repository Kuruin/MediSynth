# The free Gemini key reads fake reports only

**Status: temporary.** This covers the first real extractor, built for the Avishkar demo on 8 Dec 2026. Replace it with an India-region, no-training provider before any real report is uploaded.

`GeminiExtractor` (`apps/api/src/medisynth/extraction/gemini.py`) reads PDFs and photos with the Gemini API, using a free Google AI Studio key from `MEDISYNTH_GEMINI_API_KEY`. It returns Reports, Findings and a Patient summary in English, Hindi and Marathi. The free tier breaks two conditions that [ADR 0008](0008-no-identifier-stripping-before-llm.md) relies on: Google may use free-tier requests to improve its products, and processing isn't kept in India. So:

- **The free key must never receive a real patient's report.** It reads only the synthetic corpus (`tools/synthetic-reports/`), where every patient, lab and doctor is fictional.
- The worker refuses to start with `MEDISYNTH_EXTRACTOR=gemini` unless `MEDISYNTH_GEMINI_FAKE_REPORTS_ONLY=true` is also set. Set it only on a machine or deployment where every Upload is synthetic. Never set it on a hosted deployment that real people can sign up to.
- The scoring script sends only files whose answer key says `"synthetic": true`.
- The key lives only in `apps/api/.env`, never in the repo or a chat.

The provider is the `MEDISYNTH_EXTRACTOR` setting (`extraction/factory.py`). It defaults to `fixture`: `FixtureExtractor` answers from the committed answer keys and needs no network. When Gemini fails (no Wi-Fi, quota), a committed sample file still gets its answer key, but with no Patient summary. Any other file fails, and the worker retries it.

Real reports wait for a provider with a no-training contract and India-region processing: Gemini on Vertex AI in `asia-south1`, or Claude on Bedrock in Mumbai. Each one is a new value of `MEDISYNTH_EXTRACTOR` behind the same `Extractor` interface, so the prompt, response schema and scoring carry over.
