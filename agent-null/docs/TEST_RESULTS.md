# Test results — TypeScript Worker migration

Executed 3 December 2026.

| Check | Result | Evidence / scope |
|---|---|---|
| web production build | PASS | TypeScript + Vite, 1911 modules |
| wrangler types | PASS | Generated worker-configuration.d.ts from bindings |
| server oxlint | PASS | src and test |
| server TypeScript | PASS | tsc --noEmit |
| Worker unit tests | PASS | Six tests calling worker.fetch(request, fakeEnv()) |
| Opening / input checks | PASS | Empty session makes no AI request; invalid roles/empty/excess messages rejected |
| Adversarial orchestration | PASS | Mocked calls overlap, exactly three requests, invented quotes removed, seven-answer completion |
| Provider error handling | PASS | Mocked 429 becomes 503; malformed JSON output rejected |
| Static / curl routing | PASS | Mocked ASSETS fallback and plain-text curl root |
| Worker bundle dry run | PASS | 12.54 KiB / gzip 4.71 KiB; no deployment |
| Local Wrangler runtime | PASS | GET health, POST opening, HTML root and curl text root checked on port 8787 |
| Live Groq on Worker | NOT RUN | Migrated fetch adapter not exercised with a paid/live request in this change |
| Browser visual / keyboard session | NOT RUN | Build and HTTP checks only |
| Genuine human session | NOT RUN | Manual session/export still required |
| Full museum curl / KV integration | NOT IMPLEMENTED | Supplied by Roles A/C in the shared app |
| Deployment / free-tier CPU measurement | NOT RUN | No Cloudflare deployment; local checks cannot prove 10 ms CPU budget |

The previous Python test results are historical. Python is no longer the active backend.

## Detective upgrade — 4 December 2026

| Check | Result | Evidence / scope |
|---|---|---|
| server lint / typecheck / tests | PASS | 15 Vitest tests: traps rotate, reaction + question, per-agent models, judge fallback on 429, telemetry forwarded and validated, verdict/score consistency, quote matching across ’ and ', heuristic scoring both ways |
| Worker bundle dry run | PASS | 26.46 KiB / gzip 9.86 KiB |
| web build | PASS | tsc + Vite |
| Browser (headless Chromium) | PASS | typing + real Ctrl+V paste: seismograph spike, live remark, signals and tribunal updated; no console errors; 1280 px and 480 px |
| Live AI-visitor session | PASS | `evaluation/ai_conversations/ai_session_v2.json`: gpt-oss-120b answers pasted, 7 rounds, verdict **ai** at 85 %; it swallowed the false premise and followed the 5-word rule perfectly |
| Live replayed human answers | PARTIAL | scripted answers (not adaptive), used only to tune prompts; suspicion fell to 17–25 % after the visitor corrected the false premise |
| Genuine human session | NOT RUN | needs a person typing in the browser |
| Deployment / free-tier CPU | NOT RUN | heuristics are a few regexes over ≤ 8 short answers |

## Server-checked traps — 4 December 2026 (later)

Bug report: an AI game ended "inconclusive" (tribunal 55, measured 82). The judge model had claimed that the visitor corrected a premise they had actually swallowed, missed a perfectly followed rule, and invented a spelling mistake.

| Check | Result | Evidence / scope |
|---|---|---|
| server lint / typecheck / tests | PASS | 21 tests, including the exact bug-report game (pasted → **ai**; same answers typed → still > 55 %) and a human mirror (corrects premise, grumbles at the rule → **human**) |
| Trap checkers | PASS | "Objection, le bleu très profond." = rule followed; 5 correction phrasings caught; forged traps rejected |
| Worker bundle dry run | PASS | 32.82 KiB / gzip 12.02 KiB |
| Live AI-visitor session | PASS | `evaluation/ai_conversations/ai_session_v3.json`: premise swallowed (+3), 6-word rule obeyed (+2), pasted → **ai** at 88 %, reasoning cites only real clues |
| Verdict card in browser | PASS | headless Chromium, real final result replayed through a mocked API, no errors |
| Genuine human session | NOT RUN | needs a person typing |

## Sapling detector — 4 December 2026

Detection moved from the Groq prosecutor/defence to the Sapling AI Detector. The percentage is the length-weighted average of the per-answer Sapling scores.

| Check | Result | Evidence / scope |
|---|---|---|
| Averaging method chosen on data | DONE | per answer + length-weighted: AI 90–94 %, casual human 10 %, polished human 57 %; whole transcript as one text misclassified both ways |
| server lint / typecheck / tests | PASS | 25 tests: each answer scored once (scores echoed), weighted average, thresholds → ai / human / inconclusive, Sapling 429 and missing key → 503, observations never change the score, judge gets the true extremes |
| Worker bundle dry run | PASS | 31.68 KiB / gzip 11.56 KiB |
| Live AI-visitor session | PASS | `evaluation/ai_conversations/ai_session_sapling.json`: per-answer 82 94 89 97 10 8 95 % → **ai, 85 %**; one Sapling call per round |
| Verdict wording (live replay) | PASS | cites the true extremes (round 4, 97 %; round 6, 8 %) and a correctly directed observation |
| UI (headless Chromium) | PASS | Sapling panel, observations panel, verdict card; no console errors |
| Genuine human session | NOT RUN | needs a person typing |
