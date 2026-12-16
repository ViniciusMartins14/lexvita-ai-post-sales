import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

describe('process startup failure', () => {
  it('exits unsuccessfully without printing credentials or raw stack traces', () => {
    const result = spawnSync(process.execPath, [resolve('dist/main.js')], {
      env: { NODE_ENV: 'test', DATABASE_URL: 'secret-sentinel-invalid-url' },
      encoding: 'utf8',
      timeout: 5000,
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid configuration');
    expect(result.stderr).not.toContain('secret-sentinel');
    expect(result.stderr).not.toContain(' at ');
    expect(result.stdout).toBe('');
  });
});
