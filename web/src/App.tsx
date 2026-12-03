import { Route, Routes, useLocation } from 'react-router'
import Hall from './hall/Hall'
import ExhibitPage from './museum/ExhibitPage'
import RoomPage from './museum/RoomPage'
import RoomsPage from './museum/RoomsPage'
import Torch from './story/Torch'
import WakeUp from './story/WakeUp'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Hall />} />
      <Route path="/salles" element={<RoomsPage />} />
      <Route path="/salle/:roomId" element={<RoomPage />} />
      <Route path="/expo/:exhibitId" element={<ExhibitPage />} />
    </Routes>
  )
}

export default function App() {
  const { pathname } = useLocation()
  return (
    <>
      <AppRoutes />
      {pathname === '/' && <Torch />}
      <WakeUp />
    </>
  )
}
