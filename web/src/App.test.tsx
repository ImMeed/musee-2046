import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { mockApi } from './test/fixtures'
import { renderApp } from './test/render'

test('renders the museum name', () => {
  mockApi()
  renderApp('/')
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
})
