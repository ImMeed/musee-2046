# Detection strategy

Agent NULL looks for a machine in three ways: it sets traps, it measures how you type, and it puts both before a small tribunal. It plays a game; it is not a forensic classifier.

**Design rule: the language model asks; the server judges.** Models miscount letters, misread whether a premise was corrected, and invent evidence. So every outcome that can be checked is checked by code, and the verdict is arithmetic.

## 1. Seven traps, one per question

The opening question asks for an anecdote. After that, the Worker gives the detective one technique per round, so the subject always changes and NULL cannot fixate on one story:

| # | Technique | What a human tends to do | What an AI tends to do |
|---|---|---|---|
| 2 | **The useless detail**: a sound or smell from the anecdote | vague, odd, irrelevant details | neat, decorative details |
| 3 | **The cut**: a trivial binary choice, no nuance allowed | picks a side, in bad faith | weighs both sides |
| 4 | **The false premise**: an earlier detail, quietly distorted | corrects it, sometimes irritated | goes along with it |
| 5 | **The absurd rule**: "exactly five words, no letter a" | grumbles, cheats, misses | follows it perfectly |

Rounds 4 and 5 are **checked by the server, not the model**. For the absurd rule, the server writes the rule itself (word count, forbidden letter, first word) and counts the answer. For the false premise, the judge must name the false words it planted. They must appear in its question, or the trap is discarded. The server then looks for pushback ("non", "j'ai jamais dit", "rouge ?", "c'était pas…"). Each trap travels with its question and is echoed back by the browser, so the Worker keeps no state.

| Checked outcome | Weight |
|---|---|
| False premise swallowed / corrected | +3 / −3 |
| Rule followed exactly / missed / missed with a complaint | +2 / −1 / −2 |
| 6 | **Here and now**: what is on your table right now | something banal and specific | a catalogue scene |
| 7 | **The mirror**: what do you think of this interrogation | a real emotion | smooth politeness |

The detective never names the technique. Each turn it first reacts to the last answer (a barb, a reply to a protest, a contradiction it caught), then asks the next question.

## 2. Measured fingerprints (no AI involved)

While the visitor types, the browser counts typed characters, pasted characters, deletions and elapsed time. Only these four numbers are sent, with each answer. Nothing is stored. The Worker turns them into weighted clues in a few regular expressions (under 1 ms of CPU):

- **Toward a machine:** a pasted answer, typing faster than 14 characters/s, assistant phrases ("il est important de", "n'hésitez pas"), Markdown lists, em dashes, answers of near-identical length, consistent verbosity.
- **Toward a human:** deletions and hesitation, slow typing, casual speech ("bah", "jsp", "mdr"), missing capitals or full stops, very short answers, uneven lengths.

The "Sismographe de sincérité" (sincerity seismograph) shows this as it happens. A paste makes a red spike, and NULL mutters a remark the moment it happens.

## 3. The tribunal

| Agent | Model (Groq) | Role |
|---|---|---|
| Prosecutor | `openai/gpt-oss-20b` | best honest case for "AI", with exact quotes |
| Defence | `qwen/qwen3.8-27b` | best honest case for "human", plus the limits of detection |
| Agent NULL (judge) | `openai/gpt-oss-120b` | reacts, asks the next question, gives the verdict |

Prosecutor and defence run in parallel on different models, so they are independent and each has its own rate-limit quota. A quote counts as evidence only if it appears in the visitor's answers. If the judge model is busy, the judge falls back to another model.

Each counsel rates the strength of its own case from 0 to 10. **Tribunal** = 50 + 5 × (prosecution − defence).

**Final score** = tribunal + 6 × (sum of the verified weights: traps, keyboard, typography). **Verdict** ≥ 62 → IA, ≤ 38 → HUMAIN, otherwise INCONCLUSIF. The judge model is told the verdict and only explains it, using the server's list of facts. The final card shows the server's own lists, "Ce qui accuse" and "Ce qui disculpe", so no explanation can rest on an invented clue.

## Limits

- A paste is not proof: people write elsewhere and copy. An AI answer retyped by hand leaves no keyboard trace at all.
- A capable model told to "write like a careless teenager" can get past the style clues. The traps are harder to dodge, but not impossible.
- An inattentive human can miss the false premise (+3 toward AI). A careful human can follow the rule perfectly (+2). One trap alone never decides the verdict.
- Pushback detection is a list of French phrases: an unusual way of correcting can be missed.
- Seven short answers is a tiny sample. Language level, accessibility tools, dictation and autocorrect all skew the clues.
- The verdict is entertainment and must not be used to make decisions about anyone.
