"""Generate a synthetic corpus of Indian-style medical documents for testing extraction.

Every patient, lab, clinic and doctor is fictional, and every page carries a
"synthetic test document" footer. For each Upload the script writes the file
(PDF or simulated phone photo) and a JSON answer key in the format described on
the corpus ticket (Kuruin/MediSynth#4), so extraction can be scored without
hand-labelling.

Usage:
    python generate.py --out D:/MediSynth-corpus/synthetic --seed 7

Needs: reportlab, pypdfium2, Pillow, numpy.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import shutil
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from io import BytesIO
from pathlib import Path

import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as rl_canvas

FOOTER = "Synthetic document generated for software testing. Not a real medical report."

# --------------------------------------------------------------------------- fonts


def register_fonts() -> tuple[str, str]:
    """Use Arial when available (for the micro sign), else Helvetica."""
    candidates = [Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/msttcorefonts"), Path("/Library/Fonts")]
    for d in candidates:
        reg, bold = d / "arial.ttf", d / "arialbd.ttf"
        if reg.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("Body", str(reg)))
            pdfmetrics.registerFont(TTFont("Body-Bold", str(bold)))
            return "Body", "Body-Bold"
    return "Helvetica", "Helvetica-Bold"


FONT, FONT_B = register_fonts()
MICRO = "\u00b5" if FONT == "Body" else "u"

# --------------------------------------------------------------------------- catalogue


@dataclass
class TestDef:
    canonical: str
    variants: list[str]
    unit: str
    low: float | None
    high: float | None
    decimals: int
    low_f: float | None = None  # female-specific range, if different
    high_f: float | None = None
    one_sided_label: str | None = None  # e.g. "Desirable"


def T(canonical, variants, unit, low, high, dec, low_f=None, high_f=None, label=None):
    return TestDef(canonical, variants, unit, low, high, dec, low_f, high_f, label)


PANELS: dict[str, tuple[str, list[TestDef]]] = {
    "cbc": ("COMPLETE BLOOD COUNT (CBC)", [
        T("Haemoglobin", ["Haemoglobin", "Hemoglobin", "Hb", "HGB", "Haemoglobin (Hb)"], "g/dL", 13.0, 17.0, 1, 12.0, 15.5),
        T("RBC count", ["RBC Count", "Total RBC Count", "Red Blood Cell Count", "RBC"], "million/cumm", 4.5, 5.5, 2, 3.8, 4.8),
        T("Packed cell volume", ["PCV", "Packed Cell Volume", "Haematocrit (PCV)", "HCT"], "%", 40.0, 50.0, 1, 36.0, 46.0),
        T("MCV", ["MCV", "Mean Corpuscular Volume"], "fL", 83.0, 101.0, 1),
        T("MCH", ["MCH", "Mean Corpuscular Hb"], "pg", 27.0, 32.0, 1),
        T("MCHC", ["MCHC"], "g/dL", 31.5, 34.5, 1),
        T("Total WBC count", ["Total WBC Count", "TLC", "Total Leucocyte Count", "WBC Count"], "cells/cumm", 4000, 11000, 0),
        T("Neutrophils", ["Neutrophils", "Polymorphs", "Neutrophils %"], "%", 40.0, 80.0, 0),
        T("Lymphocytes", ["Lymphocytes", "Lymphocytes %"], "%", 20.0, 40.0, 0),
        T("Eosinophils", ["Eosinophils", "Eosinophils %"], "%", 1.0, 6.0, 0),
        T("Monocytes", ["Monocytes", "Monocytes %"], "%", 2.0, 10.0, 0),
        T("Platelet count", ["Platelet Count", "Platelets", "PLT"], "lakhs/cumm", 1.5, 4.5, 2),
    ]),
    "lipid": ("LIPID PROFILE", [
        T("Total cholesterol", ["Total Cholesterol", "Cholesterol, Total", "S. Cholesterol"], "mg/dL", None, 200, 0, label="Desirable"),
        T("Triglycerides", ["Triglycerides", "S. Triglycerides", "TG"], "mg/dL", None, 150, 0, label="Normal"),
        T("HDL cholesterol", ["HDL Cholesterol", "HDL-C", "Cholesterol - HDL"], "mg/dL", 40, None, 0),
        T("LDL cholesterol", ["LDL Cholesterol", "LDL-C (Calculated)", "Cholesterol - LDL"], "mg/dL", None, 100, 0, label="Optimal"),
        T("VLDL cholesterol", ["VLDL Cholesterol", "VLDL"], "mg/dL", 2, 30, 0),
    ]),
    "diabetes": ("DIABETES PROFILE", [
        T("Fasting blood glucose", ["Fasting Blood Sugar", "FBS", "Glucose - Fasting", "Plasma Glucose (F)"], "mg/dL", 70, 100, 0),
        T("Post-prandial blood glucose", ["Post Prandial Blood Sugar", "PPBS", "Glucose - PP", "Plasma Glucose (PP)"], "mg/dL", 70, 140, 0),
        T("HbA1c", ["HbA1c", "Glycosylated Haemoglobin", "Glycated Hb (HbA1c)"], "%", None, 5.7, 1, label="Non-diabetic"),
    ]),
    "thyroid": ("THYROID FUNCTION TEST", [
        T("T3 total", ["T3", "Total T3", "Triiodothyronine (T3)"], "ng/dL", 80, 200, 0),
        T("T4 total", ["T4", "Total T4", "Thyroxine (T4)"], f"{MICRO}g/dL", 5.1, 14.1, 1),
        T("TSH", ["TSH", "Thyroid Stimulating Hormone", "TSH (Ultrasensitive)"], f"{MICRO}IU/mL", 0.27, 4.2, 2),
    ]),
    "lft": ("LIVER FUNCTION TEST", [
        T("Bilirubin total", ["Bilirubin Total", "S. Bilirubin (Total)", "Total Bilirubin"], "mg/dL", 0.3, 1.2, 2),
        T("Bilirubin direct", ["Bilirubin Direct", "Direct Bilirubin", "Conjugated Bilirubin"], "mg/dL", 0.0, 0.3, 2),
        T("AST (SGOT)", ["SGOT", "AST (SGOT)", "Aspartate Aminotransferase"], "U/L", 0, 40, 0),
        T("ALT (SGPT)", ["SGPT", "ALT (SGPT)", "Alanine Aminotransferase"], "U/L", 0, 41, 0),
        T("Alkaline phosphatase", ["Alkaline Phosphatase", "ALP", "S. Alk. Phosphatase"], "U/L", 40, 129, 0),
        T("Total protein", ["Total Protein", "S. Protein (Total)"], "g/dL", 6.4, 8.3, 1),
        T("Albumin", ["Albumin", "S. Albumin"], "g/dL", 3.5, 5.2, 1),
    ]),
    "kft": ("KIDNEY FUNCTION TEST", [
        T("Urea", ["Blood Urea", "Urea", "S. Urea"], "mg/dL", 17, 43, 0),
        T("Creatinine", ["Creatinine", "S. Creatinine", "Serum Creatinine"], "mg/dL", 0.7, 1.3, 2, 0.6, 1.1),
        T("Uric acid", ["Uric Acid", "S. Uric Acid"], "mg/dL", 3.5, 7.2, 1, 2.6, 6.0),
        T("Sodium", ["Sodium", "S. Sodium (Na+)", "Na"], "mmol/L", 136, 145, 0),
        T("Potassium", ["Potassium", "S. Potassium (K+)", "K"], "mmol/L", 3.5, 5.1, 1),
    ]),
    "vitamins": ("VITAMIN PROFILE", [
        T("Vitamin D (25-OH)", ["25-OH Vitamin D", "Vitamin D Total (25-Hydroxy)", "Vit. D3"], "ng/mL", 30, 100, 1),
        T("Vitamin B12", ["Vitamin B12", "Cyanocobalamin (B12)", "Vit. B12"], "pg/mL", 211, 911, 0),
    ]),
}

MEDICINES = [
    ("Tab.", "Metformin", "500 mg", ["1-0-1", "1-0-0"], "after food"),
    ("Tab.", "Glimepiride", "1 mg", ["1-0-0"], "before breakfast"),
    ("Tab.", "Atorvastatin", "10 mg", ["0-0-1"], "at night"),
    ("Tab.", "Telmisartan", "40 mg", ["1-0-0"], "morning"),
    ("Tab.", "Amlodipine", "5 mg", ["1-0-0", "0-0-1"], ""),
    ("Tab.", "Levothyroxine", "50 mcg", ["1-0-0"], "empty stomach"),
    ("Tab.", "Pantoprazole", "40 mg", ["1-0-0"], "before breakfast"),
    ("Cap.", "Vitamin D3", "60000 IU", ["once a week"], "with milk"),
    ("Tab.", "Paracetamol", "650 mg", ["1-1-1", "SOS"], "after food"),
    ("Tab.", "Clopidogrel", "75 mg", ["0-1-0"], "after lunch"),
    ("Tab.", "Aspirin", "75 mg", ["0-1-0"], "after lunch"),
    ("Tab.", "Cetirizine", "10 mg", ["0-0-1"], "at night"),
    ("Cap.", "Amoxicillin", "500 mg", ["1-1-1"], "after food"),
]
DURATIONS = ["5 days", "7 days", "15 days", "1 month", "3 months", "continue"]

MALE = ["Rohan", "Amit", "Suresh", "Vikram", "Prakash", "Nitin", "Sanjay", "Arjun", "Mahesh", "Rahul"]
FEMALE = ["Priya", "Sunita", "Anjali", "Kavita", "Meera", "Pooja", "Neha", "Lata", "Asha", "Shweta"]
SURNAMES = ["Kulkarni", "Deshpande", "Patil", "Joshi", "Sharma", "Verma", "Iyer", "Nair", "Shinde", "Gupta", "Pawar", "Rao"]
DOCTORS = ["Dr. A. Deshmukh", "Dr. S. Mehta", "Dr. R. Bhosale", "Dr. K. Menon", "Dr. P. Chavan", "Dr. N. Agarwal"]

LABS = [
    {"name": "SANJEEVANI DIAGNOSTICS", "tag": "Pathology | Biochemistry | Haematology", "city": "Shivaji Nagar, Pune 411005", "style": "boxed", "flag": "HL"},
    {"name": "Nirmal Path Lab", "tag": "NABL-style quality systems (fictional)", "city": "Dharampeth, Nagpur 440010", "style": "plain", "flag": "column"},
    {"name": "CarePoint Clinical Laboratory", "tag": "Your health, our priority", "city": "College Road, Nashik 422005", "style": "compact", "flag": "star"},
    {"name": "AROHA HEALTH LABS", "tag": "Diagnostics & Wellness", "city": "Andheri (E), Mumbai 400069", "style": "boxed", "flag": "none"},
]
CLINICS = [
    {"name": "Shree Clinic", "doctor": "Dr. R. Bhosale", "deg": "MBBS, MD (Medicine)", "city": "Kothrud, Pune"},
    {"name": "Jeevan Family Clinic", "doctor": "Dr. K. Menon", "deg": "MBBS, DNB (Family Medicine)", "city": "Sadar, Nagpur"},
    {"name": "City Diabetes & Heart Care", "doctor": "Dr. S. Mehta", "deg": "MD, DM (Endocrinology)", "city": "Thane (W)"},
]

# --------------------------------------------------------------------------- data model


@dataclass
class Patient:
    name: str
    age: int
    sex: str  # "M" / "F"


@dataclass
class ReportKey:
    report_type: str
    report_date: str
    pages: list[int]
    patient_as_printed: dict
    findings: list[dict] = field(default_factory=list)
    medications: list[dict] = field(default_factory=list)


def make_patient(rng: random.Random) -> Patient:
    sex = rng.choice("MF")
    first = rng.choice(MALE if sex == "M" else FEMALE)
    return Patient(f"{first} {rng.choice(SURNAMES)}", rng.randint(22, 78), sex)


def fmt(v: float, dec: int) -> str:
    return f"{v:.{dec}f}" if dec else f"{int(round(v))}"


def range_text(t: TestDef, sex: str, rng: random.Random) -> tuple[str, float | None, float | None]:
    lo, hi = t.low, t.high
    if sex == "F" and t.low_f is not None:
        lo, hi = t.low_f, t.high_f
    d = t.decimals
    if lo is None:
        txt = rng.choice([f"< {fmt(hi, d)}", f"{t.one_sided_label}: < {fmt(hi, d)}" if t.one_sided_label else f"<{fmt(hi, d)}"])
    elif hi is None:
        txt = rng.choice([f"> {fmt(lo, d)}", f">{fmt(lo, d)}"])
    else:
        txt = rng.choice([f"{fmt(lo, d)} - {fmt(hi, d)}", f"{fmt(lo, d)}-{fmt(hi, d)}", f"({fmt(lo, d)} - {fmt(hi, d)})"])
    return txt, lo, hi


def sample_value(lo, hi, dec, rng: random.Random, abnormal: bool, target: float | None = None) -> float:
    if target is not None:
        return round(target, dec)
    if lo is None:
        lo = hi * 0.55
    if hi is None:
        hi = lo * 1.8
    span = hi - lo
    if not abnormal:
        v = rng.uniform(lo + span * 0.1, hi - span * 0.1)
    elif rng.random() < 0.5 and lo > 0:
        v = lo - span * rng.uniform(0.08, 0.35)
    else:
        v = hi + span * rng.uniform(0.08, 0.45)
    return round(max(v, 0.0), dec)


def is_abnormal(v, lo, hi) -> str | None:
    if lo is not None and v < lo:
        return "L"
    if hi is not None and v > hi:
        return "H"
    return None


# --------------------------------------------------------------------------- drawing

W, H = A4


def footer(c):
    c.setFont(FONT, 6.5)
    c.setFillColorRGB(0.45, 0.45, 0.45)
    c.drawCentredString(W / 2, 8 * mm, FOOTER)
    c.setFillColorRGB(0, 0, 0)


def draw_lab_page(c, lab, patient: Patient, dt: datetime, panels: list[str], rng, overrides=None) -> list[dict]:
    """Draw one lab report page; return the findings exactly as printed."""
    overrides = overrides or {}
    findings = []
    # header
    c.setFont(FONT_B, 17)
    c.drawString(18 * mm, H - 22 * mm, lab["name"])
    c.setFont(FONT, 8.5)
    c.drawString(18 * mm, H - 27 * mm, lab["tag"])
    c.drawString(18 * mm, H - 31 * mm, lab["city"] + "  |  Ph: 0000-000000 (fictional)")
    c.setLineWidth(1.2)
    c.line(18 * mm, H - 34 * mm, W - 18 * mm, H - 34 * mm)
    # patient block
    title = "Mr." if patient.sex == "M" else "Ms."
    collected = dt
    reported = dt + timedelta(hours=rng.randint(4, 30))
    date_fmt = rng.choice(["%d/%m/%Y %H:%M", "%d-%b-%Y %I:%M %p", "%d.%m.%Y %H:%M"])
    rows = [
        ("Patient Name", f"{title} {patient.name}", "Sample ID", f"SYN{rng.randint(100000, 999999)}"),
        ("Age / Sex", f"{patient.age} Y / {'Male' if patient.sex == 'M' else 'Female'}", "Collected", collected.strftime(date_fmt)),
        ("Ref. By", rng.choice(DOCTORS), "Reported", reported.strftime(date_fmt)),
    ]
    y = H - 41 * mm
    for a, b, k, v in rows:
        c.setFont(FONT_B, 8.5); c.drawString(18 * mm, y, a)
        c.setFont(FONT, 8.5); c.drawString(45 * mm, y, ": " + b)
        c.setFont(FONT_B, 8.5); c.drawString(118 * mm, y, k)
        c.setFont(FONT, 8.5); c.drawString(140 * mm, y, ": " + v)
        y -= 5 * mm
    c.setLineWidth(0.5)
    c.line(18 * mm, y + 1 * mm, W - 18 * mm, y + 1 * mm)
    y -= 6 * mm

    style, flag_style = lab["style"], lab["flag"]
    cols = {"boxed": (18, 95, 128, 152), "plain": (18, 92, 120, 148), "compact": (18, 88, 112, 140)}[style]
    x_test, x_val, x_unit, x_ref = [v * mm for v in cols]
    heads = {"boxed": ("Test Description", "Result", "Unit", "Biological Ref. Interval"),
             "plain": ("TEST", "VALUE", "UNITS", "REFERENCE RANGE"),
             "compact": ("Investigation", "Observed Value", "Units", "Reference Range")}[style]

    for key in panels:
        ptitle, tests = PANELS[key]
        c.setFont(FONT_B, 10.5)
        c.drawCentredString(W / 2, y, ptitle)
        y -= 6 * mm
        c.setFont(FONT_B, 8.5)
        for x, h in zip((x_test, x_val, x_unit, x_ref), heads):
            c.drawString(x, y, h)
        if flag_style == "column":
            c.drawString(185 * mm, y, "FLAG")
        if style == "boxed":
            c.rect(16 * mm, y - 2 * mm, W - 32 * mm, 6.5 * mm, stroke=1, fill=0)
        y -= 6 * mm
        chosen = tests if len(tests) <= 7 else rng.sample(tests, k=rng.randint(7, len(tests)))
        chosen = [t for t in tests if t in chosen]  # keep panel order
        for t in chosen:
            name = rng.choice(t.variants)
            rtxt, lo, hi = range_text(t, patient.sex, rng)
            target = overrides.get(t.canonical)
            v = sample_value(lo, hi, t.decimals, rng, rng.random() < 0.3, target)
            vtxt = fmt(v, t.decimals)
            ab = is_abnormal(v, lo, hi)
            printed_flag = ab is not None and flag_style != "none"
            c.setFont(FONT, 8.8)
            c.drawString(x_test, y, name)
            if style == "plain":
                c.setDash(1, 2); c.setLineWidth(0.3)
                c.line(x_test + c.stringWidth(name, FONT, 8.8) + 2, y, x_val - 3, y)
                c.setDash(); c.setLineWidth(0.5)
            shown = vtxt
            if printed_flag and flag_style == "HL":
                shown = f"{vtxt} {ab}"
            elif printed_flag and flag_style == "star":
                shown = f"{vtxt}*"
            c.setFont(FONT_B if printed_flag else FONT, 8.8)
            c.drawString(x_val, y, shown)
            c.setFont(FONT, 8.8)
            c.drawString(x_unit, y, t.unit)
            c.drawString(x_ref, y, rtxt)
            if printed_flag and flag_style == "column":
                c.setFont(FONT_B, 8.8)
                c.drawString(185 * mm, y, "High" if ab == "H" else "Low")
            if style == "boxed":
                c.setLineWidth(0.2)
                c.line(16 * mm, y - 2 * mm, W - 16 * mm, y - 2 * mm)
                c.setLineWidth(0.5)
            findings.append({
                "test_as_printed": name, "value": vtxt, "unit": t.unit, "range_as_printed": rtxt,
                "flagged_on_report": printed_flag, "catalogue_test": t.canonical,
                "abnormal_vs_range": ab is not None,
            })
            y -= 5.6 * mm
        y -= 5 * mm
    # sign-off
    if flag_style == "star":
        c.setFont(FONT, 7.5); c.drawString(18 * mm, y, "* Value outside the biological reference interval.")
        y -= 5 * mm
    c.setFont(FONT, 8)
    c.drawString(18 * mm, 30 * mm, "--- End of Report ---")
    c.drawRightString(W - 18 * mm, 24 * mm, "Dr. M. Kale (fictional), MD Pathology")
    c.drawRightString(W - 18 * mm, 20 * mm, "Consultant Pathologist")
    footer(c)
    return findings


def draw_prescription_page(c, clinic, patient: Patient, dt: datetime, rng) -> list[dict]:
    c.setFont(FONT_B, 16)
    c.drawString(18 * mm, H - 22 * mm, clinic["name"])
    c.setFont(FONT_B, 11)
    c.drawString(18 * mm, H - 29 * mm, clinic["doctor"] + " (fictional)")
    c.setFont(FONT, 8.5)
    c.drawString(18 * mm, H - 34 * mm, f"{clinic['deg']}  |  Reg. No. SYN-{rng.randint(10000, 99999)}  |  {clinic['city']}")
    c.setLineWidth(1)
    c.line(18 * mm, H - 37 * mm, W - 18 * mm, H - 37 * mm)
    c.setFont(FONT, 9.5)
    date_txt = dt.strftime(rng.choice(["%d/%m/%Y", "%d-%m-%Y", "%d %b %Y"]))
    c.drawString(18 * mm, H - 45 * mm, f"Name: {patient.name}    Age/Sex: {patient.age}/{patient.sex}")
    c.drawRightString(W - 18 * mm, H - 45 * mm, f"Date: {date_txt}")
    bp = f"{rng.randint(110, 160)}/{rng.randint(70, 100)} mmHg"
    c.drawString(18 * mm, H - 52 * mm, f"BP: {bp}    Wt: {rng.randint(48, 95)} kg")
    c.setFont(FONT_B, 22)
    c.drawString(18 * mm, H - 66 * mm, "Rx")
    meds = []
    y = H - 76 * mm
    for i, (form, name, strength, freqs, note) in enumerate(rng.sample(MEDICINES, k=rng.randint(2, 5)), start=1):
        freq, dur = rng.choice(freqs), rng.choice(DURATIONS)
        line = f"{i}. {form} {name} {strength}"
        c.setFont(FONT_B, 10.5)
        c.drawString(24 * mm, y, line)
        c.setFont(FONT, 9.5)
        detail = f"{freq}  {('(' + note + ')') if note else ''}  x {dur}"
        c.drawString(30 * mm, y - 5 * mm, detail)
        meds.append({"name_as_printed": f"{form} {name} {strength}", "dose": strength, "frequency": freq,
                     "duration": dur, "instructions": note})
        y -= 13 * mm
    follow = dt + timedelta(days=rng.choice([7, 15, 30, 90]))
    c.setFont(FONT, 9.5)
    c.drawString(18 * mm, y - 4 * mm, "Advice: Low salt, low sugar diet. Walk 30 min daily.")
    c.drawString(18 * mm, y - 10 * mm, f"Follow-up on: {follow.strftime('%d/%m/%Y')}")
    c.drawRightString(W - 18 * mm, 28 * mm, "Signature")
    footer(c)
    return meds


def draw_discharge_page(c, patient: Patient, dt: datetime, rng) -> None:
    c.setFont(FONT_B, 15)
    c.drawString(18 * mm, H - 22 * mm, "SAHYADRI CITY HOSPITAL (fictional)")
    c.setFont(FONT_B, 12)
    c.drawCentredString(W / 2, H - 34 * mm, "DISCHARGE SUMMARY")
    c.setFont(FONT, 9.5)
    adm = dt - timedelta(days=rng.randint(3, 7))
    lines = [
        f"Patient: {patient.name}    Age/Sex: {patient.age}/{patient.sex}    IPD No: SYN{rng.randint(1000, 9999)}",
        f"Date of admission: {adm.strftime('%d/%m/%Y')}    Date of discharge: {dt.strftime('%d/%m/%Y')}",
        "", "Diagnosis: Community acquired pneumonia (right lower lobe). Type 2 diabetes mellitus.",
        "", "History: Fever with cough for 5 days, breathlessness for 2 days.",
        "Course in hospital: Treated with IV antibiotics, nebulisation and insulin sliding scale.",
        "Patient improved symptomatically; afebrile for 48 hours prior to discharge.",
        "", "Condition at discharge: Stable.",
        "", "Medications on discharge:",
        "  1. Tab. Amoxicillin-Clavulanate 625 mg  1-0-1 x 5 days",
        "  2. Tab. Metformin 500 mg  1-0-1  continue",
        "  3. Tab. Paracetamol 650 mg  SOS for fever",
        "", "Follow-up: OPD after 1 week with CBC and chest X-ray.",
    ]
    y = H - 46 * mm
    for ln in lines:
        c.drawString(18 * mm, y, ln)
        y -= 6 * mm
    c.drawRightString(W - 18 * mm, 28 * mm, "Consultant Physician (fictional)")
    footer(c)


# --------------------------------------------------------------------------- photo simulation


def perspective_coeffs(src, dst):
    a = []
    for (x, y), (u, v) in zip(dst, src):
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    A = np.array(a, dtype=float)
    B = np.array(src, dtype=float).reshape(8)
    return np.linalg.solve(A, B).tolist()


def pdf_page_to_image(pdf_bytes: bytes, page: int = 0, dpi: int = 160) -> Image.Image:
    doc = pdfium.PdfDocument(pdf_bytes)
    return doc[page].render(scale=dpi / 72).to_pil().convert("RGB")


def simulate_photo(img: Image.Image, rng: random.Random) -> Image.Image:
    w, h = img.size
    pad = int(w * 0.08)
    bg_tone = rng.choice([(120, 95, 70), (90, 90, 95), (160, 150, 135)])
    canvas = Image.new("RGB", (w + 2 * pad, h + 2 * pad), bg_tone)
    noise = np.random.default_rng(rng.randint(0, 10**6)).normal(0, 12, (canvas.size[1], canvas.size[0], 1))
    canvas = Image.fromarray(np.clip(np.asarray(canvas, dtype=float) + noise, 0, 255).astype(np.uint8))
    canvas.paste(img, (pad, pad))
    # crease
    if rng.random() < 0.5:
        d = ImageDraw.Draw(canvas, "RGBA")
        yy = pad + int(h * rng.uniform(0.3, 0.7))
        d.rectangle([pad, yy - 2, pad + w, yy + 2], fill=(0, 0, 0, 28))
    W2, H2 = canvas.size
    j = lambda: rng.uniform(-0.05, 0.05)
    src = [(0, 0), (W2, 0), (W2, H2), (0, H2)]
    dst = [(W2 * j(), H2 * j()), (W2 * (1 + j()), H2 * j()), (W2 * (1 + j()), H2 * (1 + j())), (W2 * j(), H2 * (1 + j()))]
    canvas = canvas.transform((W2, H2), Image.PERSPECTIVE, perspective_coeffs(src, dst), Image.BICUBIC, fillcolor=bg_tone)
    canvas = canvas.rotate(rng.uniform(-4, 4), resample=Image.BICUBIC, expand=False, fillcolor=bg_tone)
    # uneven light
    arr = np.asarray(canvas, dtype=float)
    gx = np.linspace(rng.uniform(0.6, 1.0), rng.uniform(0.85, 1.1), arr.shape[1])
    gy = np.linspace(rng.uniform(0.75, 1.05), rng.uniform(0.7, 1.05), arr.shape[0])
    arr = arr * np.outer(gy, gx)[..., None]
    canvas = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if rng.random() < 0.6:
        canvas = canvas.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 1.3)))
    scale = rng.uniform(0.7, 0.9)
    return canvas.resize((int(W2 * scale), int(H2 * scale)), Image.LANCZOS)


# --------------------------------------------------------------------------- uploads


class Corpus:
    def __init__(self, out: Path, seed: int):
        self.out = out
        self.rng = random.Random(seed)
        self.n = 0
        self.manifest: list[dict] = []
        out.mkdir(parents=True, exist_ok=True)

    def next_id(self) -> str:
        self.n += 1
        return f"S{self.n:03d}"

    def rand_dt(self, start=date(2025, 1, 1), days=680) -> datetime:
        d = start + timedelta(days=self.rng.randint(0, days))
        return datetime(d.year, d.month, d.day, self.rng.randint(7, 11), self.rng.choice([0, 10, 20, 30, 45]))

    def save(self, uid: str, kind: str, ext: str, data: bytes, reports: list[ReportKey], notes: str = "", languages=("en",)):
        (self.out / f"{uid}.{ext}").write_bytes(data)
        key = {"upload_id": uid, "kind": kind, "synthetic": True, "languages": list(languages),
               "reports": [r.__dict__ for r in reports], "notes": notes}
        (self.out / f"{uid}.json").write_text(json.dumps(key, indent=2, ensure_ascii=False), encoding="utf-8")
        nf = sum(len(r.findings) for r in reports)
        nm = sum(len(r.medications) for r in reports)
        self.manifest.append({"upload_id": uid, "kind": kind, "file": f"{uid}.{ext}", "reports": len(reports),
                              "findings": nf, "medications": nm, "notes": notes})

    def lab_pdf(self, patient, dt, panels, lab=None, overrides=None) -> tuple[bytes, ReportKey]:
        lab = lab or self.rng.choice(LABS)
        buf = BytesIO()
        c = rl_canvas.Canvas(buf, pagesize=A4)
        c.setTitle("Lab report")
        f = draw_lab_page(c, lab, patient, dt, panels, self.rng, overrides)
        c.showPage(); c.save()
        return buf.getvalue(), ReportKey("lab_report", dt.date().isoformat(), [1], patient.__dict__, findings=f)

    def rx_pdf(self, patient, dt) -> tuple[bytes, ReportKey]:
        buf = BytesIO()
        c = rl_canvas.Canvas(buf, pagesize=A4)
        m = draw_prescription_page(c, self.rng.choice(CLINICS), patient, dt, self.rng)
        c.showPage(); c.save()
        return buf.getvalue(), ReportKey("prescription", dt.date().isoformat(), [1], patient.__dict__, medications=m)

    def random_panels(self) -> list[str]:
        return self.rng.choice([["cbc"], ["lipid"], ["diabetes"], ["thyroid"], ["lft"], ["kft"], ["diabetes", "lipid"],
                                ["lft", "kft"], ["thyroid", "vitamins"], ["diabetes", "vitamins"]])

    # -- kinds
    def digital_lab(self, k: int):
        for _ in range(k):
            p, dt = make_patient(self.rng), self.rand_dt()
            pdf, rep = self.lab_pdf(p, dt, self.random_panels(), lab=LABS[self.n % len(LABS)])
            self.save(self.next_id(), "digital_pdf_lab_report", "pdf", pdf, [rep])

    def photo_lab(self, k: int):
        for _ in range(k):
            p, dt = make_patient(self.rng), self.rand_dt()
            pdf, rep = self.lab_pdf(p, dt, self.random_panels())
            img = simulate_photo(pdf_page_to_image(pdf), self.rng)
            buf = BytesIO(); img.save(buf, "JPEG", quality=self.rng.randint(68, 85))
            self.save(self.next_id(), "photo_lab_report", "jpg", buf.getvalue(), [rep], notes="simulated phone photo")

    def printed_rx(self, k: int):
        for _ in range(k):
            pdf, rep = self.rx_pdf(make_patient(self.rng), self.rand_dt())
            self.save(self.next_id(), "printed_prescription", "pdf", pdf, [rep])

    def multi_report(self, k: int):
        for _ in range(k):
            p, dt = make_patient(self.rng), self.rand_dt()
            lab = self.rng.choice(LABS)
            buf = BytesIO()
            c = rl_canvas.Canvas(buf, pagesize=A4)
            reps = []
            for page, panels in enumerate([["cbc"], self.rng.choice([["lipid"], ["diabetes"], ["kft"]])], start=1):
                f = draw_lab_page(c, lab, p, dt, panels, self.rng)
                c.showPage()
                reps.append(ReportKey("lab_report", dt.date().isoformat(), [page], p.__dict__, findings=f))
            rx_dt = dt + timedelta(days=self.rng.randint(1, 4))
            m = draw_prescription_page(c, self.rng.choice(CLINICS), p, rx_dt, self.rng)
            c.showPage(); c.save()
            reps.append(ReportKey("prescription", rx_dt.date().isoformat(), [3], p.__dict__, medications=m))
            self.save(self.next_id(), "multi_report_pdf", "pdf", buf.getvalue(), reps,
                      notes="one Upload holding two lab reports and a prescription")

    def series(self):
        p = Patient(f"{self.rng.choice(MALE)} {self.rng.choice(SURNAMES)}", 54, "M")
        lab = LABS[0]
        start = self.rand_dt(days=200)
        for i, (a1c, ldl) in enumerate([(7.8, 148), (7.1, 126), (6.4, 104)]):
            dt = start + timedelta(days=90 * i)
            pdf, rep = self.lab_pdf(p, dt, ["diabetes", "lipid"], lab=lab,
                                    overrides={"HbA1c": a1c, "LDL cholesterol": ldl})
            self.save(self.next_id(), "digital_pdf_lab_report", "pdf", pdf, [rep],
                      notes=f"series {i + 1}/3 for one patient: HbA1c and LDL improving")

    def discharge(self):
        p, dt = make_patient(self.rng), self.rand_dt()
        buf = BytesIO()
        c = rl_canvas.Canvas(buf, pagesize=A4)
        draw_discharge_page(c, p, dt, self.rng)
        c.showPage(); c.save()
        self.save(self.next_id(), "discharge_summary", "pdf", buf.getvalue(),
                  [ReportKey("discharge_summary", dt.date().isoformat(), [1], p.__dict__)],
                  notes="no Findings expected; tests classification and Patient summary only")

    def duplicate(self):
        src = next(m for m in self.manifest if m["kind"] == "digital_pdf_lab_report")
        uid = self.next_id()
        shutil.copyfile(self.out / src["file"], self.out / f"{uid}.pdf")
        key = json.loads((self.out / f"{src['upload_id']}.json").read_text(encoding="utf-8"))
        key.update(upload_id=uid, kind="exact_duplicate", notes=f"byte-identical copy of {src['upload_id']}; must be rejected")
        (self.out / f"{uid}.json").write_text(json.dumps(key, indent=2, ensure_ascii=False), encoding="utf-8")
        self.manifest.append({**src, "upload_id": uid, "kind": "exact_duplicate", "file": f"{uid}.pdf",
                              "notes": f"duplicate of {src['upload_id']}"})

    def write_manifest(self):
        with open(self.out / "manifest.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(self.manifest[0].keys()))
            w.writeheader(); w.writerows(self.manifest)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, type=Path, help="output folder (keep it outside the repo)")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    cp = Corpus(a.out, a.seed)
    cp.digital_lab(8)
    cp.photo_lab(6)
    cp.printed_rx(3)
    cp.multi_report(2)
    cp.series()
    cp.discharge()
    cp.duplicate()
    cp.write_manifest()
    print(f"Wrote {len(cp.manifest)} Uploads to {a.out}")


if __name__ == "__main__":
    main()
