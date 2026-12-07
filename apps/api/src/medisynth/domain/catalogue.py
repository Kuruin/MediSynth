"""The Catalogue (GLOSSARY: Catalogue test): MediSynth's fixed list of lab tests.

A Finding matched to one of these names can be trended over time. The names are the canonical
names of the synthetic corpus (``tools/synthetic-reports/generate.py``, ``PANELS``).
"""

CATALOGUE_TESTS: frozenset[str] = frozenset(
    {
        # Complete blood count
        "Haemoglobin",
        "RBC count",
        "Packed cell volume",
        "MCV",
        "MCH",
        "MCHC",
        "Total WBC count",
        "Neutrophils",
        "Lymphocytes",
        "Eosinophils",
        "Monocytes",
        "Platelet count",
        # Lipid profile
        "Total cholesterol",
        "Triglycerides",
        "HDL cholesterol",
        "LDL cholesterol",
        "VLDL cholesterol",
        # Diabetes
        "Fasting blood glucose",
        "Post-prandial blood glucose",
        "HbA1c",
        # Thyroid
        "T3 total",
        "T4 total",
        "TSH",
        # Liver
        "Bilirubin total",
        "Bilirubin direct",
        "AST (SGOT)",
        "ALT (SGPT)",
        "Alkaline phosphatase",
        "Total protein",
        "Albumin",
        # Kidney
        "Urea",
        "Creatinine",
        "Uric acid",
        "Sodium",
        "Potassium",
        # Vitamins
        "Vitamin D (25-OH)",
        "Vitamin B12",
    }
)
