import { oddPath } from './oddPath';

describe('other Windows names of a refused file', () => {
  it.each(['/a.docx::$DATA', '/a.docx::$data?raw', '/a.docx%3A%3A%24DATA', '/a.docx%253A%253A%2524DATA', '/@fs/C:/x/.env::$DATA', '/.git::$INDEX_ALLOCATION/config', '/.env.', '/.env%20', '/.git./config', '/CESIUM~1.DOC', '/GRAPHI~1/x.json', '/%zz'])('refused: %s', (u) => expect(oddPath(u)).toBe(true));
  it.each(['/', '/src/main.ts?t=12', '/@fs/C:/Users/Zo%C3%A9/x/main.ts', '/@id/__x00__virtual:thing', '/node_modules/.vite/deps/three.js?v=1a', '/api/fetch?url=https://a.fr/b.:$', '/cesium/Assets/a..b.json', '/../x'])('served: %s', (u) => expect(oddPath(u)).toBe(false));
});
