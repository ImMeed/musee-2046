// Cheap, deterministic clues (a few regexes over <= 8 short answers: well under 1 ms CPU).
// They complement the LLM counsel: the LLM reads meaning, this reads the keyboard and the typography.
import type { Signal, Telemetry } from "./types.ts";

const AI_FORMULAS: [RegExp, string][] = [
  [/\ben tant qu['’](ia|intelligence artificielle|mod[eè]le|assistant)/i, "« en tant qu'IA »"],
  [/\bil est (important|essentiel|crucial) de\b/i, "« il est important de »"],
  [/\bn['’]h[ée]sitez pas\b/i, "« n'hésitez pas »"],
  [/\b(excellente|tr[eè]s bonne) question\b/i, "« excellente question »"],
  [/\b(en r[ée]sum[ée]|en somme|en conclusion|pour conclure)\b/i, "« en résumé »"],
  [/\bil convient de\b/i, "« il convient de »"],
  [/\bune touche de\b/i, "« une touche de »"],
  [/\b(fascinant|captivant|intrigant)e?s?\b/i, "adjectif de brochure"],
  [/\b(je comprends (votre|ta)|c['’]est une (excellente|belle) remarque)\b/i, "empathie de service client"],
  [/\b(ah|oh),? (la|quelle) (belle|douce)\b/i, "lyrisme d'emprunt"],
];
const HUMAN_MARKERS = /\b(mdr|ptdr|lol|jsp|chais pas|ch[ée] pas|ouais|ouai|bah|ben|wesh|tkt|stp|pk|pcq|bcp|jpp|xd|trop bien|osef|frr|wsh)\b|:\)|:p\b|😂|🤣|\?\?|!!/i;
const MARKDOWN = /(\*\*[^*]+\*\*|^\s*[-*•]\s+\S|^\s*\d+[.)]\s+\S|^#{1,3}\s)/m;
const EM_DASH = /\s[—–]\s|—/;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export interface Heuristics { score: number; signals: Signal[] }

export function analyse(answers: string[], telemetry: (Telemetry | null)[] = []): Heuristics {
  const n = answers.length;
  const signals: Signal[] = [];
  if (!n) return { score: 50, signals };
  const add = (id: string, label: string, detail: string, weight: number) =>
    signals.push({ id, label, detail, weight: clamp(Math.round(weight), -3, 3) });

  // 1. Keyboard behaviour (the strongest clue when present).
  let pastedAnswers = 0, superFast = 0, edited = 0, measured = 0;
  const speeds: number[] = [];
  answers.forEach((answer, i) => {
    const t = telemetry[i];
    if (!t) return;
    measured++;
    const len = answer.length;
    if (len >= 20 && t.pasted >= len * 0.5) pastedAnswers++;
    else {
      const seconds = Math.max(t.ms, 1) / 1000;
      if (len >= 40 && len / seconds > 14) superFast++;
      if (t.typed > 0) speeds.push(t.typed / seconds);
      if (t.deleted >= 2) edited++;
    }
  });
  if (pastedAnswers)
    add("paste", "Réponses collées", `${pastedAnswers}/${measured} réponse(s) arrivée(s) d'un bloc par collage.`,
      pastedAnswers >= 2 && pastedAnswers >= measured / 2 ? 3 : 2);
  if (superFast)
    add("speed", "Vitesse surhumaine", `${plural(superFast, "réponse")} écrite(s) à plus de 14 caractères/s sans collage.`, 2);
  if (measured >= 2 && edited >= Math.ceil(measured / 2))
    add("edits", "Ratures", `Hésitations et corrections sur ${edited}/${measured} réponses.`, -1);
  if (speeds.length >= 2) {
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    if (mean < 6) add("pace", "Frappe humaine", `Environ ${mean.toFixed(1)} caractères/s, rythme d'un clavier tenu par des doigts.`, -1);
  }

  // 2. Wording and typography.
  const formulas = new Set<string>();
  let markdown = 0, dashes = 0, casual = 0, loose = 0, polished = 0, selfAi = false;
  for (const a of answers) {
    for (const [re, label] of AI_FORMULAS) if (re.test(a)) formulas.add(label);
    if (/\ben tant qu['’](ia|intelligence artificielle|mod[eè]le)/i.test(a)) selfAi = true;
    if (MARKDOWN.test(a)) markdown++;
    if (EM_DASH.test(a)) dashes++;
    if (HUMAN_MARKERS.test(a)) casual++;
    const first = a.trimStart()[0] ?? "", last = a.trimEnd().slice(-1);
    if ((first && first !== first.toUpperCase()) || !/[.!?…»)]/.test(last)) loose++;
    else polished++;
  }
  if (selfAi) add("confession", "Aveu spontané", "Le suspect s'est lui-même présenté comme une IA.", 3);
  if (formulas.size)
    add("formulas", "Formules d'assistant", [...formulas].slice(0, 3).join(", "), Math.min(2, formulas.size));
  if (markdown) add("markdown", "Mise en page de rapport", `Listes ou gras dans ${plural(markdown, "réponse")}.`, 2);
  if (dashes >= 2 || (dashes && n <= 2)) add("dash", "Tirets cadratins", `« — » dans ${plural(dashes, "réponse")} : peu de claviers le tapent.`, 1);
  if (casual) add("casual", "Parlé spontané", `Tics oraux ou abréviations dans ${plural(casual, "réponse")}.`, -Math.min(2, casual));
  if (n >= 2 && loose >= n / 2) add("loose", "Ponctuation relâchée", `Majuscules ou points oubliés dans ${loose}/${n} réponses.`, -1);
  if (n >= 3 && polished === n) add("polish", "Copie trop propre", "Chaque réponse commence par une majuscule et finit par un point.", 1);

  // 3. Rhythm across answers (humans are bursty).
  const lengths = answers.map(a => a.length);
  const mean = lengths.reduce((a, b) => a + b, 0) / n;
  if (n >= 3) {
    const sd = Math.sqrt(lengths.reduce((s, l) => s + (l - mean) ** 2, 0) / n);
    const cv = sd / Math.max(mean, 1);
    if (cv < 0.25) add("metronome", "Rythme métronomique", `Longueurs presque identiques (≈ ${Math.round(mean)} caractères).`, 1);
    else if (cv > 0.6) add("bursty", "Rythme en dents de scie", "Réponses tantôt courtes, tantôt longues.", -1);
  }
  if (mean > 260) add("verbose", "Verbosité", `En moyenne ${Math.round(mean)} caractères par réponse.`, 1);
  else if (mean < 40) add("terse", "Laconisme", `En moyenne ${Math.round(mean)} caractères : on ne génère pas si peu.`, -1);

  const total = signals.reduce((s, x) => s + x.weight, 0);
  return { score: clamp(Math.round(50 + total * 8), 3, 97), signals };
}

/** One-line keyboard summary per answer, fed to the counsel as data. */
export function describeTyping(answer: string, t: Telemetry | null | undefined): string {
  if (!t) return "frappe non mesurée";
  const seconds = Math.round(t.ms / 100) / 10;
  const pastedShare = answer.length ? Math.min(100, Math.round((t.pasted / answer.length) * 100)) : 0;
  return `${seconds} s, ${t.typed} caractères tapés, ${pastedShare} % collé, ${t.deleted} effacements`;
}
