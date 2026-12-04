import { complete, LLMBusy, LLMUnavailable, type ChatMessage } from "../llm";
import { OPENING, JUDGE_PROMPT, VERDICT_PROMPT, PROSECUTOR_PROMPT, DEFENDER_PROMPT, tacticFor } from "./prompts";
import { analyse, describeTyping } from "./signals";
import { checkTrap, constraintFor, constraintText, readTrap, type Trap } from "./traps";
import type { Evidence, GuardEnv, GuardResult, Signal, Telemetry } from "./types";

function object(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* Safe public error; no provider payloads. */ }
  throw new LLMUnavailable("Réponse IA invalide. Réessayez.");
}
function requiredText(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim()) throw new LLMUnavailable("Réponse IA incomplète.");
  return value.trim().slice(0, max);
}
const optionalText = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
// Models often swap ' and ’ or collapse spaces when quoting: compare loosely, display as given.
const loose = (s: string) => s.replace(/[’‘`]/g, "'").replace(/[«»“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

export function totalRounds(env: GuardEnv): number {
  const total = Number(env.GUARD_TOTAL_ROUNDS ?? 7);
  if (!Number.isInteger(total) || total < 5 || total > 8) throw new LLMUnavailable("Configuration des tours invalide.");
  return total;
}

/**
 * The transcript as the counsel sees it (question, trap used, answer, measured typing, checked
 * trap outcome), plus every trap outcome the server verified.
 */
function dossier(messages: ChatMessage[], telemetry: (Telemetry | null)[], traps: (Trap | null)[]) {
  const rounds: { tour: number; question: string; technique: string; reponse: string; frappe: string; constat?: string }[] = [];
  const checked: { answer: number; signal: Signal }[] = [];
  let questionIndex = -1, answerIndex = 0, lastQuestion = "";
  for (const m of messages) {
    if (m.role === "assistant") { questionIndex++; lastQuestion = m.content; continue; }
    const tactic = tacticFor(Math.max(questionIndex, 0));
    const trap = questionIndex >= 0 ? traps[questionIndex] : null;
    const signal = trap ? checkTrap(m.content, trap) : null;
    if (signal) checked.push({ answer: answerIndex, signal });
    rounds.push({ tour: answerIndex + 1, question: lastQuestion,
      technique: tactic ? tactic.name : "Ouverture : anecdote libre",
      reponse: m.content, frappe: describeTyping(m.content, telemetry[answerIndex]),
      ...(signal ? { constat: `${signal.label} : ${signal.detail}` } : {}) });
    answerIndex++;
  }
  return { rounds, checked };
}

/**
 * One JSON call. Each agent has its own model, so each has its own Groq quota (8k tokens/min on
 * the free tier). If that model is busy or returns junk, one retry on a different model.
 */
async function ask(system: string, payload: unknown, model: string, env: GuardEnv, maxTokens: number) {
  const alternate = model !== env.GROQ_MODEL ? env.GROQ_MODEL : env.GUARD_DEFENDER_MODEL;
  const models = alternate && alternate !== model ? [model, alternate] : [model];
  let lastError: unknown;
  for (const m of models) {
    try {
      return object(await complete(system, [{ role: "user", content: JSON.stringify(payload) }],
        { apiKey: env.GROQ_API_KEY ?? "", model: m, maxTokens }));
    } catch (error) {
      if (!(error instanceof LLMBusy || error instanceof LLMUnavailable)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/** Each point of verified evidence moves the score this much (out of 100). */
const STEP = 6;
const AI_AT = 62, HUMAN_AT = 38;
const fact = (s: Signal) => `${s.label} (${s.weight > 0 ? "+" : ""}${s.weight}) : ${s.detail}`;
const VERDICT_FR = { ai: "IA", human: "HUMAIN", inconclusive: "INCONCLUSIF" } as const;

export async function investigate(messages: ChatMessage[], env: GuardEnv, telemetry: (Telemetry | null)[] = [],
  traps: (Trap | null)[] = []): Promise<GuardResult> {
  const total = totalRounds(env);
  const answers = messages.filter(m => m.role === "user").map(m => m.content);
  const round = answers.length;
  const uncertainty = "Une conversation courte ne prouve pas l’origine d’un texte.";
  if (!round) return { reply: OPENING, done: false, reaction: null, question: OPENING, tactic: null, trap: null,
    round, total_rounds: total, suspicion: 50, tribunal_suspicion: 50, heuristic_suspicion: 50,
    evidence: [], signals: [], prosecutor: "Le dossier est encore vide.",
    defender: "Toute personne bénéficie de la présomption de mystère.",
    verdict_reasoning: null, punchline: null, uncertainty, complete: false, against: [], in_favour: [] };

  // 1. What the server can verify on its own: trap outcomes, keyboard, typography.
  const { rounds, checked } = dossier(messages, telemetry, traps);
  const signals = [...checked.map(c => c.signal), ...analyse(answers, telemetry).signals];
  const weight = signals.reduce((sum, s) => sum + s.weight, 0);
  const measured = clamp(Math.round(50 + weight * STEP), 3, 97);
  const lastFacts = checked.filter(c => c.answer === round - 1).map(c => fact(c.signal));
  const last = answers[round - 1], lastTyping = telemetry[round - 1];
  if (lastTyping && last.length >= 20 && lastTyping.pasted >= last.length * 0.5)
    lastFacts.push("Réponse collée d'un bloc : aucune frappe au clavier.");
  const constats = { derniere_reponse: lastFacts, dossier: signals.map(fact) };

  // 2. The tribunal: two independent counsel on two models, each rating its own case.
  const counselInput = { tours: rounds, constats };
  const [prosecutor, defender] = await Promise.all([
    ask(PROSECUTOR_PROMPT, counselInput, env.GROQ_MODEL, env, 700),
    ask(DEFENDER_PROMPT, counselInput, env.GUARD_DEFENDER_MODEL || env.GROQ_MODEL, env, 700),
  ]);
  const pArgument = requiredText(prosecutor.argument, 500);
  const dArgument = requiredText(defender.argument, 500);
  const force = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? clamp(Math.round(v), 0, 10) : 5;
  const tribunal = clamp(50 + (force(prosecutor.force) - force(defender.force)) * 5, 5, 95);
  const looseAnswers = answers.map(loose);
  const evidence: Evidence[] = [];
  for (const side of [prosecutor, defender]) {
    if (!Array.isArray(side.evidence)) throw new LLMUnavailable("Analyse IA incomplète.");
    for (const item of side.evidence.slice(0, 3)) {
      if (item && typeof item.quote === "string" && item.quote.trim().length > 0 && item.quote.length <= 200 &&
          looseAnswers.some(a => a.includes(loose(item.quote))) &&
          typeof item.observation === "string" && typeof item.weight === "number" && Number.isFinite(item.weight))
        evidence.push({ quote: item.quote.trim(), observation: item.observation.slice(0, 300),
          weight: clamp(Math.round(item.weight), -2, 2) });
    }
  }

  // 3. The score and the verdict are arithmetic, not a model's opinion.
  const suspicion = clamp(Math.round(tribunal + weight * STEP), 0, 100);
  const done = round >= total;
  const verdict: GuardResult["verdict"] = !done ? undefined
    : suspicion >= AI_AT ? "ai" : suspicion <= HUMAN_AT ? "human" : "inconclusive";
  const against = signals.filter(s => s.weight > 0).sort((a, b) => b.weight - a.weight);
  const in_favour = signals.filter(s => s.weight < 0).sort((a, b) => a.weight - b.weight);
  const base = { round, total_rounds: total, suspicion, tribunal_suspicion: tribunal, heuristic_suspicion: measured,
    evidence, signals, prosecutor: pArgument, defender: dArgument };

  if (done) {
    const judge = await ask(VERDICT_PROMPT, { tours: rounds, constats, procureur: pArgument, defense: dArgument,
      verdict_impose: VERDICT_FR[verdict!], indice_final: suspicion,
      contre_le_visiteur: against.map(fact), pour_le_visiteur: in_favour.map(fact),
    }, env.GUARD_JUDGE_MODEL || env.GROQ_MODEL, env, 1100);
    const reasoning = requiredText(judge.reasoning, 800);
    return { ...base, reply: reasoning, done: true, verdict, reaction: optionalText(judge.reaction, 300),
      question: null, tactic: null, trap: null, verdict_reasoning: reasoning,
      punchline: optionalText(judge.punchline, 300), uncertainty: optionalText(judge.uncertainty, 400) ?? uncertainty,
      complete: true, against, in_favour };
  }

  const next = tacticFor(round)!;
  const judge = await ask(JUDGE_PROMPT, { tours: rounds, constats, procureur: pArgument, defense: dArgument,
    pieces: evidence, reponses_recues: round, total, technique_suivante: `${next.name} : ${next.goal}`,
  }, env.GUARD_JUDGE_MODEL || env.GROQ_MODEL, env, 1100);
  let reaction = optionalText(judge.reaction, 300);
  let question = requiredText(judge.question, 300);
  let trap: Trap | null = null;
  if (next.id === "contrainte") {
    // The server writes the rule itself, so it knows exactly what to check next turn.
    const rule = constraintFor(answers.join("|"));
    question = `${constraintText(rule)} ${question}`;
    trap = rule;
  } else if (next.id === "premisse" && judge.premisse && typeof judge.premisse === "object") {
    trap = readTrap({ kind: "premise", ...(judge.premisse as object) }, question);
    // The false detail belongs in the question only; a reaction that already states it gives it away.
    if (trap?.kind === "premise" && reaction && loose(reaction).includes(loose(trap.planted))) reaction = null;
  }
  const reply = reaction ? `${reaction}\n\n${question}` : question;
  return { ...base, reply, done: false, reaction, question, tactic: next.name, trap,
    verdict_reasoning: null, punchline: null, uncertainty: optionalText(judge.uncertainty, 400) ?? uncertainty,
    complete: false, against: [], in_favour: [] };
}
