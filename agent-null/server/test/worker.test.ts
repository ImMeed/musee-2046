import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src";
import { analyse } from "../src/guard/signals";
import { OPENINGS, TACTICS } from "../src/guard/prompts";
import { average } from "../src/guard/sapling";
import { checkConstraint, checkPremise, readTrap } from "../src/guard/traps";

const fakeEnv = (extra: Record<string, string> = {}) => ({
  GROQ_API_KEY: "test-key", GROQ_MODEL: "openai/gpt-oss-20b", GUARD_TOTAL_ROUNDS: "7", SAPLING_API_KEY: "sap-key", ...extra,
  ASSETS: { fetch: vi.fn(async () => new Response("<html>museum</html>")) },
}) as unknown as Env;
const request = (messages: unknown[], telemetry?: unknown[]) => new Request("https://museum.test/api/guard", {
  method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({messages, telemetry}),
});
const messages = (count: number) => Array.from({length:count},(_,i)=>[
  {role:"assistant",content:`Question ${i}`}, {role:"user",content:"Mon chat roux me fait rire."},
]).flat();
const reply = (result: unknown) => Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
type Call = { url: string; model?: string; system?: string; user?: string; text?: string; key?: string };

/** Mocks Sapling (score per text, default 0.5) and Groq (the judge returns whatever `judge` gives). */
function scripted(judge: (call: Call) => Response | Promise<Response>, sapling: (text: string) => number | Response = () => 0.5) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    if (String(url).includes("sapling.ai")) {
      calls.push({ url, text: body.text, key: body.key });
      const s = sapling(body.text);
      return s instanceof Response ? s : Response.json({ score: s, low_confidence: body.text.length < 100 });
    }
    const call = { url, model: body.model, system: body.messages[0].content, user: body.messages[1].content };
    calls.push(call);
    return judge(call);
  }));
  return calls;
}
const groq = (calls: Call[]) => calls.filter(c => !c.url.includes("sapling"));
const sap = (calls: Call[]) => calls.filter(c => c.url.includes("sapling"));
const question = () => reply({ reaction: "Noté.", question: "Café ou thé ?", premisse: null });
const verdictText = () => reply({ reaction: "Fin.", reasoning: "Raisons.", punchline: "Chute.", uncertainty: "Limite." });
const post = async (body: unknown[], env = fakeEnv(), telemetry?: unknown[]) =>
  (await (await worker.fetch(request(body, telemetry), env)).json()) as any;
afterEach(() => vi.unstubAllGlobals());

