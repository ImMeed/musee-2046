import type { FieldDiff } from './diff'

export default function DiffView({ diffs, isNew }: { diffs: FieldDiff[]; isNew: boolean }) {
  const changed = diffs.filter((d) => d.changed)
  const same = diffs.filter((d) => !d.changed)
  return (
    <section aria-labelledby="docagent-diff" className="flex flex-col gap-3">
      <h3 id="docagent-diff" className="text-lg font-semibold">
        {isNew ? 'Nouvelle fiche' : 'Modifications proposées'}
      </h3>
      {changed.length === 0 && <p className="text-stone-300">Aucune modification.</p>}
      <ul className="flex flex-col gap-3">
        {changed.map((d) => (
          <li key={d.key} className="rounded border border-stone-600 p-3">
            <p className="text-sm font-semibold uppercase tracking-wide text-stone-300">{d.label}</p>
            {!isNew && (
              <p className="mt-1 whitespace-pre-wrap rounded bg-red-950 p-2 text-red-100">
                <span className="sr-only">Avant : </span>
                <del>{d.before || '—'}</del>
              </p>
            )}
            <p className="mt-1 whitespace-pre-wrap rounded bg-emerald-950 p-2 text-emerald-100">
              <span className="sr-only">Après : </span>
              <ins className="no-underline">{d.after || '—'}</ins>
            </p>
          </li>
        ))}
      </ul>
      {same.length > 0 && !isNew && (
        <p className="text-sm text-stone-300">Inchangé : {same.map((d) => d.label).join(', ')}.</p>
      )}
    </section>
  )
}
