/** Météo-France's open files (data.gouv.fr, Licence Ouverte): finding them and reading them line by line. */

export type Freq = 'HOR' | 'MENS';
const DATASET: Record<Freq, string> = {
  HOR: 'donnees-climatologiques-de-base-horaires',
  MENS: 'donnees-climatologiques-de-base-mensuelles',
};
export const pageOf = (f: Freq) => `https://www.data.gouv.fr/datasets/${DATASET[f]}`;

/** Addresses of one département's files; their names change every January, so they are looked up. */
export async function filesOf(freq: Freq, dep: string): Promise<string[]> {
  const res = await fetch(`https://www.data.gouv.fr/api/2/datasets/${DATASET[freq]}/resources/?q=${freq}_departement_${dep}&page_size=50`);
  if (!res.ok) throw new Error(`data.gouv.fr HTTP ${res.status}`);
  return ((await res.json()) as { data: { url: string }[] }).data.map((f) => f.url);
}

/**
 * Reads a gzipped CSV without keeping it in memory. A cut-off file throws: half a file must not count as data.
 * `station`: the only one wanted. Polis's store then gives its lines alone; without the store, the whole file comes.
 */
export async function eachLine(url: string, take: (line: string) => void, station?: string): Promise<void> {
  // After "#": never sent to Météo-France, only read by the store (server/sources).
  const res = await fetch(station ? `${url}#${station}` : url);
  if (!res.ok || !res.body) throw new Error(`Météo-France HTTP ${res.status}`);
  const text = res.body.pipeThrough(new DecompressionStream('gzip') as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const decoder = new TextDecoder('latin1');
  let rest = '';
  for (;;) {
    const { value, done } = await text.read();
    const lines = (rest + (value ? decoder.decode(value, { stream: true }) : '')).split('\n');
    rest = done ? '' : lines.pop()!;
    for (const l of lines) if (l) take(l);
    if (done) break;
  }
}
