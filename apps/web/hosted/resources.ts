import { Buffer } from 'buffer';
const scope = globalThis as typeof globalThis & {
  snarkjs?: unknown;
  __AEON_WASM__?: string;
  __AEON_ZKEY__?: string;
};
let loaded: Promise<void> | undefined;
async function binary(name: string) {
  const response = await fetch(new URL('app/' + name, document.baseURI));
  if (!response.ok) throw Error('The proof files could not be downloaded. Please retry.');
  return Buffer.from(await response.arrayBuffer()).toString('base64');
}
function library() {
  if (scope.snarkjs) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('app/snarkjs.min.js', document.baseURI).href;
    script.onload = () =>
      scope.snarkjs ? resolve() : reject(Error('Proof engine failed to start.'));
    script.onerror = () =>
      reject(Error('Proof engine unavailable. Check the connection and retry.'));
    document.head.append(script);
  });
}
export function loadProof() {
  return (loaded ??= Promise.all([
    binary('aeon_heir.wasm'),
    binary('aeon_heir_final.zkey'),
    library(),
  ])
    .then(([wasm, key]) => {
      scope.__AEON_WASM__ = wasm;
      scope.__AEON_ZKEY__ = key;
    })
    .catch((error) => {
      loaded = undefined;
      throw error;
    }));
}
