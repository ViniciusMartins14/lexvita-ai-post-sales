import { ConfigValidationError, loadConfig } from '../src/config/environment';
import { validEnvironment } from './fixtures/environment';

describe('startup configuration', () => {
  it('defaults to offline mode and immutable configuration without external credentials', () => {
    const config = loadConfig(validEnvironment());
    expect(config.modelProvider).toBe('fake');
    expect(config.modelApiKey).toBeUndefined();
    expect(config.port).toBe(3000);
    expect(config.host).toBe('127.0.0.1');
    expect(Object.isFrozen(config)).toBe(true);
  });

  it.each(['DATABASE_URL', 'WEBHOOK_SECRET', 'AUDIT_SECRET'])('requires %s', (field) => {
    const env = validEnvironment();
    delete env[field];
    expect(() => loadConfig(env)).toThrow(ConfigValidationError);
  });

  it.each(['0', '-1', '65536', '1.5', '', ' 3000', '3e3', 'abc'])('rejects invalid port %s', (port) => {
    expect(() => loadConfig({ ...validEnvironment(), PORT: port })).toThrow('PORT');
  });

  it.each([
    ['NODE_ENV', 'staging'], ['HOST', 'example.com'],
    ['DATABASE_URL', 'postgresql://user:pass@host/db'],
    ['DATABASE_URL', 'mysql://host/db'], ['DATABASE_URL', 'mysql://user:pass@host/'],
    ['WEBHOOK_SECRET', 'short'], ['AUDIT_SECRET', 'g'.repeat(64)],
    ['WEBHOOK_SECRET', '0'.repeat(64)], ['LLM_PROVIDER', 'unknown'],
  ])('rejects invalid %s safely', (field, value) => {
    expect(() => loadConfig({ ...validEnvironment(), [field]: value })).toThrow(field);
  });

  it('requires independent digest and webhook keys regardless of hex case', () => {
    const env = validEnvironment();
    env['AUDIT_SECRET'] = env['WEBHOOK_SECRET']?.toUpperCase();
    expect(() => loadConfig(env)).toThrow('AUDIT_SECRET');
  });

  it('requires explicit credentials and model only in real-provider mode', () => {
    expect(() => loadConfig({ ...validEnvironment(), LLM_PROVIDER: 'openai' }))
      .toThrow('LLM_API_KEY, LLM_MODEL');
    const config = loadConfig({
      ...validEnvironment(), LLM_PROVIDER: 'openai',
      LLM_API_KEY: 'synthetic-key-for-configuration-test', LLM_MODEL: 'configured-model',
    });
    expect(config.modelProvider).toBe('openai');
    expect(config.modelName).toBe('configured-model');
  });

  it('discards external credentials when in offline mode', () => {
    expect(loadConfig({ ...validEnvironment(), LLM_API_KEY: 'unused-secret' }).modelApiKey).toBeUndefined();
  });

  it('does not include invalid sensitive values in error messages', () => {
    const sentinel = 'sensitive-sentinel';
    try {
      loadConfig({ ...validEnvironment(), DATABASE_URL: sentinel, WEBHOOK_SECRET: sentinel });
      throw new Error('Expected rejection');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      if (!(error instanceof ConfigValidationError)) throw error;
      expect(error.message).toContain('DATABASE_URL');
      expect(error.message).not.toContain(sentinel);
    }
  });
});
