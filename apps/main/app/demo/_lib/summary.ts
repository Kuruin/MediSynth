// Template summaries in English, Hindi and Marathi. Written by hand for the
// demo: have a native speaker check the Hindi and Marathi before showing it.
import type { Finding, Report } from "./corpus";

export type Lang = "en" | "hi" | "mr";
export const LANGS: [Lang, string][] = [
  ["en", "English"],
  ["hi", "हिंदी"],
  ["mr", "मराठी"],
];

const NAMES: Record<string, [string, string]> = {
  "Total cholesterol": ["कुल कोलेस्ट्रॉल", "एकूण कोलेस्टेरॉल"],
  Triglycerides: ["ट्राइग्लिसराइड्स", "ट्रायग्लिसराइड्स"],
  "HDL cholesterol": ["एचडीएल (अच्छा) कोलेस्ट्रॉल", "एचडीएल (चांगले) कोलेस्टेरॉल"],
  "LDL cholesterol": ["एलडीएल (खराब) कोलेस्ट्रॉल", "एलडीएल (वाईट) कोलेस्टेरॉल"],
  "VLDL cholesterol": ["वीएलडीएल कोलेस्ट्रॉल", "व्हीएलडीएल कोलेस्टेरॉल"],
  "Fasting blood glucose": ["खाली पेट ब्लड शुगर", "उपाशीपोटी रक्तातील साखर"],
  "Post-prandial blood glucose": ["खाने के बाद ब्लड शुगर", "जेवणानंतरची रक्तातील साखर"],
  HbA1c: ["HbA1c (3 महीने की औसत शुगर)", "HbA1c (3 महिन्यांची सरासरी साखर)"],
  Urea: ["यूरिया", "युरिया"],
  Creatinine: ["क्रिएटिनिन", "क्रिएटिनिन"],
  "Uric acid": ["यूरिक एसिड", "युरिक ॲसिड"],
  Sodium: ["सोडियम", "सोडियम"],
  Potassium: ["पोटैशियम", "पोटॅशियम"],
  "Packed cell volume": ["पीसीवी (पैक्ड सेल वॉल्यूम)", "पीसीव्ही (पॅक्ड सेल व्हॉल्यूम)"],
  "Total WBC count": ["श्वेत रक्त कोशिकाएँ (WBC)", "पांढऱ्या रक्तपेशी (WBC)"],
  Haemoglobin: ["हीमोग्लोबिन", "हिमोग्लोबिन"],
  "RBC count": ["लाल रक्त कोशिकाएँ (RBC)", "लाल रक्तपेशी (RBC)"],
  Eosinophils: ["इओसिनोफिल्स", "इओसिनोफिल्स"],
  Monocytes: ["मोनोसाइट्स", "मोनोसाइट्स"],
  Neutrophils: ["न्यूट्रोफिल्स", "न्यूट्रोफिल्स"],
  Lymphocytes: ["लिम्फोसाइट्स", "लिम्फोसाइट्स"],
  "Platelet count": ["प्लेटलेट्स", "प्लेटलेट्स"],
  "Bilirubin total": ["कुल बिलीरुबिन", "एकूण बिलिरुबिन"],
  "Bilirubin direct": ["डायरेक्ट बिलीरुबिन", "डायरेक्ट बिलिरुबिन"],
  "AST (SGOT)": ["SGOT (AST)", "SGOT (AST)"],
  "ALT (SGPT)": ["SGPT (ALT)", "SGPT (ALT)"],
  "Alkaline phosphatase": ["एल्कलाइन फॉस्फेटेज", "अल्कलाइन फॉस्फेटेज"],
  "Total protein": ["कुल प्रोटीन", "एकूण प्रथिने"],
  Albumin: ["एल्ब्यूमिन", "अल्ब्युमिन"],
  TSH: ["TSH (थायरॉइड)", "TSH (थायरॉईड)"],
  "Vitamin D (25-OH)": ["विटामिन D", "व्हिटॅमिन D"],
  "Vitamin B12": ["विटामिन B12", "व्हिटॅमिन B12"],
};

const tname = (t: string, lang: Lang) =>
  lang === "en" ? t : (NAMES[t]?.[lang === "hi" ? 0 : 1] ?? t);

