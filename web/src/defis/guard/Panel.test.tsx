import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getGuardMood, setGuardMood } from '../../shared/guardMood'
import { OPENINGS } from './openings'
import Panel from './Panel'

beforeEach(() => {
  // jsdom has no canvas: the seismograph simply does not draw.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  setGuardMood('idle')
})

const base = {
  reaction: null, question: null, tactic: null, trap: null, round: 1, total_rounds: 7, suspicion: 20,
  scores: [0.2], low_confidence: true, signals: [], punchline: null, uncertainty: 'Limite.', against: [], in_favour: [],
}
const next = (question: string, extra: object = {}) => ({ ...base, reply: question, done: false, question, ...extra })
const final = (label: 'humain' | 'IA' | 'indécis', extra: object = {}) => ({
  ...base, round: 7, suspicion: label === 'IA' ? 90 : 10, scores: [0.9], reply: 'Mon enquête est terminée.', done: true,
  punchline: 'Le café ne ment jamais.',
  verdict: { label, confidence: 90, reasons: ['Sapling : 90 % IA.', 'Une faute de frappe.'], doubt: 'Une IA dressée pourrait faire pareil.' },
  ...extra,
})
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
function mockFetch(...responses: Promise<Response>[]) {
  const fn = vi.fn()
  for (const r of responses) fn.mockReturnValueOnce(r)
  vi.stubGlobal('fetch', fn)
  return fn
}
const open = (onClose = () => {}) => {
  render(<Panel onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: /Commencer/ }))
}
const type = (text: string) => {
  fireEvent.change(screen.getByLabelText(/Votre réponse/), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
}

test('welcome screen, then a random opening question with no API call', () => {
  const fetchMock = mockFetch()
  const onClose = vi.fn()
  render(<Panel onClose={onClose} />)
  expect(screen.getByRole('heading', { name: 'Le gardien' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Commencer/ }))
  expect(OPENINGS.some((q) => screen.queryByText(q))).toBe(true)
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
  expect(onClose).toHaveBeenCalledOnce()
})

test('sends the conversation with telemetry, shows the reply and the Sapling score of the answer', async () => {
  const fetchMock = mockFetch(reply(next('Et ton souvenir de 2006 ?', { trap: { kind: 'premise', planted: 'souvenir', truth: '?' } })))
  open()
  type('Plutôt bien, merci')
  expect(await screen.findByText('Et ton souvenir de 2006 ?')).toBeTruthy()
  expect(screen.getByText('Sapling 20 %')).toBeTruthy()
  const [url, init] = fetchMock.mock.calls[0]!
  expect(url).toBe('/api/guard')
  const body = JSON.parse(init.body as string) as { messages: { role: string }[]; telemetry: unknown[] }
  expect(body.messages.map((m) => m.role)).toEqual(['assistant', 'user'])
  expect(body.telemetry).toHaveLength(1)
})

test('echoes each trap and Sapling score back, so nothing is scored twice', async () => {
  const fetchMock = mockFetch(
    reply(next('Q2 ?', { trap: { kind: 'constraint', words: 5, letter: 'a', start: null } })),
    reply(next('Q3 ?', { round: 2, scores: [0.2, 0.7] })),
  )
  open()
  type('Première')
  await screen.findByText('Q2 ?')
  type('Seconde')
  await screen.findByText('Q3 ?')
  const body = JSON.parse(fetchMock.mock.calls[1]![1].body as string) as { messages: Record<string, unknown>[] }
  expect(body.messages[1]).toEqual({ role: 'user', content: 'Première', ai_score: 0.2 })
  expect(body.messages[2]).toMatchObject({ role: 'assistant', trap: { kind: 'constraint' } })
})

test('Enter sends, Shift+Enter does not', async () => {
  const fetchMock = mockFetch(reply(next('Ok ?')))
  open()
  const box = screen.getByLabelText(/Votre réponse/)
  fireEvent.change(box, { target: { value: 'Salut' } })
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(await screen.findByText('Ok ?')).toBeTruthy()
})

test('shows a busy state while waiting and disables sending', async () => {
  let release: (r: Response) => void = () => {}
  mockFetch(new Promise<Response>((resolve) => (release = resolve)))
  open()
  type('Salut')
  expect(await screen.findByText('Le gardien réfléchit…')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
  release(new Response(JSON.stringify(next('Ok ?'))))
  await waitFor(() => expect(screen.queryByText('Le gardien réfléchit…')).toBeNull())
})

test('a 503 without retry shows the server message and allows a manual retry', async () => {
  const fetchMock = mockFetch(reply({ error: 'Le gardien est parti sans ses clés.' }, 503), reply(next('Me revoilà ?')))
  open()
  type('Salut')
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Le gardien est parti sans ses clés.')
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByText('Me revoilà ?')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a busy 503 is retried automatically after a wait', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const fetchMock = mockFetch(reply({ error: 'Le gardien reprend son souffle…', retry: true }, 503), reply(next('Patience ?')))
  open()
  type('Salut')
  expect(await screen.findByText(/fait la queue \(1\/2\)/)).toBeTruthy()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(7000)
  })
  expect(await screen.findByText('Patience ?')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a verdict is shown as a card with reasons and doubt, and the input goes away', async () => {
  mockFetch(reply(final('humain')))
  open()
  type('Dernière réponse')
  expect(await screen.findByRole('heading', { name: /Verdict du gardien : humain/ })).toBeTruthy()
  expect(screen.getByText('Une faute de frappe.')).toBeTruthy()
  expect(screen.getByText(/Une IA dressée/)).toBeTruthy()
  expect(screen.getByText(/Le café ne ment jamais/)).toBeTruthy()
  expect(screen.queryByLabelText(/Votre réponse/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Recommencer/ }))
  expect(screen.getByLabelText(/Votre réponse/)).toBeTruthy()
  expect(screen.queryByText(/Verdict du gardien/)).toBeNull()
})

