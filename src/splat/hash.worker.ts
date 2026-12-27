import { sha256 } from './sha256';

self.onmessage = async (e: MessageEvent<Blob>) => {
  try {
    const h = sha256();
    const PART = 8_000_000;
    for (let at = 0; at < e.data.size; at += PART) h.add(new Uint8Array(await e.data.slice(at, at + PART).arrayBuffer()));
    self.postMessage(h.end());
  } catch {
    self.postMessage(null);
  }
};
