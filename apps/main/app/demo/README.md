# /demo: Avishkar demo (throwaway)

The Avishkar demo for Dec 8. It isn't part of the wayfinder map: after the event, delete this folder and `scripts/build-demo-data.py`.

**At the venue (works with no Wi-Fi):** build once while you still have internet, because `next/font` downloads the fonts at build time. Then serve the build:

```powershell
npm run build --workspace main
npm run start --workspace main
```

Then open http://localhost:3000/demo.

**Demo script:** click **Use sample: 3 reports**, or pick `S020.pdf`, `S021.pdf` and `S022.pdf` from `D:/MediSynth-corpus/synthetic`. Then go Results (switch हिंदी / मराठी) → Timeline (HbA1c, LDL) → Doctor share → Emergency → Reset.

- All 24 synthetic uploads work. `S024` after `S001` shows the duplicate notice, and any other file is politely refused.
- Nothing is really OCR'd. A file is matched by name (or size) to the answer key in `_data/corpus.json`, which comes from the corpus JSON.
- The QR codes are pre-rendered SVGs holding plain text, so a phone shows them with no internet.
- The Hindi and Marathi text in `_lib/summary.ts` is hand-written. Have a native speaker check it.
- To rebuild the data, run `pip install segno`, then `python scripts/build-demo-data.py` (from `apps/main`).
