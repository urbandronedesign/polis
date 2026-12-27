/**
 * skills/<name>/SKILL.md is the source; src/skills/generated.ts is the same text for programs that
 * cannot read files (the page, the packaged app). After editing a SKILL.md: `npx vitest run src/skills -u`.
 * Used by the tests and by try.ts only, so it may read files.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Skill } from './index';

export const FOLDER = new URL('../../skills/', import.meta.url);

export function readSkillFiles(): { folder: string; text: string }[] {
  return readdirSync(FOLDER, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    .map((folder) => ({ folder, text: readFileSync(new URL(`${folder}/SKILL.md`, FOLDER), 'utf8').replace(/\r\n/g, '\n') }));
}

export interface Lesson { id: string; title: string; fields: Record<string, string> }

export const LESSON_FIELDS = ['Date', 'Origine', 'Demande', 'Réponse', 'Juste', 'Cause', 'Cas', 'Changement', 'Version', 'Résultat', 'Statut'];

/** `## id · titre`, then one `- Champ : texte` line per field. */
export function parseLessons(text: string): Lesson[] {
  return text.replace(/\r\n/g, '\n').split(/^## /m).slice(1).map((part) => {
    const [head, ...lines] = part.split('\n');
    const [id, title = ''] = head.split(' · ');
    const fields = Object.fromEntries(lines.flatMap((l) => {
      const m = /^- ([^:]+?) : (.+)$/.exec(l);
      return m ? [[m[1], m[2]]] : [];
    }));
    return { id: id.trim(), title: title.trim(), fields };
  });
}

/** Before this day no version was published. */
const FIRST_RELEASE = '2026-12-27';
const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0;

/**
 * What stops a version from being published. A version holds only lessons a person accepted; a lesson
 * still to be read names a later version, whose text waits in propositions/. Empty when all is well.
 */
export function gate(version: string, lessons: Lesson[]): string[] {
  const out: string[] = [];
  for (const { id, fields: f } of lessons) {
    if (f.Statut.startsWith('refusée le ')) continue;
    if (f.Statut === 'avant la première version') {
      if (f.Version !== '1.0' || f.Date > FIRST_RELEASE) out.push(`${id} : « avant la première version » est réservé aux leçons de la version 1.0`);
    } else if (f.Statut.startsWith('acceptée le ')) {
      if (newer(f.Version, version)) out.push(`${id} : acceptée pour ${f.Version}, mais le texte est encore en ${version}`);
    } else if (!newer(f.Version, version)) out.push(`${id} : dans la version ${version} sans avoir été acceptée`);
  }
  if (version !== '1.0' && !lessons.some((l) => l.fields.Version === version && l.fields.Statut.startsWith('acceptée le '))) out.push(`version ${version} sans leçon acceptée`);
  return out;
}

/** A file of a skill's folder, or null when it has none. */
export function readBeside(folder: string, file: string): string | null {
  const at = new URL(`${folder}/${file}`, FOLDER);
  return existsSync(at) ? readFileSync(at, 'utf8') : null;
}

/** Only the plain `key: value` lines these files use, one level of indent under `metadata`. Anything else is an error. */
export function parseSkill(text: string): Skill & { fields: string[] } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(text);
  if (!m) throw new Error('Pas d’en-tête YAML entre deux lignes « --- ».');
  const top: Record<string, string> = {};
  const meta: Record<string, string> = {};
  let inside = false;
  for (const line of m[1].split('\n')) {
    const f = /^( {2})?([a-z-]+):(?: (.+))?$/.exec(line);
    if (f?.[3]) f[3] = f[3].replace(/^"([^"\\]*)"$/, '$1'); // a quoted version or date stays text
    if (!f || (f[1] && !inside) || (f[3] === undefined && f[2] !== 'metadata')) throw new Error(`Ligne d’en-tête non comprise : ${line}`);
    // Would mean something else, or nothing valid, to a real YAML reader.
    if (f[3] && (/: | #/.test(f[3]) || /^[\s"'[\]{}>|*&!%@`,?-]/.test(f[3]) || /:$/.test(f[3]))) throw new Error(`Valeur à écrire sans « : » ni signe YAML : ${line}`);
    if (!f[1]) inside = f[2] === 'metadata';
    const into = f[1] ? meta : top;
    if (f[2] in into) throw new Error(`Champ écrit deux fois : ${f[2]}`);
    into[f[2]] = f[3] ?? '';
  }
  return { name: top.name ?? '', title: meta.title ?? '', description: top.description ?? '', version: meta.version ?? '', updated: meta.updated ?? '', body: m[2].trim(), fields: Object.keys(top) };
}

export function generate(files: { text: string }[]): string {
  const skills = files.map(({ text }) => {
    const { fields: _, ...skill } = parseSkill(text);
    return skill;
  });
  return `/** Written from skills/<name>/SKILL.md by src/skills/build.ts. Do not edit: change the SKILL.md, then run \`npx vitest run src/skills -u\`. */\n\nexport const SKILLS = ${JSON.stringify(skills, null, 2)};\n`;
}
