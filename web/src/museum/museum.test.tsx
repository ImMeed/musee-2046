import { fireEvent, screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import { mockApi } from '../test/fixtures'
import { renderApp } from '../test/render'

const expoHrefs = () =>
  screen
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'))
    .filter((href) => href?.startsWith('/expo/'))

test('rooms page lists the rooms by order', async () => {
  mockApi()
  renderApp('/salles')
  await screen.findByRole('link', { name: /Santé/ })
  const hrefs = screen
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'))
    .filter((href) => href?.startsWith('/salle/'))
  expect(hrefs).toEqual(['/salle/sante', '/salle/espace'])
})

test('room page lists only its exhibits, sorted by year', async () => {
  mockApi()
  renderApp('/salle/espace')
  await screen.findByRole('heading', { name: 'Espace' })
  await waitFor(() => expect(expoHrefs().length).toBe(2))
  expect(expoHrefs()).toEqual(['/expo/precoce', '/expo/tardif'])
})

test('unknown room shows a message', async () => {
  mockApi()
  renderApp('/salle/inconnue')
  expect(await screen.findByText(/salle introuvable/i)).toBeTruthy()
})

test('exhibit page shows title, year, summary, paragraphs and source links', async () => {
  mockApi()
  renderApp('/expo/vaccins')
  expect(await screen.findByRole('heading', { name: 'Titre vaccins' })).toBeTruthy()
  expect(screen.getByText('2021')).toBeTruthy()
  expect(screen.getByText('Résumé vaccins')).toBeTruthy()
  expect(screen.getByText('Premier paragraphe.')).toBeTruthy()
  expect(screen.getByText('Second paragraphe.')).toBeTruthy()
  const a = screen.getByRole('link', { name: 'https://example.org/a' })
  expect(a.getAttribute('href')).toBe('https://example.org/a')
  expect(screen.getByRole('link', { name: 'https://example.org/b' })).toBeTruthy()
})

test('unknown exhibit shows the lost-memory message', async () => {
  mockApi()
  renderApp('/expo/nimporte-quoi')
  expect(await screen.findByText(/souvenir perdu/i)).toBeTruthy()
})

test('unseen cards are fading until the exhibit is visited', async () => {
  mockApi()
  renderApp('/salle/espace')
  const card = await screen.findByRole('link', { name: /Titre precoce/ })
  expect(card.classList.contains('is-fading')).toBe(true)
  fireEvent.click(card)
  await screen.findByRole('heading', { name: 'Titre precoce' })
  fireEvent.click(screen.getByRole('link', { name: /Retour à la salle/ }))
  const back = await screen.findByRole('link', { name: /Titre precoce/ })
  expect(back.classList.contains('is-fading')).toBe(false)
  const other = screen.getByRole('link', { name: /Titre tardif/ })
  expect(other.classList.contains('is-fading')).toBe(true)
})

test('previously seen exhibits are solid from the start', async () => {
  localStorage.setItem('musee2046.seen', JSON.stringify(['tardif']))
  mockApi()
  renderApp('/salle/espace')
  const card = await screen.findByRole('link', { name: /Titre tardif/ })
  expect(card.classList.contains('is-fading')).toBe(false)
})
