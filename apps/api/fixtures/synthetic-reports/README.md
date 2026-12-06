# Synthetic report fixtures

Sample Uploads with their answer keys, for `FixtureExtractor` (`medisynth.extraction`) and the
processing tests. Every patient, lab, clinic and doctor in them is fictional, and every page
says it is a synthetic test document.

They come from the synthetic report generator with seed 7 (see `tools/synthetic-reports/`):

```sh
python tools/synthetic-reports/generate.py --out <a folder outside the repo> --seed 7
```

and are a subset of its 24 Uploads, copied unchanged:

| File | Kind |
|---|---|
| `S001.pdf` | Digital lab report (lipid profile) |
| `S009.jpg` | Simulated phone photo of a lab report |
| `S015.pdf` | Printed prescription |
| `S018.pdf` | One Upload holding two lab reports and a prescription |
| `S023.pdf` | Discharge summary (no Findings) |

`FixtureExtractor` matches an Upload to a sample by the SHA-256 of the file as uploaded, so
never re-save or re-generate a sample without its answer key. To add one, copy a generated
`S###.<ext>` and its `S###.json` here together.
