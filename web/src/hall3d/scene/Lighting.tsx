import { Environment, Lightformer } from '@react-three/drei'

/**
 * Soft sky fill plus a small studio environment for reflections: bronze, gilt and glass need something to mirror.
 * Built from light formers, so nothing is downloaded.
 */
export default function Lighting() {
  return (
    <>
      <hemisphereLight args={['#c4d2ee', '#4a3f33', 1.05]} />
      <ambientLight intensity={0.18} />
      <Environment resolution={128} frames={1} environmentIntensity={1}>
        <Lightformer form="ring" intensity={2.4} color="#ffe2b8" position={[0, 9, -3]} rotation-x={Math.PI / 2} scale={10} />
        <Lightformer form="rect" intensity={1.2} color="#8fb0ff" position={[-12, 4, -6]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffd1a3" position={[12, 3, -2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
      </Environment>
    </>
  )
}