export type Summary = { intro: string; items: string[]; close: string };

export function summarize(r: Report, lang: Lang): Summary {
  if (r.type === "prescription") {
    const n = r.meds.length;
    const items = r.meds.map(
      (m) => `${m.name_as_printed} (${m.frequency}, ${m.instructions})`,
    );
    const text = {
      en: { intro: `This prescription has ${n} medicines:`, close: "Take them exactly as your doctor wrote." },
      hi: { intro: `इस पर्चे में ${n} दवाइयाँ लिखी हैं:`, close: "इन्हें डॉक्टर के बताए अनुसार ही लें।" },
      mr: { intro: `या प्रिस्क्रिप्शनमध्ये ${n} औषधे लिहिली आहेत:`, close: "ती डॉक्टरांनी सांगितल्याप्रमाणेच घ्या." },
    }[lang];
    return { ...text, items };
  }

  if (!r.findings.length) {
    const text = {
      en: {
        intro: "This is a discharge summary from a hospital stay.",
        close: "It has no test values to check; it is saved to your history so your doctor can see it.",
      },
      hi: {
        intro: "यह अस्पताल का डिस्चार्ज सारांश है।",
        close: "इसमें जाँचने के लिए कोई टेस्ट वैल्यू नहीं है; इसे आपके रिकॉर्ड में सहेज लिया गया है ताकि आपके डॉक्टर इसे देख सकें।",
      },
      mr: {
        intro: "हा रुग्णालयाचा डिस्चार्ज सारांश आहे.",
        close: "यात तपासण्यासाठी कोणतीही चाचणी मूल्ये नाहीत; तो तुमच्या नोंदींमध्ये जतन केला आहे जेणेकरून तुमचे डॉक्टर तो पाहू शकतील.",
      },
    }[lang];
    return { ...text, items: [] };
  }

  const total = r.findings.length;
  const abn = r.findings.filter((f) => f.status !== "normal");
  const n = abn.length;
  const k = total - n;
  const T = {
    en: {
      intro: n
        ? `${n} of your ${total} results ${n === 1 ? "is" : "are"} outside the normal range.`
        : `All ${total} of your results are within the normal range.`,
      item: (f: Finding) => `${tname(f.test, "en")}: ${f.status} (${f.value} ${f.unit}, normal ${f.range})`,
      rest: k ? `The other ${k} ${k === 1 ? "is" : "are"} normal.` : "",
      close: "This is not a diagnosis. Please go over these results with your doctor.",
    },
    hi: {
      intro: n
        ? `आपके ${total} में से ${n} परिणाम सामान्य सीमा से बाहर ${n === 1 ? "है" : "हैं"}।`
        : `आपके सभी ${total} परिणाम सामान्य सीमा में हैं।`,
      item: (f: Finding) =>
        `${tname(f.test, "hi")}: सामान्य से ${f.status === "high" ? "अधिक" : "कम"} (${f.value} ${f.unit}, सामान्य ${f.range})`,
      rest: k ? `बाकी ${k} परिणाम सामान्य ${k === 1 ? "है" : "हैं"}।` : "",
      close: "यह निदान नहीं है। कृपया इन परिणामों पर अपने डॉक्टर से बात करें।",
    },
    mr: {
      intro: n
        ? `तुमच्या ${total} पैकी ${n} निकाल सामान्य मर्यादेबाहेर ${n === 1 ? "आहे" : "आहेत"}.`
        : `तुमचे सर्व ${total} निकाल सामान्य मर्यादेत आहेत.`,
      item: (f: Finding) =>
        `${tname(f.test, "mr")}: सामान्यपेक्षा ${f.status === "high" ? "जास्त" : "कमी"} (${f.value} ${f.unit}, सामान्य ${f.range})`,
      rest: k ? `उरलेले ${k} निकाल सामान्य ${k === 1 ? "आहे" : "आहेत"}.` : "",
      close: "हे निदान नाही. कृपया या निकालांबद्दल तुमच्या डॉक्टरांशी बोला.",
    },
  }[lang];
  return {
    intro: T.intro,
    items: abn.map(T.item),
    close: [T.rest, T.close].filter(Boolean).join(" "),
  };
}
