import { describe, expect, it } from 'vitest';
import { appVersion } from './desktop';

describe('the installed app', () => {
  it('is known by its name and version', () => {
    expect(appVersion('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Polis/0.2.0 Chrome/150.0.0.0 Electron/45.8.2 Safari/537.36')).toBe('0.2.0');
  });
  it('is not a browser, nor another Electron program', () => {
    expect(appVersion('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0')).toBeNull();
    expect(appVersion('Mozilla/5.0 Code/1.99.0 Chrome/150.0.0.0 Electron/45.8.2 Safari/537.36')).toBeNull();
  });
});
