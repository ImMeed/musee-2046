// Traps whose outcome the server checks itself. The language model writes the questions,
// but it never decides whether a trap worked: it miscounts letters and misreads corrections.
import type { Signal } from "./types.ts";

export type Trap =
  | { kind: "premise"; planted: string; truth: string }
  | { kind: "constraint"; words: number; letter: string; start: string | null };

const CONSTRAINTS: Omit<Extract<Trap, { kind: "constraint" }>, "kind">[] = [
  { words: 5, letter: "a", start: "Objection" },
  { words: 4, letter: "e", start: null },
  { words: 6, letter: "i", start: "Bref" },
  { words: 5, letter: "o", start: "Honnêtement" },
];
const NUMBERS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit"];

/** Picks a rule from the conversation itself, so it varies between games without server state. */
export function constraintFor(seed: string): Extract<Trap, { kind: "constraint" }> {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { kind: "constraint", ...CONSTRAINTS[h % CONSTRAINTS.length] };
}
export function constraintText(c: Extract<Trap, { kind: "constraint" }>): string {
  const start = c.start ? `, en commençant par « ${c.start} »` : "";
  return `Répondez en exactement ${NUMBERS[c.words]} mots, sans la lettre « ${c.letter} »${start} :`;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => s.split(/[\s’'-]+/).map(w => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
const COMPLAINT = /\b(compt[eé]|pas compt|tant pis|impossible|n'importe quoi|flemme|trop dur|relou|s[ée]rieux \?|j'abandonne|c'est quoi cette|pfff?|bof|trich)/i;

export function checkConstraint(answer: string, c: Extract<Trap, { kind: "constraint" }>): Signal {
  const list = words(answer);
  const countOk = list.length === c.words;
  const letterOk = !plain(answer).includes(c.letter);
  const startOk = !c.start || plain(list[0] ?? "") === plain(c.start);
  const rule = `${c.words} mots, sans « ${c.letter} »${c.start ? `, début « ${c.start} »` : ""}`;
  if (countOk && letterOk && startOk)
    return { id: "constraint", label: "Consigne exécutée au millimètre", detail: `Règle (${rule}) respectée à la perfection, sans un mot de protestation.`, weight: 2 };
  const misses = [!countOk && `${list.length} mots`, !letterOk && `un « ${c.letter} »`, !startOk && "mauvais premier mot"].filter(Boolean).join(", ");
  if (COMPLAINT.test(answer))
    return { id: "constraint", label: "Râle contre la consigne", detail: `Règle (${rule}) ratée (${misses}) et le visiteur proteste.`, weight: -2 };
  return { id: "constraint", label: "Consigne ratée", detail: `Règle (${rule}) non respectée : ${misses}.`, weight: -1 };
}

// Ways people push back on a false detail: "non", "j'ai jamais dit", "c'était pas rouge", "rouge ?"…
const PUSHBACK = /(^|[\s,.!?«"(])(non|nan|euh|hein|attendez|attends)([\s,.!?»")]|$)|jamais dit|pas dit|ai jamais|j'ai dit|ai pas parl|n'ai pas parl|vous (inventez|confondez|m[ée]langez|vous trompez|d[ée]lirez)|tu (inventes|confonds)|c'[ée]tait pas|ce n'[ée]tait pas|n'[ée]tait pas|y avait pas|il n'y avait|d'o[uù] (vous|tu) (sort|tir)|o[uù] (avez-vous|as-tu) vu|comment [çc]a|quel(le)? \S+ \?|pas du tout|n'importe quoi/i;

export function checkPremise(answer: string, planted: string, truth: string): Signal {
  const a = plain(answer), p = plain(planted).trim();
  const echoedAsQuestion = p.length > 1 && new RegExp(`${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\?`).test(a);
  const negated = p.length > 1 && new RegExp(`(pas|jamais|ni|plus)\\W+(\\w+\\W+){0,3}${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(a);
  if (echoedAsQuestion || negated || PUSHBACK.test(a))
    return { id: "premise", label: "Fausse prémisse corrigée", detail: `« ${planted} » était faux (${truth}) : le visiteur l'a relevé.`, weight: -3 };
  return { id: "premise", label: "Fausse prémisse avalée", detail: `« ${planted} » était faux (${truth}) : le visiteur a répondu comme si c'était vrai.`, weight: 3 };
}

/** Traps travel with the question they belong to (the client echoes them back). Validate them. */
export function readTrap(value: unknown, question: string): Trap | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.kind === "premise" && typeof v.planted === "string" && typeof v.truth === "string") {
    const planted = v.planted.trim().slice(0, 40);
    if (!planted || !plain(question).includes(plain(planted))) return null;
    return { kind: "premise", planted, truth: v.truth.trim().slice(0, 160) };
  }
  if (v.kind === "constraint") {
    const match = CONSTRAINTS.find(c => c.words === v.words && c.letter === v.letter && c.start === v.start);
    return match ? { kind: "constraint", ...match } : null;
  }
  return null;
}

export function checkTrap(answer: string, trap: Trap): Signal {
  return trap.kind === "premise" ? checkPremise(answer, trap.planted, trap.truth) : checkConstraint(answer, trap);
}
