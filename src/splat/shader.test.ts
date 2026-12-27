import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { withCrops } from './shader';

const code = readFileSync('node_modules/@sparkjsdev/spark/dist/spark.module.js', 'utf8');
const shader = (name: string) => JSON.parse(code.match(new RegExp(`var ${name} = ("(?:[^"\\\\]|\\\\.)*")`))![1]) as string;

it('finds, in the installed version, the lines that crops change', () => {
  const { vertex, fragment } = withCrops(shader('splatVertex_default'), shader('splatFragment_default'));
  expect(vertex).toContain('vPolisCut = 1.0');
  expect(fragment).toContain('uPolisPick');
});
it('refuses another shader instead of drawing something wrong', () => {
  expect(() => withCrops('void main() {}', 'void main() {}')).toThrow();
});
