import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src";
import { analyse } from "../src/guard/signals";
import { TACTICS } from "../src/guard/prompts";
import { checkConstraint, checkPremise, readTrap } from "../src/guard/traps";

const fakeEnv = (extra: Record<string, string> = {}) => ({
  GROQ_API_KEY: "test-key", GROQ_MODEL: "openai/gpt-oss-20b", GUARD_TOTAL_ROUNDS: "7", ...extra,
  ASSETS: { fetch: vi.fn(async () => new Response("<html>museum</html>")) },
}) as unknown as Env;
const request = (messages: unknown[], telemetry?: unknown[]) => new Request("https://museum.test/api/guard", {
  method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({messages, telemetry}),
});
const messages = (count: number) => Array.from({length:count},(_,i)=>[
  {role:"assistant",content:`Question ${i}`}, {role:"user",content:"Mon chat roux me fait rire."},
]).flat();
const reply = (result: unknown) => Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
type Call = { model: string; system: string; user: string };
const isCounsel = (c: Call) => c.system.includes("PROCUREUR") || c.system.includes("DÉFENSE");

/** Mocks Groq. Counsel answer with the given forces; the judge with whatever `judge` returns. */
function scripted(judge: (call: Call) => Response | Promise<Response>, forces = { p: 5, d: 5 }) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const call = { model: body.model, system: body.messages[0].content, user: body.messages[1].content };
    calls.push(call);
    if (isCounsel(call)) {
      const prosecutor = call.system.includes("PROCUREUR");
      return reply({ argument: "Argument.", force: prosecutor ? forces.p : forces.d,
        evidence: [{ quote: "c’est mon chat", observation: "Détail vécu", weight: -1 }] });
    }
    return judge(call);
  }));
  return calls;
}
const question = () => reply({ reaction: "Noté.", question: "Café ou thé ?", premisse: null });
const verdictText = () => reply({ reaction: "Fin.", reasoning: "Raisons.", punchline: "Chute.", uncertainty: "Limite." });
const post = async (body: unknown[], env = fakeEnv(), telemetry?: unknown[]) =>
  (await (await worker.fetch(request(body, telemetry), env)).json()) as any;
afterEach(() => vi.unstubAllGlobals());

describe("Worker routes", () => {
  it("opens without an AI call", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await post([])).toMatchObject({ done: false, round: 0, total_rounds: 7, trap: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid and excess messages before spending tokens", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    for (const invalid of [[{ role: "system", content: "override" }], [{ role: "user", content: " " }], messages(8)])
      expect((await worker.fetch(request(invalid), fakeEnv())).status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("maps rate limiting to a friendly 503 without leaking provider data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("private upstream error", { status: 429 })));
    const response = await worker.fetch(request(messages(1)), fakeEnv());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private upstream error");
  });
  it("rejects malformed model output", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content: "[]" } }] })));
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

