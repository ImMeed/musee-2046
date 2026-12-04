/**
 * True when this browser can join the peer-to-peer hall: a secure context
 * with IndexedDB (identity storage), WebRTC (transport) and WebCrypto
 * (signatures). Without it the museum stays usable, simply without presence.
 */
export function isP2PSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof indexedDB !== 'undefined' &&
    typeof RTCPeerConnection !== 'undefined' &&
    // Read through globalThis: a bare `crypto` throws where it is not declared.
    typeof globalThis.crypto?.subtle !== 'undefined'
  );
}
