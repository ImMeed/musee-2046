import type { FieldDiff } from './diff'

export default function DiffView({ diffs, isNew }: { diffs: FieldDiff[]; isNew: boolean }) {
  const changed = diffs.filter((d) => d.changed)
  const same = diffs.filter((d) => !d.changed)
  return (
    <section aria-labelledby="docagent-diff" className="flex flex-col gap-3">
      <h3 id="docagent-diff" className="micro text-bone">
        {isNew ? 'Nouvelle fiche' : 'Modifications proposées'}
      </h3>
      {changed.length === 0 && <p className="text-bone-dim">Aucune modification.</p>}
      <ul className="flex flex-col gap-3">
        {changed.map((d) => (
          <li key={d.key} className="border border-night-3 bg-night p-3">
            <p className="micro">{d.label}</p>
            {!isNew && (
              <p className="mt-2 whitespace-pre-wrap border-l-2 border-dashed border-memory py-1 pl-3 text-memory">
                <span className="sr-only">Avant : </span>
                <del>{d.before || '—'}</del>
              </p>
            )}
            <p className="mt-2 whitespace-pre-wrap border-l-2 border-future py-1 pl-3 text-bone">
              <span className="sr-only">Après : </span>
              <ins className="no-underline">{d.after || '—'}</ins>
            </p>
          </li>
        ))}
      </ul>
      {same.length > 0 && !isNew && (
        <p className="text-sm text-bone-dim">Inchangé : {same.map((d) => d.label).join(', ')}.</p>
      )}
    </section>
  )
}
