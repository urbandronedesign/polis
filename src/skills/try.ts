/**
 * Runs the cases of a skill on a model of this computer (Ollama) and marks the answers. By hand:
 *   npx vite-node src/skills/try.ts -- analyser-site [--cas site-rouen] [--modele gemma3:4b] [--texte autre/SKILL.md] [--sans]
 * The recorded results are given at once, so models without tool calls can be compared too: this
 * tests the writing, not the choice of tools. Without a graphics card one case takes minutes and slows
 * the whole computer: run one at a time. The model is unloaded after each.
 */

import { readFileSync } from 'node:fs';
import { SYSTEM } from '../chat/loop';
import { parseSkill, readBeside, readSkillFiles } from './build';
import { judge, results, type Case, type Recorded } from './evaluate';
import { skillMessage } from './index';

const args = process.argv.slice(2).filter((a) => a !== '--' && !a.endsWith('try.ts'));
const option = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const [folder] = args;
const model = option('modele') ?? 'gemma3:4b';
const file = option('texte');
const text = file ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : readSkillFiles().find((f) => f.folder === folder)?.text;
const list = readBeside(folder ?? '', 'evals/cases.json');
if (!text || !list) throw new Error('Donnez le nom d’une compétence qui a un fichier evals/cases.json.');
const skill = parseSkill(text);

for (const c of (JSON.parse(list) as Case[]).filter((x) => !option('cas') || x.id === option('cas'))) {
  const data = JSON.parse(readFileSync(new URL(`./__fixtures__/${c.donnees}.json`, import.meta.url), 'utf8')) as Recorded;
  const given = results(c, data).map((r) => `[Résultat de ${r.key}]\n${r.texte}`).join('\n\n');
  const content = `Les outils ont déjà été appelés pour cette question. Leurs résultats :\n\n${given}\n\n---\n\n${args.includes('--sans') ? c.question : skillMessage(skill, c.question)}`;
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    body: JSON.stringify({ model, stream: true, truncate: false, keep_alive: 0, options: { num_ctx: 12_288, temperature: 0, seed: 7, num_predict: 1500 }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }] }),
  });
  // Streamed: without a graphics card a whole answer takes longer than fetch waits for one block.
  let answer = '';
  let tokens = 0;
  let end = '';
  for (const line of (await res.text()).split('\n').filter(Boolean)) {
    const o = JSON.parse(line) as { message?: { content: string }; error?: string; prompt_eval_count?: number; done_reason?: string };
    if (o.error) throw new Error(o.error);
    answer += o.message?.content ?? '';
    end = o.done_reason ?? end;
    tokens = o.prompt_eval_count ?? tokens;
  }
  // A cut answer lacks its end: marks would blame the text for the limit of this test.
  const marks = end === 'stop' ? judge(c, answer, data) : [];
  const score = marks.length ? `${marks.filter((m) => m.ok).length}/${marks.length}` : 'non mesuré : réponse coupée';
  console.log(`\n=== ${c.id} (${c.usage}) · ${args.includes('--sans') ? 'sans compétence' : `${folder} ${skill.version}`} · ${model} · ${tokens} jetons lus · ${score}`);
  for (const m of marks) console.log(`${m.ok ? 'oui' : 'NON'}  ${m.nom}`);
  console.log(`---\n${answer}`);
}