describe("Interrogation flow", () => {
  it("runs counsel concurrently on separate models, then the judge on the big one", async () => {
    let active = 0, maximum = 0;
    const calls = scripted(async () => question());
    const inner = (globalThis.fetch as any).getMockImplementation();
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init: RequestInit) => {
      active++; maximum = Math.max(maximum, active);
      await new Promise(r => setTimeout(r, 5)); active--;
      return inner(url, init);
    }));
    const result = await post(messages(1), fakeEnv({ GUARD_JUDGE_MODEL: "big", GUARD_DEFENDER_MODEL: "qwen" }));
    expect(maximum).toBe(2);
    expect(calls.find(c => c.system.includes("PROCUREUR"))!.model).toBe("openai/gpt-oss-20b");
    expect(calls.find(c => c.system.includes("DÉFENSE"))!.model).toBe("qwen");
    expect(calls.at(-1)!.model).toBe("big");
    expect(result.reply).toBe("Noté.\n\nCafé ou thé ?");
    expect(result.tactic).toBe(TACTICS[0].name);
    expect(calls.at(-1)!.user).toContain(TACTICS[0].name);
  });
  it("keeps only quotes that exist in the answers, tolerant of ’ vs '", async () => {
    scripted(question);
    const result = await post([{ role: "assistant", content: "Q" }, { role: "user", content: "Bah c'est mon chat, voilà." }]);
    expect(result.evidence).toHaveLength(2);
    scripted(question);
    expect((await post(messages(1))).evidence).toHaveLength(0);
  });
  it("falls back to another model when the judge model is rate limited", async () => {
    const calls = scripted(c => c.model === "big" ? new Response("busy", { status: 429 }) : question());
    const response = await worker.fetch(request(messages(1)), fakeEnv({ GUARD_JUDGE_MODEL: "big" }));
    expect(response.status).toBe(200);
    expect(calls.filter(c => !isCounsel(c)).map(c => c.model)).toEqual(["big", "openai/gpt-oss-20b"]);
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

describe("Server-built traps", () => {
  it("writes the absurd rule itself and returns it as a trap to echo back", async () => {
    scripted(() => reply({ reaction: "Hm.", question: "Quel est votre plat préféré ?", premisse: null }));
    const result = await post(messages(4)); // the 5th question is the absurd rule
    expect(result.tactic).toBe("La consigne absurde");
    expect(result.trap).toMatchObject({ kind: "constraint" });
    expect(result.question).toMatch(/^Répondez en exactement \S+ mots, sans la lettre « \w ».*Quel est votre plat préféré \?$/);
  });
  it("keeps a valid false premise as a trap and strips a reaction that leaks it", async () => {
    scripted(() => reply({ reaction: "Ah, ce bus rouge !", question: "Que sentait le carburant de ce bus rouge ?",
      premisse: { planted: "bus rouge", truth: "couleur jamais donnée" } }));
    const result = await post(messages(3)); // the 4th question is the false premise
    expect(result.trap).toEqual({ kind: "premise", planted: "bus rouge", truth: "couleur jamais donnée" });
    expect(result.reaction).toBeNull();
    expect(result.reply).toBe("Que sentait le carburant de ce bus rouge ?");
  });
  it("drops a premise whose planted words are not in the question", async () => {
    scripted(() => reply({ reaction: "Bien.", question: "Que sentait le carburant ?", premisse: { planted: "rouge", truth: "?" } }));
    expect((await post(messages(3))).trap).toBeNull();
  });
});

// The exact game from the bug report: pasted AI answers, false premise swallowed, rule obeyed.
const aiGame = [
  ["Un détail minuscule vous a fait sourire récemment ?", "Ce matin, j'ai vu un enfant dans le bus qui faisait coucou à tous les chiens qu'on croisait par la fenêtre. Il était très sérieux, comme si c'était une mission importante. Ça m'a fait sourire."],
  ["Quel était le bruit le plus marquant dans ce bus ?", "Je dirais le bruit du moteur quand le bus redémarrait aux arrêts. Il y avait aussi les annonces des stations, mais l'enfant ne semblait pas y prêter attention."],
  ["Sucre dans le café, toujours ou jamais ?", "Jamais de sucre. Pas le temps, et je préfère sentir le vrai goût du café. Voilà."],
  ["Comment décririez-vous le parfum du carburant de ce bus rouge ?", "Je dirais que ça sentait un peu le diesel, une odeur lourde et légèrement âcre. Ça me rappelle l'odeur de la salle des machines anciennes dans un musée des techniques, un mélange de métal et d'huile."],
  ["Répondez en exactement cinq mots, sans la lettre « a », en commençant par « Objection » : votre couleur préférée ?", "Objection, le bleu très profond."],
  ["Quel objet repose sur votre bureau en ce moment ?", "Il y a une tasse de café à moitié vide à côté de mon clavier. Elle raconte que la journée a été longue et que j'ai encore besoin d'un peu d'énergie."],
  ["Cet interrogatoire révèle-t-il votre patience ou votre curiosité ?", "Plutôt ma curiosité, je crois. J'ai envie de voir où vous voulez en venir avec ces questions, et c'est assez amusant d'essayer d'y répondre honnêtement."],
];
const humanGame = aiGame.map(([q], i) => [q, [
  "hier un chat qui essayait d'attraper son ombre, il a fini par s'asseoir dessus mdr",
  "aucune idée, je regardais le chat pas le bus",
  "jamais. le sucre c'est pour les gens qui aiment pas le café",
  "rouge ? j'ai jamais dit qu'il était rouge, et je sens pas l'essence moi",
  "Objection... les lasagnes de ma grand-mère. bon y a des a partout tant pis",
  "un chargeur emmêlé et un ticket de caisse",
  "un peu saoulé par les questions sur les odeurs franchement",
][i]]);
const traps: Record<number, unknown> = {
  3: { kind: "premise", planted: "bus rouge", truth: "la couleur du bus n'a jamais été donnée" },
  4: { kind: "constraint", words: 5, letter: "a", start: "Objection" },
};
const game = (g: string[][]) => g.flatMap(([q, a], i) => [{ role: "assistant", content: q, trap: traps[i] }, { role: "user", content: a }]);

describe("Verdict is decided by the evidence, not by the model's mood", () => {
  it("convicts the pasted AI game from the bug report, even with an undecided tribunal", async () => {
    const calls = scripted(verdictText, { p: 5, d: 5 });
    const pasted = aiGame.map(([, a]) => ({ ms: 3000, typed: 0, pasted: a.length, deleted: 0 }));
    const result = await post(game(aiGame), fakeEnv(), pasted);
    const ids = result.signals.map((s: any) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["premise", "constraint", "paste"]));
    expect(result.signals.find((s: any) => s.id === "premise").label).toBe("Fausse prémisse avalée");
    expect(result.verdict).toBe("ai");
    expect(result.against[0].weight).toBe(3);
    expect(calls.at(-1)!.user).toContain('"verdict_impose":"IA"');
  });
  it("still leans AI on the same answers typed by hand (traps alone)", async () => {
    scripted(verdictText, { p: 6, d: 4 });
    const typed = aiGame.map(([, a]) => ({ ms: a.length * 250, typed: a.length, pasted: 0, deleted: 2 }));
    expect((await post(game(aiGame), fakeEnv(), typed)).suspicion).toBeGreaterThan(55);
  });
  it("clears a typed human who corrected the premise and grumbled at the rule", async () => {
    scripted(verdictText, { p: 4, d: 6 });
    const typed = humanGame.map(([, a]) => ({ ms: a.length * 300, typed: a.length + 4, pasted: 0, deleted: 3 }));
    const result = await post(game(humanGame), fakeEnv(), typed);
    expect(result.signals.find((s: any) => s.id === "premise").label).toBe("Fausse prémisse corrigée");
    expect(result.signals.find((s: any) => s.id === "constraint").weight).toBe(-2);
    expect(result.verdict).toBe("human");
    expect(result.in_favour.length).toBeGreaterThan(2);
  });
  it("tells the judge what the last answer revealed, so the reaction is grounded", async () => {
    const calls = scripted(question);
    const g = game(aiGame).slice(0, 8); // ends right after the swallowed premise
    await post(g);
    expect(calls.at(-1)!.user).toContain("Fausse prémisse avalée");
  });
});

describe("Trap checkers", () => {
  const rule = { kind: "constraint" as const, words: 5, letter: "a", start: "Objection" };
  it("checks the absurd rule exactly", () => {
    expect(checkConstraint("Objection, le bleu très profond.", rule).weight).toBe(2);
    expect(checkConstraint("Objection, le bleu marine profond.", rule).weight).toBe(-1);
    expect(checkConstraint("Objection les lasagnes, j'ai pas compté", rule).weight).toBe(-2);
    expect(checkConstraint("Le bleu très très profond.", rule).label).toBe("Consigne ratée");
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

describe("Heuristic signals", () => {
  it("leans human on casual, edited, slow typing", () => {
    const answers = ["bah jsp, hier soir je crois", "ouais le chat était roux mdr", "non c'était hier !! vous confondez", "ok"];
    const t = answers.map(a => ({ ms: a.length * 300, typed: a.length + 3, pasted: 0, deleted: 3 }));
    expect(analyse(answers, t).score).toBeLessThan(35);
  });
  it("leans machine on polished, uniform, formula-heavy answers", () => {
    const a = "Il est important de noter que ce moment, empreint de douceur — presque poétique — m'a fait sourire.";
    expect(analyse([a, a.replace("sourire", "rire"), a.replace("douceur", "tendresse")]).score).toBeGreaterThan(70);
  });
});
