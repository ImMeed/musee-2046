# Detection strategy

Agent NULL interrogates the visitor through seven questions, each one a trap. A dedicated AI-text detector, **Sapling**, scores every answer. The final percentage is the average of those scores. It plays a game; it is not a forensic classifier.

## The score: Sapling, answer by answer

| | |
|---|---|
| Engine | [Sapling AI Detector](https://sapling.ai/docs/api/detector) (`POST /api/v1/aidetect`), called from the Worker with a secret key |
| Per answer | Sapling returns the probability (0–1) that the text was written by an AI |
| Final score | the average of all answers, **weighted by length** |
| Verdict | ≥ 65 % → IA · ≤ 35 % → HUMAIN · otherwise INCONCLUSIF |

**Why per answer and length-weighted:** we measured both on known conversations before choosing.

| Conversation | Plain mean | Length-weighted | All answers as one text |
|---|---|---|---|
| AI, pasted (fridge) | 84 % | **94 %** | 100 % |
| AI, pasted (pigeon) | 81 % | **90 %** | 40 % ✗ |
| Human, casual | 11 % | **10 %** | 81 % ✗ |
| Human, polished | 54 % | **57 %** (inconclusive) | 87 % ✗ |

Scoring the transcript as one text was badly wrong in both directions. Short answers are noise: a five-word AI answer scored 8 %. Weighting by length keeps that noise from pulling the average around.

Each answer is scored once. The browser sends earlier scores back with the conversation, so a round costs one Sapling call and one Groq call.

## The interrogation: Groq, as Agent NULL

The judge model (`openai/gpt-oss-120b` on Groq, falling back to `openai/gpt-oss-20b` when busy) only **asks questions and explains**. It never computes the score or the verdict. Each round it receives the latest Sapling score and the guard's observations, reacts to the last answer, then asks the next trap:

| # | Trap | Human tends to | AI tends to |
|---|---|---|---|
| 2 | A useless sensory detail of the anecdote | be vague, odd | give neat, decorative details |
| 3 | A trivial binary choice, no nuance | pick a side in bad faith | weigh both sides |
| 4 | **False premise**: an earlier detail, quietly changed | correct it | go along with it |
| 5 | **Absurd rule**: "exactly four words, no letter e" | grumble, miss | follow it perfectly |
| 6 | What is on your table right now | name something banal | describe a catalogue scene |
| 7 | What do you think of this interrogation | show a real emotion | stay smoothly polite |

At the end, the server hands the judge the imposed verdict, the true most and least suspicious answers (picked by code), and the guard's observations already sorted "toward AI" / "toward human". The judge only puts them into words.

## The guard's observations (shown, not scored)

The server checks the two key traps itself. It counts words and letters for the rule, and looks for pushback such as "non" or "j'ai jamais dit" for the false premise. The browser measures typing: typed vs pasted characters, deletions, time. Typography is checked too: assistant phrases, em dashes, uniform polish.

These make NULL's remarks precise ("vous avez suivi la consigne sans un seul « i » rebelle"). They appear in the "Observations du gardien" panel and the verdict card, **but they never change the Sapling percentage**.

## Limits

- Sapling flags almost every answer here as `low_confidence: short_text`. Seven short answers is a small sample, and single scores swing (one human answer scored 55 %, one AI answer 8 %). The average dampens this, but does not remove it.
- A careful human with polished French lands in the middle (57 % in our test): the honest result is "inconclusive".
- An AI told to write casually, or an AI answer rewritten by hand, can lower its score.
- Each answer's text is sent to Sapling, a third-party service, for scoring. Nothing is stored by us.
- The verdict is entertainment and must not be used to make decisions about anyone.
