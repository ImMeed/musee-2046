import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGuardMood, setGuardMood } from '../../shared/guardMood'
import Panel from './Panel'

afterEach(() => {
  vi.useRealTimers()
  setGuardMood('idle')
})

const reply = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }))

function mockFetch(...responses: Promise<Response>[]) {
  const fn = vi.fn()
  for (const r of responses) fn.mockReturnValueOnce(r)
  vi.stubGlobal('fetch', fn)
  return fn
}

const type = (text: string) => {
  fireEvent.change(screen.getByLabelText(/Ta réponse/), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
}

test('shows the greeting and a Quitter button that calls onClose', () => {
  const onClose = vi.fn()
  render(<Panel onClose={onClose} />)
  expect(screen.getByRole('heading', { name: 'Le gardien' })).toBeTruthy()
  expect(screen.getByText(/Halte-là/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
  expect(onClose).toHaveBeenCalledOnce()
})

test('sends the conversation and shows the guard reply', async () => {
  const fetchMock = mockFetch(reply({ reply: 'Et ton souvenir de 2006 ?', done: false }))
  render(<Panel onClose={() => {}} />)
  type('Plutôt bien, merci')
  expect(await screen.findByText('Et ton souvenir de 2006 ?')).toBeTruthy()
  expect(screen.getByText('Plutôt bien, merci')).toBeTruthy()
  const [url, init] = fetchMock.mock.calls[0]!
  expect(url).toBe('/api/guard')
  const body = JSON.parse(init.body as string) as { messages: { role: string }[] }
  expect(body.messages.map((m) => m.role)).toEqual(['assistant', 'user'])
})

test('shows a busy state while waiting and disables sending', async () => {
  let release: (r: Response) => void = () => {}
  mockFetch(new Promise<Response>((resolve) => (release = resolve)))
  render(<Panel onClose={() => {}} />)
  type('Salut')
  expect(await screen.findByText('Le gardien réfléchit…')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
  release(new Response(JSON.stringify({ reply: 'Ok', done: false })))
  await waitFor(() => expect(screen.queryByText('Le gardien réfléchit…')).toBeNull())
})

test('a 503 shows the server message and allows a retry', async () => {
  const fetchMock = mockFetch(
    reply({ error: 'Le gardien reprend son souffle…' }, 503),
    reply({ reply: 'Me revoilà.', done: false }),
  )
  render(<Panel onClose={() => {}} />)
  type('Salut')
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Le gardien reprend son souffle…')
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByText('Me revoilà.')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a verdict is shown as a card with reasons and doubt, and the input goes away', async () => {
  mockFetch(
    reply({
      reply: 'Mon enquête est terminée.',
      done: true,
      verdict: {
        label: 'humain',
        confidence: 72,
        reasons: ['Une faute de frappe.', 'Un café froid.'],
        doubt: 'Une IA dressée pourrait faire pareil.',
      },
    }),
  )
  render(<Panel onClose={() => {}} />)
  type('Dernière réponse')
  expect(await screen.findByText(/Verdict du gardien : humain/)).toBeTruthy()
  expect(screen.getByText(/72 %/)).toBeTruthy()
  expect(screen.getByText('Une faute de frappe.')).toBeTruthy()
  expect(screen.getByText(/Une IA dressée/)).toBeTruthy()
  expect(screen.queryByLabelText(/Ta réponse/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Quitter' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Recommencer' }))
  expect(screen.getByLabelText(/Ta réponse/)).toBeTruthy()
  expect(screen.queryByText(/Verdict du gardien/)).toBeNull()
})

test('mood: thinking while waiting, speaking on reply, idle 1500 ms later', async () => {
  vi.useFakeTimers()
  let release: (r: Response) => void = () => {}
  mockFetch(new Promise<Response>((resolve) => (release = resolve)))
  render(<Panel onClose={() => {}} />)
  expect(getGuardMood()).toBe('idle')
  type('Salut')
  expect(getGuardMood()).toBe('thinking')
  await act(async () => {
    release(new Response(JSON.stringify({ reply: 'Ok', done: false })))
    await vi.advanceTimersByTimeAsync(0)
  })
  expect(screen.getByText('Ok')).toBeTruthy()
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
  mockFetch(
    reply({
      reply: 'Fin.',
      done: true,
      verdict: { label: 'IA', confidence: 80, reasons: [], doubt: '' },
    }),
  )
  render(<Panel onClose={() => {}} />)
  type('Dernière')
  await screen.findByText(/Verdict du gardien : IA/)
  expect(getGuardMood()).toBe('verdict:IA')
  act(() => {
    vi.advanceTimersByTime(5000)
  })
  expect(getGuardMood()).toBe('verdict:IA')
})

test('mood: the verdict still shows with prefers-reduced-motion', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })),
  )
  mockFetch(
    reply({
      reply: 'Fin.',
      done: true,
      verdict: { label: 'IA', confidence: 80, reasons: [], doubt: '' },
    }),
  )
  render(<Panel onClose={() => {}} />)
  type('Dernière')
  await screen.findByText(/Verdict du gardien : IA/)
  expect(getGuardMood()).toBe('verdict:IA')
  vi.unstubAllGlobals()
})

test('mood: a failed request does not leave the guard thinking', async () => {
  mockFetch(reply({ error: 'Panne' }, 503))
  render(<Panel onClose={() => {}} />)
  type('Salut')
  await screen.findByRole('alert')
  expect(getGuardMood()).toBe('idle')
})

test('mood: Recommencer returns to idle', async () => {
  mockFetch(
    reply({
      reply: 'Fin.',
      done: true,
      verdict: { label: 'humain', confidence: 60, reasons: [], doubt: '' },
    }),
  )
  render(<Panel onClose={() => {}} />)
  type('Dernière')
  await screen.findByText(/Verdict du gardien : humain/)
  expect(getGuardMood()).toBe('verdict:humain')
  fireEvent.click(screen.getByRole('button', { name: 'Recommencer' }))
  expect(getGuardMood()).toBe('idle')
})

test('mood: Quitter resets to idle', async () => {
  mockFetch(
    reply({
      reply: 'Fin.',
      done: true,
      verdict: { label: 'humain', confidence: 60, reasons: [], doubt: '' },
    }),
  )
  render(<Panel onClose={() => {}} />)
  type('Dernière')
  await screen.findByText(/Verdict du gardien : humain/)
  fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
  expect(getGuardMood()).toBe('idle')
})

test('mood: unmounting resets to idle and cancels the pending timer', async () => {
  mockFetch(reply({ reply: 'Ok', done: false }))
  const { unmount } = render(<Panel onClose={() => {}} />)
  type('Salut')
  await screen.findByText('Ok')
  expect(getGuardMood()).toBe('speaking')
  unmount()
  expect(getGuardMood()).toBe('idle')
  setGuardMood('verdict:IA')
  await new Promise((r) => setTimeout(r, 1600))
  expect(getGuardMood()).toBe('verdict:IA')
})
