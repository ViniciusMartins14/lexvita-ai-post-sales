import { randomBytes } from 'node:crypto';

export function validEnvironment(): Record<string, string | undefined> {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: 'mysql://fixture:fixture@127.0.0.1:3306/lexvita_test',
    WEBHOOK_SECRET: randomBytes(32).toString('hex'),
    AUDIT_SECRET: randomBytes(32).toString('hex'),
  };
}
