# Demo script (≤ 2 minutes)

**0–15 s:** The 3D hall. Click the guard statue in the centre: the défi drawer opens on "Le gardien".

**15–30 s:** "Commencer l'interrogatoire". A random opening question appears instantly. Type an answer and press Enter.

**30–70 s:** Cut across selected rounds of a full, pre-run session, labelled "selected moments". Show:
- the "Sapling XX %" tag under each answer and the score meter moving;
- the false-premise trap and the absurd rule ("exactement cinq mots, sans la lettre « a »");
- a Ctrl+V: the seismograph spikes, the guard mutters, a record-scratch plays.

**70–100 s:** The final report: verdict (IA / Humain / Indécis), punchline, reasons, Sapling average, the guard's observations "hors score", and "Mon doute". The statue's visor in the hall takes the verdict colour.

**100–120 s:** Run it once with an AI's answers pasted in (verdict IA) to contrast with the human run. Close on the uncertainty line: a deduction game, not a proof.

Capture: `npm run build` in `web/`, `npx wrangler dev` in `server/` with `GROQ_API_KEY` and `SAPLING_API_KEY` in `server/.dev.vars`. Keep the uncertainty notice visible in the verdict shot.
