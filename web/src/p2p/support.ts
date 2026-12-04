/**
 * True when this browser can run the P2P layer: a secure context (WebCrypto
 * signatures, WebRTC), IndexedDB for the local copy and the identity key.
 * Plain HTTP on a LAN, SSR and old browsers stay in local mode.
 */
export function isP2PSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof indexedDB !== 'undefined' &&
    typeof RTCPeerConnection !== 'undefined' &&
    typeof crypto !== 'undefined' &&
    typeof crypto.subtle !== 'undefined'
  );
}
