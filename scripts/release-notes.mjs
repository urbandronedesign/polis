// The notes of one release, from CHANGELOG.md:  node scripts/release-notes.mjs v0.2.0
// Stops the release when the tag, package.json and the change list do not say the same version.
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const tag = process.argv[2] || `v${version}`;
const stop = (why) => { console.error(why); process.exit(1); };
if (tag !== `v${version}`) stop(`The tag is ${tag}, but package.json says ${version}.`);
const part = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n').split(/^## /m).slice(1).find((p) => p.split('\n')[0].trim().split(' ')[0] === version);
if (!part) stop(`CHANGELOG.md has no "## ${version}".`);
console.log(part.split('\n').slice(1).join('\n').trim());