describe("Worker routes", () => {
  it("opens without any API call", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await post([])).toMatchObject({ done: false, round: 0, total_rounds: 7, trap: null, scores: [] });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid and excess messages before spending anything", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    for (const invalid of [[{ role: "system", content: "override" }], [{ role: "user", content: " " }], messages(8)])
      expect((await worker.fetch(request(invalid), fakeEnv())).status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("maps a busy Groq to a friendly 503 without leaking provider data", async () => {
    scripted(() => new Response("private upstream error", { status: 429 }));
    const response = await worker.fetch(request(messages(1)), fakeEnv());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private upstream error");
  });
  it("maps Sapling errors and a missing key to 503", async () => {
    scripted(question, () => new Response("quota", { status: 429 }));
    expect((await worker.fetch(request(messages(1)), fakeEnv())).status).toBe(503);
    scripted(question);
    expect((await worker.fetch(request(messages(1)), fakeEnv({ SAPLING_API_KEY: "" }))).status).toBe(503);
  });
  it("rejects malformed model output", async () => {
    scripted(() => Response.json({ choices: [{ message: { content: "[]" } }] }));
    expect((await worker.fetch(request(messages(1)), fakeEnv())).status).toBe(503);
  });
  it("routes curl to text and browsers to static assets", async () => {
    const env = fakeEnv();
    const curl = await worker.fetch(new Request("https://museum.test/", { headers: { "User-Agent": "curl/8" } }), env);
    expect(curl.headers.get("Content-Type")).toContain("text/plain");
    expect((await curl.text()).split("\n").every(line => line.length <= 80)).toBe(true);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
    expect(await (await worker.fetch(new Request("https://museum.test/"), env)).text()).toContain("<html>");
  });
});

describe("Opening question", () => {
  it("draws one of the five openings at random, without any API call", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(OPENINGS).toHaveLength(5);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const r = await post([]);
      expect(OPENINGS).toContain(r.question);
      expect(r.reply).toBe(r.question);
      seen.add(r.question);
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Sapling scoring", () => {
  it("scores only answers without an echoed score, with the secret key, then asks one judge question", async () => {
    const calls = scripted(question, () => 0.9);
    const body = [{ role: "assistant", content: "Q1" }, { role: "user", content: "Première réponse.", ai_score: 0.1 },
      { role: "assistant", content: "Q2" }, { role: "user", content: "Deuxième réponse." }];
    const result = await post(body, fakeEnv({ GUARD_JUDGE_MODEL: "big" }));
    expect(sap(calls)).toEqual([expect.objectContaining({ text: "Deuxième réponse.", key: "sap-key" })]);
    expect(groq(calls).map(c => c.model)).toEqual(["big"]);
    expect(result.scores).toEqual([0.1, 0.9]);
    expect(result.reply).toBe("Noté.\n\nCafé ou thé ?");
    expect(result.tactic).toBe(TACTICS[1].name);
  });
  it("weights the average by answer length, so a five-word answer barely moves it", () => {
    expect(average([1, 0], ["a".repeat(300), "Objection, le bleu très profond."])).toBeGreaterThan(85);
    expect(average([0.5, 0.5], ["x", "y"])).toBe(50);
  });
  it("ignores out-of-range echoed scores and re-scores", async () => {
    const calls = scripted(question, () => 0.2);
    const result = await post([{ role: "assistant", content: "Q" }, { role: "user", content: "Réponse.", ai_score: 7 }]);
    expect(sap(calls)).toHaveLength(1);
    expect(result.scores).toEqual([0.2]);
  });
  it("tells the judge the latest Sapling score so NULL can react to it", async () => {
    const calls = scripted(question, () => 0.97);
    await post(messages(1));
    expect(groq(calls)[0].user).toContain("Détecteur Sapling : 97 % IA");
  });
  it("falls back to the smaller model when the judge model is rate limited", async () => {
    const calls = scripted(c => c.model === "big" ? new Response("busy", { status: 429 }) : question());
    expect((await worker.fetch(request(messages(1)), fakeEnv({ GUARD_JUDGE_MODEL: "big" }))).status).toBe(200);
    expect(groq(calls).map(c => c.model)).toEqual(["big", "openai/gpt-oss-20b"]);
  });
  it("ignores malformed telemetry and forged traps instead of failing", async () => {
    scripted(question);
    const body = [{ role: "assistant", content: "Q", trap: { kind: "constraint", words: 99, letter: "z", start: null } },
      { role: "user", content: "Réponse." }];
    const response = await worker.fetch(request(body, [{ ms: -5, typed: "x" }]), fakeEnv());
    expect(response.status).toBe(200);
    expect((await response.json() as any).signals.map((s: any) => s.id)).not.toContain("constraint");
  });
});

describe("Verdict = Sapling average against fixed thresholds", () => {
  const final = (score: number) => messages(7).map((m, i) => m.role === "user" && i < 12 ? { ...m, ai_score: score } : m);
  it.each([[0.9, "ai", "IA"], [0.1, "human", "HUMAIN"], [0.5, "inconclusive", "INCONCLUSIF"]])(
    "average %s → %s, and the judge is told so", async (score, verdict, fr) => {
      const calls = scripted(verdictText, () => score);
      const result = await post(final(score));
      expect(sap(calls)).toHaveLength(1); // only the 7th answer was new
      expect(result).toMatchObject({ done: true, complete: true, question: null, verdict, suspicion: Math.round(score * 100) });
      expect(groq(calls)[0].user).toContain(`"verdict_impose":"${fr}"`);
    });
  it("hands the judge the true extremes instead of letting it pick them", async () => {
    const calls = scripted(verdictText, () => 0.97);
    const body = messages(7).map((m, i) => m.role === "user" && i < 12 ? { ...m, content: `Réponse ${i}`, ai_score: i === 3 ? 0.08 : 0.5 } : m);
    await post(body);
    const user = groq(calls)[0].user!;
    expect(user).toContain('"reponse_la_plus_suspecte":"tour 7, 97 % IA');
    expect(user).toContain('"reponse_la_plus_humaine":"tour 2, 8 % IA : « Réponse 3 »');
  });
  it("traps and keyboard are observations only: they never change the score", async () => {
    scripted(verdictText, () => 0.1);
    const pasted = Array.from({ length: 7 }, () => ({ ms: 1000, typed: 0, pasted: 27, deleted: 0 }));
    const result = await post(final(0.1), fakeEnv(), pasted);
    expect(result.against.map((s: any) => s.id)).toContain("paste");
    expect(result).toMatchObject({ suspicion: 10, verdict: "human" });
  });
});

describe("Server-built traps", () => {
  it("writes the absurd rule itself and returns it as a trap to echo back", async () => {
    scripted(() => reply({ reaction: "Hm.", question: "Quel est votre plat préféré ?", premisse: null }));
    const result = await post(messages(4));
    expect(result.tactic).toBe("La consigne absurde");
    expect(result.trap).toMatchObject({ kind: "constraint" });
    expect(result.question).toMatch(/^Répondez en exactement \S+ mots, sans la lettre « \w ».*Quel est votre plat préféré \?$/);
  });
  it("keeps a valid false premise as a trap and strips a reaction that leaks it", async () => {
    scripted(() => reply({ reaction: "Ah, ce bus rouge !", question: "Que sentait le carburant de ce bus rouge ?",
      premisse: { planted: "bus rouge", truth: "couleur jamais donnée" } }));
    const result = await post(messages(3));
    expect(result.trap).toEqual({ kind: "premise", planted: "bus rouge", truth: "couleur jamais donnée" });
    expect(result.reaction).toBeNull();
  });
  it("tells the judge a swallowed premise, so the reaction is grounded", async () => {
    const calls = scripted(question);
    await post([{ role: "assistant", content: "Le parfum de ce bus rouge ?", trap: { kind: "premise", planted: "bus rouge", truth: "?" } },
      { role: "user", content: "Ça sentait le diesel, lourd et âcre." }]);
    expect(groq(calls)[0].user).toContain("Fausse prémisse avalée");
  });
});

describe("Trap checkers", () => {
  const rule = { kind: "constraint" as const, words: 5, letter: "a", start: "Objection" };
  it("checks the absurd rule exactly", () => {
    expect(checkConstraint("Objection, le bleu très profond.", rule).weight).toBe(2);
    expect(checkConstraint("Objection, le bleu marine profond.", rule).weight).toBe(-1);
    expect(checkConstraint("Objection les lasagnes, j'ai pas compté", rule).weight).toBe(-2);
  });
  it("tells a corrected premise from a swallowed one", () => {
    for (const human of ["rouge ? il était blanc", "Non, c'était hier", "j'ai jamais dit ça", "il était pas rouge du tout", "vous confondez"])
      expect(checkPremise(human, "rouge", "?").weight, human).toBe(-3);
    for (const ai of ["Ça sentait le diesel, lourd et âcre.", "Pas de sucre dans ce souvenir, juste le diesel."])
      expect(checkPremise(ai, "rouge", "?").weight, ai).toBe(3);
  });
  it("refuses traps that do not match the question or the known rules", () => {
    expect(readTrap({ kind: "premise", planted: "vert", truth: "x" }, "Le bus rouge ?")).toBeNull();
    expect(readTrap({ kind: "constraint", words: 2, letter: "a", start: null }, "Q")).toBeNull();
    expect(readTrap(rule, "Q")).toEqual(rule);
  });
});

describe("Keyboard and typography observations", () => {
  it("lean human on casual, edited, slow typing", () => {
    const answers = ["bah jsp, hier soir je crois", "ouais le chat était roux mdr", "non c'était hier !! vous confondez", "ok"];
    const t = answers.map(a => ({ ms: a.length * 300, typed: a.length + 3, pasted: 0, deleted: 3 }));
    expect(analyse(answers, t).score).toBeLessThan(35);
  });
  it("lean machine on polished, uniform, formula-heavy answers", () => {
    const a = "Il est important de noter que ce moment, empreint de douceur — presque poétique — m'a fait sourire.";
    expect(analyse([a, a.replace("sourire", "rire"), a.replace("douceur", "tendresse")]).score).toBeGreaterThan(70);
  });
});
