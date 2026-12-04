/** Five opening questions; one is drawn at random for each interrogation, with no API call. */
export const OPENINGS = [
  'Un détail minuscule vous a fait sourire récemment ? Les portes automatiques ne comptent pas : elles sourient à tout le monde.',
  'Quelle est la dernière chose que vous avez ratée de peu ? Un bus, une marche, une blague : tout compte.',
  'Racontez-moi un objet que vous avez perdu récemment. Les clés sont acceptées, mais je soupire.',
  'Quel petit bruit de votre quotidien vous agace le plus ? Les alarmes de musée sont hors concours.',
  "Qu'avez-vous fait hier soir vers vingt et une heures ? Simple vérification d'alibi, rien de personnel.",
]

/** A random opening, different from `previous` (so "Recommencer" never repeats itself). */
export function randomOpening(previous?: string | null): string {
  const pool = OPENINGS.filter((q) => q !== previous)
  return pool[Math.floor(Math.random() * pool.length)] ?? OPENINGS[0]!
}
