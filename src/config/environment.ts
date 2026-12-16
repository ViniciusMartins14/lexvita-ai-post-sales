export type ModelProvider = 'fake' | 'openai';

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly databaseUrl: string;
  readonly webhookSecret: string;
  readonly auditSecret: string;
  readonly modelProvider: ModelProvider;
  readonly modelApiKey: string | undefined;
  readonly modelName: string | undefined;
}

export class ConfigValidationError extends Error {
  constructor(fields: readonly string[]) {
    super(`Invalid configuration: ${fields.join(', ')}`);
    this.name = 'ConfigValidationError';
  }
}

export function loadConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const invalid = new Set<string>();
  const nodeEnv = env['NODE_ENV'] ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    invalid.add('NODE_ENV');
  }

  const host = env['HOST'] ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== '0.0.0.0' && host !== '::1' && host !== '::') {
    invalid.add('HOST');
  }

  const portText = env['PORT'] ?? '3000';
  const port = Number(portText);
  if (!/^\d{1,5}$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
    invalid.add('PORT');
  }

  const databaseUrl = env['DATABASE_URL'] ?? '';
  try {
    const parsed = new URL(databaseUrl);
    if (parsed.protocol !== 'mysql:' || !parsed.hostname || !parsed.username ||
      !parsed.password || !/^\/[A-Za-z0-9_-]+$/.test(parsed.pathname) || parsed.search || parsed.hash) {
      invalid.add('DATABASE_URL');
    }
  } catch {
    invalid.add('DATABASE_URL');
  }

  const webhookSecret = env['WEBHOOK_SECRET'] ?? '';
  const auditSecret = env['AUDIT_SECRET'] ?? '';
  for (const [field, value] of [['WEBHOOK_SECRET', webhookSecret], ['AUDIT_SECRET', auditSecret]] as const) {
    if (!/^[a-fA-F0-9]{64}$/.test(value) || /^(.)\1{63}$/.test(value)) {
      invalid.add(field);
    }
  }
  if (webhookSecret.toLowerCase() === auditSecret.toLowerCase()) {
    invalid.add('AUDIT_SECRET');
  }

  const modelProvider = env['LLM_PROVIDER'] ?? 'fake';
  if (modelProvider !== 'fake' && modelProvider !== 'openai') invalid.add('LLM_PROVIDER');
  const modelApiKey = env['LLM_API_KEY'];
  const modelName = env['LLM_MODEL'];
  if (modelProvider === 'openai') {
    if (!modelApiKey || !/^\S{20,512}$/.test(modelApiKey)) invalid.add('LLM_API_KEY');
    if (!modelName || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(modelName)) invalid.add('LLM_MODEL');
  }

  if (invalid.size > 0) throw new ConfigValidationError([...invalid]);
  // Narrow discriminants after validation without assertions or implicit defaults.
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    throw new ConfigValidationError(['NODE_ENV']);
  }
  if (modelProvider !== 'fake' && modelProvider !== 'openai') {
    throw new ConfigValidationError(['LLM_PROVIDER']);
  }

  return Object.freeze({
    nodeEnv, host, port, databaseUrl, webhookSecret, auditSecret, modelProvider,
    modelApiKey: modelProvider === 'openai' ? modelApiKey : undefined,
    modelName: modelProvider === 'openai' ? modelName : undefined,
  });
}
