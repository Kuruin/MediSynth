# Synthetic report generator

Generates fake Indian-style medical documents, each with a JSON answer key, for testing report extraction (see the corpus ticket, Kuruin/MediSynth#4). Every patient, lab, clinic and doctor is fictional, and every page carries a "synthetic test document" footer.

## Run

```sh
python tools/synthetic-reports/generate.py --out D:/MediSynth-corpus/synthetic --seed 7
```

Keep the output **outside this repo**. The same seed always produces the same corpus.

Needs `reportlab`, `pypdfium2`, `Pillow` and `numpy`.

## What it makes (24 Uploads, `S001`–`S024`)

| Kind | Count | Notes |
|---|---|---|
| Digital-PDF lab reports | 8 | 4 fictional labs, 3 layouts, 3 ways of printing flags (H/L, a flag column, `*`), and one lab that never flags |
| Simulated phone photos of lab reports | 6 | Perspective, tilt, uneven light, blur, creases, JPEG |
| Printed prescriptions | 3 | Generic medicine names, Indian dosing notation (`1-0-1`) |
| One Upload holding several Reports | 2 | 2 lab reports + 1 prescription in one PDF |
| One patient over time | 3 | HbA1c and LDL improving over 6 months, for Timeline and trend tests |
| Discharge summary | 1 | No Findings expected |
| Exact duplicate file | 1 | Byte-identical copy that must be rejected |

Test names vary as real labs print them ("Hb", "Haemoglobin", "HGB"), and so do date formats and reference-range styles.

## Answer key

`S###.json` follows the format on the corpus ticket, plus three fields that only a generator can know:

- `catalogue_test`: the canonical test name, for scoring normalisation
- `abnormal_vs_range`: whether the value is outside its range, even when the report doesn't flag it
- `synthetic: true`

`manifest.csv` lists every Upload with its counts.

## Limits

Synthetic layouts are cleaner than real reports, so they flatter every model. They don't cover Hindi or Marathi text (ReportLab can't shape Devanagari) or handwriting. Team-written prescriptions and public sample reports cover those gaps.
