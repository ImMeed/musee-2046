import type { ChatMessage } from '../../../web/src/shared/types.ts'
import { complete, LLMBusy } from '../llm.ts'
import { JUDGE_PROMPT, VERDICT_PROMPT, tacticFor } from './prompts.ts'
import { average, detect } from './sapling.ts'
import { analyse, describeTyping } from './signals.ts'
import { checkTrap, constraintFor, constraintText, readTrap } from './traps.ts'
import type { Trap } from './traps.ts'
import { GuardUnavailable } from './types.ts'
import type { GuardEnv, GuardResult, Signal, Telemetry, Verdict } from './types.ts'

export const AI_AT = 65
export const HUMAN_AT = 35
export const FALLBACK_MODEL = 'openai/gpt-oss-20b'

/** Models sometimes wrap the JSON in prose or a code fence: keep the outermost object. */
function object(text: string): Record<string, unknown> {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try {
      const value: unknown = JSON.parse(text.slice(start, end + 1))
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
    } catch { /* falls through */ }
  }
  throw new GuardUnavailable('Le gardien a perdu le fil, réessaie dans un instant.')
}
function requiredText(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw new GuardUnavailable('Le gardien a perdu le fil, réessaie dans un instant.')
  return value.trim().slice(0, max)
}
const optionalText = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
// Models often swap ' and ’ or collapse spaces when quoting: compare loosely, display as given.
const loose = (s: string) => s.replace(/[’‘`]/g, "'").replace(/[«»“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()

export function totalRounds(env: GuardEnv): number {
  const total = Number(env.GUARD_TOTAL_ROUNDS ?? 7)
  return Number.isInteger(total) && total >= 5 && total <= 8 ? total : 7
}

/** The transcript as the judge sees it (question, trap used, answer, Sapling score, typing, checked trap outcome). */
function dossier(messages: ChatMessage[], telemetry: (Telemetry | null)[], traps: (Trap | null)[], scores: number[]) {
  const rounds: { tour: number; question: string; technique: string; reponse: string; sapling: string; frappe: string; constat?: string }[] = []
  const checked: { answer: number; signal: Signal }[] = []
  let questionIndex = -1
  let answerIndex = 0
  let lastQuestion = ''
  for (const m of messages) {
    if (m.role !== 'user') { questionIndex++; lastQuestion = m.content; continue }
    const tactic = tacticFor(Math.max(questionIndex, 0))
    const trap = questionIndex >= 0 ? traps[questionIndex] ?? null : null
    const signal = trap ? checkTrap(m.content, trap) : null
    if (signal) checked.push({ answer: answerIndex, signal })
    rounds.push({
      tour: answerIndex + 1, question: lastQuestion,
      technique: tactic ? tactic.name : 'Ouverture : anecdote libre',
      reponse: m.content, sapling: `${Math.round((scores[answerIndex] ?? 0) * 100)} % IA`,
      frappe: describeTyping(m.content, telemetry[answerIndex]),
      ...(signal ? { constat: `${signal.label} : ${signal.detail}` } : {}),
    })
    answerIndex++
  }
  return { rounds, checked }
}

/**
 * One JSON call to the judge model. If it is busy (Groq free tier: 8k tokens/min per model) or
 * returns junk, one retry on the smaller model, which has its own quota.
 */
async function ask(system: string, payload: unknown, env: GuardEnv, fetcher: typeof fetch) {
  const judge = env.GUARD_JUDGE_MODEL || env.GROQ_MODEL
  const fallback = env.GUARD_FALLBACK_MODEL || FALLBACK_MODEL
  const models = fallback !== judge ? [judge, fallback] : [judge]
  let busy = false
  for (const model of models) {
    try {
      const text = await complete(system, [{ role: 'user', content: JSON.stringify(payload) }], {
        apiKey: env.GROQ_API_KEY, model, maxTokens: 1100, json: true, reasoningEffort: 'low', fetcher,
      })
      return object(text)
    } catch (error) {
      if (error instanceof LLMBusy) busy = true
      else if (!(error instanceof GuardUnavailable)) console.error('guard: LLM call failed', error)
    }
  }
  throw busy ? new GuardUnavailable('Le gardien reprend son souffle…', true)
    : new GuardUnavailable('Le gardien a perdu le fil, réessaie dans un instant.')
}

const fact = (s: Signal) => `${s.label} : ${s.detail}`
const SAID = { IA: 'IA', humain: 'HUMAIN', indécis: 'INCONCLUSIF' } as const

/** IA: the score itself; humain: its complement; indécis: how close the score is to 50 %. */
function confidence(label: Verdict['label'], suspicion: number) {
  if (label === 'IA') return suspicion
  if (label === 'humain') return 100 - suspicion
  return 100 - Math.abs(suspicion - 50) * 2
}

export async function investigate(messages: ChatMessage[], env: GuardEnv, telemetry: (Telemetry | null)[] = [],
  traps: (Trap | null)[] = [], known: (number | null)[] = [], fetcher: typeof fetch = fetch): Promise<GuardResult> {
  const total = totalRounds(env)
  const answers = messages.filter((m) => m.role === 'user').map((m) => m.content)
  const round = answers.length
  const fallbackDoubt = 'Une conversation courte ne prouve pas l’origine d’un texte.'

  // 1. The score: Sapling, once per answer (earlier scores come back from the client).
  let lowConfidence = false
  const scores = await Promise.all(answers.map(async (answer, i) => {
    const echoed = known[i]
    if (typeof echoed === 'number') return echoed
    const result = await detect(answer, env.SAPLING_API_KEY, fetcher)
    if (i === round - 1) lowConfidence = result.lowConfidence
    return result.score
  }))
  const suspicion = average(scores, answers)
  const done = round >= total
  const label: Verdict['label'] = suspicion >= AI_AT ? 'IA' : suspicion <= HUMAN_AT ? 'humain' : 'indécis'

  // 2. The guard's own observations: they make it sharper, but never change the score.
  const { rounds, checked } = dossier(messages, telemetry, traps, scores)
  const signals = [...checked.map((c) => c.signal), ...analyse(answers, telemetry).signals]
  const lastFacts = checked.filter((c) => c.answer === round - 1).map((c) => fact(c.signal))
  const last = answers[round - 1] ?? ''
  const lastTyping = telemetry[round - 1]
  if (lastTyping && last.length >= 20 && lastTyping.pasted >= last.length * 0.5) {
    lastFacts.push("Réponse collée d'un bloc : aucune frappe au clavier.")
  }
  lastFacts.unshift(`Détecteur Sapling : ${Math.round((scores[round - 1] ?? 0) * 100)} % IA pour cette réponse${lowConfidence ? ' (texte court, confiance faible)' : ''}.`)
  const constats = {
    derniere_reponse: lastFacts, observations: signals.map(fact),
    detecteur: { moyenne_ponderee: `${suspicion} % IA`, par_reponse: scores.map((x) => `${Math.round(x * 100)} %`) },
  }
  const against = signals.filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight)
  const in_favour = signals.filter((s) => s.weight < 0).sort((a, b) => a.weight - b.weight)
  const base = { round, total_rounds: total, suspicion, scores, low_confidence: lowConfidence, signals }

  if (done) {
    // The extremes are picked here, not by the model (it misreads which number is largest).
    const order = scores.map((_, i) => i).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0))
    const cite = (i: number) => {
      const answer = answers[i] ?? ''
      return `tour ${i + 1}, ${Math.round((scores[i] ?? 0) * 100)} % IA : « ${answer.slice(0, 90)}${answer.length > 90 ? '…' : ''} »`
    }
    const judge = await ask(VERDICT_PROMPT, {
      tours: rounds, constats,
      reponse_la_plus_suspecte: cite(order[0] ?? 0), reponse_la_plus_humaine: cite(order[order.length - 1] ?? 0),
      verdict_impose: SAID[label], score_final: `${suspicion} % IA (seuils : IA à partir de ${AI_AT} %, HUMAIN jusqu'à ${HUMAN_AT} %)`,
      observations_qui_font_penser_a_une_ia: against.map(fact), observations_qui_font_penser_a_un_humain: in_favour.map(fact),
    }, env, fetcher)
    const reasoning = requiredText(judge.reasoning, 800)
    const doubt = optionalText(judge.uncertainty, 400) ?? fallbackDoubt
    const verdict: Verdict = {
      label, confidence: confidence(label, suspicion), doubt,
      reasons: [`Détecteur Sapling : ${suspicion} % IA en moyenne sur ${round} réponses, pondérée par leur longueur.`, reasoning],
    }
    return {
      ...base, reply: optionalText(judge.reaction, 300) ?? 'Mon enquête est terminée. Voici mon rapport.', done: true, verdict,
      reaction: optionalText(judge.reaction, 300), question: null, tactic: null, trap: null,
      punchline: optionalText(judge.punchline, 300), uncertainty: doubt, against, in_favour,
    }
  }

  // 3. The guard reacts and asks the next trap question.
  const next = tacticFor(round)!
  const judge = await ask(JUDGE_PROMPT, {
    tours: rounds, constats, reponses_recues: round, total, technique_suivante: `${next.name} : ${next.goal}`,
  }, env, fetcher)
  let reaction = optionalText(judge.reaction, 300)
  let question = requiredText(judge.question, 300)
  let trap: Trap | null = null
  if (next.id === 'contrainte') {
    // The server writes the rule itself, so it knows exactly what to check next turn.
    const rule = constraintFor(answers.join('|'))
    question = `${constraintText(rule)} ${question}`
    trap = rule
  } else if (next.id === 'premisse' && judge.premisse && typeof judge.premisse === 'object') {
    trap = readTrap({ kind: 'premise', ...(judge.premisse as object) }, question)
    // The false detail belongs in the question only; a reaction that already states it gives it away.
    if (trap?.kind === 'premise' && reaction && loose(reaction).includes(loose(trap.planted))) reaction = null
  }
  return {
    ...base, reply: reaction ? `${reaction}\n\n${question}` : question, done: false,
    reaction, question, tactic: next.name, trap, punchline: null,
    uncertainty: optionalText(judge.uncertainty, 400) ?? fallbackDoubt, against: [], in_favour: [],
  }
}
