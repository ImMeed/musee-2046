import { complete, LLMBusy, LLMUnavailable, type ChatMessage } from "../llm";
import { JUDGE_PROMPT, VERDICT_PROMPT, randomOpening, tacticFor } from "./prompts";
import { average, detect } from "./sapling";
import { analyse, describeTyping } from "./signals";
import { checkTrap, constraintFor, constraintText, readTrap, type Trap } from "./traps";
import type { GuardEnv, GuardResult, Signal, Telemetry } from "./types";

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
function dossier(messages: ChatMessage[], telemetry: (Telemetry | null)[], traps: (Trap | null)[], scores: number[]) {
  const rounds: { tour: number; question: string; technique: string; reponse: string; sapling: string; frappe: string; constat?: string }[] = [];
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
      reponse: m.content, sapling: `${Math.round((scores[answerIndex] ?? 0) * 100)} % IA`,
      frappe: describeTyping(m.content, telemetry[answerIndex]),
      ...(signal ? { constat: `${signal.label} : ${signal.detail}` } : {}) });
    answerIndex++;
  }
  return { rounds, checked };
}

/**
 * One JSON call to the judge model. If it is busy (Groq free tier: 8k tokens/min per model) or
 * returns junk, one retry on the smaller model, which has its own quota.
 */
async function ask(system: string, payload: unknown, model: string, env: GuardEnv, maxTokens: number) {
  const alternate = model !== env.GROQ_MODEL ? env.GROQ_MODEL : undefined;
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

export const AI_AT = 65, HUMAN_AT = 35;
const fact = (s: Signal) => `${s.label} : ${s.detail}`;
const VERDICT_FR = { ai: "IA", human: "HUMAIN", inconclusive: "INCONCLUSIF" } as const;

export async function investigate(messages: ChatMessage[], env: GuardEnv, telemetry: (Telemetry | null)[] = [],
  traps: (Trap | null)[] = [], known: (number | null)[] = []): Promise<GuardResult> {
  const total = totalRounds(env);
  const answers = messages.filter(m => m.role === "user").map(m => m.content);
  const round = answers.length;
  const uncertainty = "Une conversation courte ne prouve pas l’origine d’un texte.";
  if (!round) { const opening = randomOpening(); return { reply: opening, done: false, reaction: null, question: opening, tactic: null, trap: null,
    round, total_rounds: total, suspicion: 50, scores: [], low_confidence: false, signals: [],
    verdict_reasoning: null, punchline: null, uncertainty, complete: false, against: [], in_favour: [] }; }

  // 1. The score: Sapling, once per answer (earlier scores come back from the client).
  let lowConfidence = false;
  const scores = await Promise.all(answers.map(async (answer, i) => {
    if (known[i] !== null && known[i] !== undefined) return known[i]!;
    const result = await detect(answer, env.SAPLING_API_KEY);
    if (i === round - 1) lowConfidence = result.lowConfidence;
    return result.score;
  }));
  const suspicion = average(scores, answers);
  const done = round >= total;
  const verdict: GuardResult["verdict"] = !done ? undefined
    : suspicion >= AI_AT ? "ai" : suspicion <= HUMAN_AT ? "human" : "inconclusive";

  // 2. The guard's own observations: they make NULL sharper, but never change the score.
  const { rounds, checked } = dossier(messages, telemetry, traps, scores);
  const signals = [...checked.map(c => c.signal), ...analyse(answers, telemetry).signals];
  const lastFacts = checked.filter(c => c.answer === round - 1).map(c => fact(c.signal));
  const last = answers[round - 1], lastTyping = telemetry[round - 1];
  if (lastTyping && last.length >= 20 && lastTyping.pasted >= last.length * 0.5)
    lastFacts.push("Réponse collée d'un bloc : aucune frappe au clavier.");
  lastFacts.unshift(`Détecteur Sapling : ${Math.round(scores[round - 1] * 100)} % IA pour cette réponse${lowConfidence ? " (texte court, confiance faible)" : ""}.`);
  const constats = { derniere_reponse: lastFacts, observations: signals.map(fact),
    detecteur: { moyenne_ponderee: `${suspicion} % IA`, par_reponse: scores.map(x => `${Math.round(x * 100)} %`) } };
  const against = signals.filter(s => s.weight > 0).sort((a, b) => b.weight - a.weight);
  const in_favour = signals.filter(s => s.weight < 0).sort((a, b) => a.weight - b.weight);
  const base = { round, total_rounds: total, suspicion, scores, low_confidence: lowConfidence, signals };
  const judgeModel = env.GUARD_JUDGE_MODEL || env.GROQ_MODEL;

  if (done) {
    // The extremes are picked here, not by the model (it misreads which number is largest).
    const order = scores.map((x, i) => i).sort((a, b) => scores[b] - scores[a]);
    const cite = (i: number) => `tour ${i + 1}, ${Math.round(scores[i] * 100)} % IA : « ${answers[i].slice(0, 90)}${answers[i].length > 90 ? "…" : ""} »`;
    const judge = await ask(VERDICT_PROMPT, { tours: rounds, constats,
      reponse_la_plus_suspecte: cite(order[0]), reponse_la_plus_humaine: cite(order[order.length - 1]),
      verdict_impose: VERDICT_FR[verdict!], score_final: `${suspicion} % IA (seuils : IA à partir de ${AI_AT} %, HUMAIN jusqu'à ${HUMAN_AT} %)`,
      observations_qui_font_penser_a_une_ia: against.map(fact), observations_qui_font_penser_a_un_humain: in_favour.map(fact),
    }, judgeModel, env, 1100);
    const reasoning = requiredText(judge.reasoning, 800);
    return { ...base, reply: reasoning, done: true, verdict, reaction: optionalText(judge.reaction, 300),
      question: null, tactic: null, trap: null, verdict_reasoning: reasoning,
      punchline: optionalText(judge.punchline, 300), uncertainty: optionalText(judge.uncertainty, 400) ?? uncertainty,
      complete: true, against, in_favour };
  }

  // 3. NULL reacts and asks the next trap question.
  const next = tacticFor(round)!;
  const judge = await ask(JUDGE_PROMPT, { tours: rounds, constats, reponses_recues: round, total,
    technique_suivante: `${next.name} : ${next.goal}` }, judgeModel, env, 1100);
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