test('mood: thinking while waiting, speaking on reply, idle 1500 ms later', async () => {
  vi.useFakeTimers()
  let release: (r: Response) => void = () => {}
  mockFetch(new Promise<Response>((resolve) => (release = resolve)))
  open()
  expect(getGuardMood()).toBe('idle')
  type('Salut')
  expect(getGuardMood()).toBe('thinking')
  await act(async () => {
    release(new Response(JSON.stringify(next('Ok ?'))))
    await vi.advanceTimersByTimeAsync(0)
  })
  expect(screen.getByText('Ok ?')).toBeTruthy()
  expect(getGuardMood()).toBe('speaking')
  act(() => {
    vi.advanceTimersByTime(1499)
  })
  expect(getGuardMood()).toBe('speaking')
  act(() => {
    vi.advanceTimersByTime(1)
  })
  expect(getGuardMood()).toBe('idle')
})

test('mood: a verdict sets verdict:<label> and stays', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  mockFetch(reply(final('IA')))
  open()
  type('Dernière')
  await screen.findByRole('heading', { name: /Verdict du gardien : IA/ })
  expect(getGuardMood()).toBe('verdict:IA')
  act(() => {
    vi.advanceTimersByTime(5000)
  })
  expect(getGuardMood()).toBe('verdict:IA')
})

test('mood: indécis verdict', async () => {
  mockFetch(reply(final('indécis')))
  open()
  type('Dernière')
  await screen.findByRole('heading', { name: /Verdict du gardien : indécis/ })
  expect(getGuardMood()).toBe('verdict:indécis')
})

test('mood: the verdict still shows with prefers-reduced-motion', async () => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query.includes('prefers-reduced-motion'), media: query, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null,
  })))
  mockFetch(reply(final('IA')))
  open()
  type('Dernière')
  await screen.findByRole('heading', { name: /Verdict du gardien : IA/ })
  expect(getGuardMood()).toBe('verdict:IA')
})

test('mood: a failed request does not leave the guard thinking', async () => {
  mockFetch(reply({ error: 'Panne' }, 503))
  open()
  type('Salut')
  await screen.findByRole('alert')
  expect(getGuardMood()).toBe('idle')
})

test('mood: Recommencer and Quitter return to idle', async () => {
  mockFetch(reply(final('humain')), reply(final('humain')))
  open()
  type('Dernière')
  await screen.findByRole('heading', { name: /Verdict du gardien : humain/ })
  expect(getGuardMood()).toBe('verdict:humain')
  fireEvent.click(screen.getByRole('button', { name: /Recommencer/ }))
  expect(getGuardMood()).toBe('idle')
  type('Encore')
  await screen.findByRole('heading', { name: /Verdict du gardien : humain/ })
  fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
  expect(getGuardMood()).toBe('idle')
})

test('mood: unmounting resets to idle and cancels the pending timer', async () => {
  mockFetch(reply(next('Ok ?')))
  const { unmount } = render(<Panel onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: /Commencer/ }))
  type('Salut')
  await screen.findByText('Ok ?')
  expect(getGuardMood()).toBe('speaking')
  unmount()
  expect(getGuardMood()).toBe('idle')
  setGuardMood('verdict:IA')
  await new Promise((r) => setTimeout(r, 1600))
  expect(getGuardMood()).toBe('verdict:IA')
})
