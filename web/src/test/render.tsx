import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AppRoutes } from '../App'
import { MuseumProvider } from '../shared/museum'

export function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MuseumProvider>
        <AppRoutes />
      </MuseumProvider>
    </MemoryRouter>,
  )
}
