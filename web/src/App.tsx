import { Route, Routes, useLocation } from 'react-router'
import Hall from './hall/Hall'
import PlanetDetectivePanel from './hall/PlanetDetectivePanel'
import SolarHud from './hall/SolarHud'
import SolarNotifications from './hall/SolarNotifications'
import CreditsPage from './museum/CreditsPage'
import ExhibitPage from './museum/ExhibitPage'
import RoomPage from './museum/RoomPage'
import RoomsPage from './museum/RoomsPage'
import Torch from './story/Torch'
import TourPage from './tour/TourPage'
import WakeUp from './story/WakeUp'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Hall />} />
      <Route path="/salles" element={<RoomsPage />} />
      <Route path="/salle/:roomId" element={<RoomPage />} />
      <Route path="/expo/:exhibitId" element={<ExhibitPage />} />
      <Route path="/credits" element={<CreditsPage />} />
      <Route path="/visite" element={<TourPage />} />
    </Routes>
  )
}

export default function App() {
  const { pathname } = useLocation()
  return (
    <>
      <AppRoutes />
      {pathname === '/' && <Torch />}
      {pathname === '/' && <SolarHud />}
      <PlanetDetectivePanel />
      <SolarNotifications />
      <WakeUp />
    </>
  )
}
