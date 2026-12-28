import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { appFolder, forPowerShell } from './secrets';

it('hands Windows PowerShell nothing of PowerShell 7', () => {
  expect(forPowerShell({ PSModulePath: 'C:/7', psmodulepath: 'x', PATH: 'p' })).toEqual({ PATH: 'p' });
});

describe('where Polis keeps its own files', () => {
  it('follows each system', () => {
    expect(appFolder({ APPDATA: 'C:/x/Roaming' }, 'win32', 'C:/x')).toBe('C:/x/Roaming');
    expect(appFolder({}, 'win32', 'C:/x')).toBe(path.join('C:/x', 'AppData', 'Roaming'));
    expect(appFolder({}, 'darwin', '/Users/x')).toBe(path.join('/Users/x', 'Library', 'Application Support'));
    expect(appFolder({}, 'linux', '/home/x')).toBe(path.join('/home/x', '.config'));
    expect(appFolder({ XDG_CONFIG_HOME: '/conf' }, 'linux', '/home/x')).toBe('/conf');
  });
});
