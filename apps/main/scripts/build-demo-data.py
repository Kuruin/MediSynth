"""Build the data for the throwaway Avishkar demo route (app/demo).

Run from apps/main (needs `pip install segno` for the QR codes):
    python scripts/build-demo-data.py [corpus_dir]

Reads only the synthetic corpus JSON (fake reports) and writes
app/demo/_data/corpus.json. The demo page never touches the network.
"""

import glob
import hashlib
import json
import os
import re
import sys

import segno

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "demo", "_data", "corpus.json")
CORPUS = sys.argv[1] if len(sys.argv) > 1 else "D:/MediSynth-corpus/synthetic"


def clean_range(text):
    """'Normal: < 150' -> '< 150'; '(70 - 100)' -> '70 – 100'."""
    t = re.sub(r"^[A-Za-z\- ]+:\s*", "", text.strip())
    t = t.strip("() ")
    t = re.sub(r"\s*-\s*", " – ", t)
    t = re.sub(r"([<>])\s*", r"\1 ", t)
    return t


def parse_range(text):
    t = clean_range(text)
    m = re.match(r"^([\d.]+) – ([\d.]+)$", t)
    if m:
        return float(m.group(1)), float(m.group(2))
    m = re.match(r"^< ([\d.]+)$", t)
    if m:
        return None, float(m.group(1))
    m = re.match(r"^> ([\d.]+)$", t)
    if m:
        return float(m.group(1)), None
    return None, None


def finding(f):
    lo, hi = parse_range(f["range_as_printed"])
    try:
        v = float(f["value"])
    except ValueError:
        v = None
    status = "normal"
    if f["abnormal_vs_range"]:
        if hi is not None and v is not None and v > hi:
            status = "high"
        elif lo is not None and v is not None and v < lo:
            status = "low"
        else:
            status = "high"
    return {
        "test": f["catalogue_test"],
        "printed": f["test_as_printed"],
        "value": f["value"],
        "num": v,
        "unit": f["unit"],
        "range": clean_range(f["range_as_printed"]),
        "lo": lo,
        "hi": hi,
        "status": status,
    }


def signature(d):
    blob = json.dumps(
        [
            [r["report_date"], r["patient_as_printed"], r["findings"], r["medications"]]
            for r in d["reports"]
        ],
        sort_keys=True,
    )
    return hashlib.sha1(blob.encode()).hexdigest()[:12]


uploads = {}
for path in sorted(glob.glob(os.path.join(CORPUS, "S*.json"))):
    d = json.load(open(path, encoding="utf-8"))
    uid = d["upload_id"]
    src = [p for p in glob.glob(os.path.join(CORPUS, uid + ".*")) if not p.endswith(".json")][0]
    uploads[uid] = {
        "id": uid,
        "kind": d["kind"],
        "file": os.path.basename(src),
        "size": os.path.getsize(src),
        "sig": signature(d),
        "reports": [
            {
                "type": r["report_type"],
                "date": r["report_date"],
                "patient": r["patient_as_printed"],
                "findings": [finding(f) for f in r.get("findings", [])],
                "meds": r.get("medications", []),
            }
            for r in d["reports"]
        ],
    }


def fmt_date(iso):
    y, m, dd = iso.split("-")
    months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    return f"{int(dd)} {months[int(m) - 1]} {y}"


# One doctor-share and one emergency QR per patient, holding plain text so a
# phone camera shows it with no internet.
patients = {}
for u in uploads.values():
    if u["kind"] == "exact_duplicate":
        continue
    for r in u["reports"]:
        p = r["patient"]
        patients.setdefault(p["name"], {"p": p, "reports": []})["reports"].append(r)

qr = {}
for name, info in patients.items():
    p = info["p"]
    reps = sorted(info["reports"], key=lambda r: r["date"])
    series = {}
    for r in reps:
        for f in r["findings"]:
            series.setdefault(f["test"], []).append((r["date"], f))
    lines = [
        "MediSynth - doctor view (DEMO, synthetic data)",
        f"{p['name']}, {p['age']}{p['sex']}",
        f"{len(reps)} report(s), {fmt_date(reps[0]['date'])} to {fmt_date(reps[-1]['date'])}",
        "",
        "Out of range on latest result:",
    ]
    flagged = [(t, s) for t, s in series.items() if s[-1][1]["status"] != "normal"]
    for t, s in flagged:
        f = s[-1][1]
        trend = ""
        if len(s) > 1:
            trend = " (earlier: " + ", ".join(x[1]["value"] for x in s[:-1]) + ")"
        lines.append(f"- {t}: {f['value']} {f['unit']} {f['status'].upper()}{trend}")
    if not flagged:
        lines.append("- none")
    meds = [m["name_as_printed"] for r in reps for m in r["meds"]]
    if meds:
        lines += ["", "Medicines on file:"] + [f"- {m}" for m in dict.fromkeys(meds)]
    share_text = "\n".join(lines)

    emer = [
        "MEDISYNTH EMERGENCY CARD (DEMO)",
        f"{p['name']}, {p['age']}{p['sex']}",
        "Blood group: not on reports",
        "Allergies: not on reports",
    ]
    if flagged:
        emer.append("Watch: " + "; ".join(f"{t} {s[-1][1]['value']} {s[-1][1]['unit']}" for t, s in flagged[:4]))
    if meds:
        emer.append("Meds: " + ", ".join(dict.fromkeys(meds)))
    emer_text = "\n".join(emer)

    qr[name] = {
        "shareText": share_text,
        "shareSvg": segno.make(share_text, error="m").svg_inline(scale=4, border=2, dark="#202020"),
        "emerSvg": segno.make(emer_text, error="m").svg_inline(scale=4, border=2, dark="#202020"),
    }

with open(OUT, "w", encoding="utf-8") as fh:
    json.dump({"uploads": uploads, "qr": qr}, fh, ensure_ascii=False)
print(f"wrote {os.path.normpath(OUT)}: {len(uploads)} uploads, {len(qr)} patients")
