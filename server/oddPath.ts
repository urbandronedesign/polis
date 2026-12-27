/**
 * Windows opens one file under several names: "a.docx::$DATA", "a.docx." and "CESIUM~1.DOC" are all "a.docx" or its like.
 * A list of refused names only sees the usual one, so the development server refuses the others.
 */
export function oddPath(url: string): boolean {
  let path = url.split(/[?#]/)[0];
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(path);
      if (next === path) break;
      path = next;
    } catch {
      return true;
    }
  }
  return path.split(/[\\/]/).some((s) => s.includes(':$') || /~\d+(?:\.[^.]{0,3})?$/.test(s) || (/[. ]$/.test(s) && s !== '.' && s !== '..'));
}
