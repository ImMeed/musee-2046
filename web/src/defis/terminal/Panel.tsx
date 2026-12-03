import StubPanel from '../StubPanel'

export default function Panel({ onClose }: { onClose: () => void }) {
  return <StubPanel title="Le terminal" onClose={onClose} />
}
