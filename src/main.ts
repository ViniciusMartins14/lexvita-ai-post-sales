import { bootstrap } from './bootstrap';
import { ConfigValidationError } from './config/environment';

void bootstrap().catch((error: unknown) => {
  // Never print raw errors, environment values or stack traces at the process boundary.
  console.error(error instanceof ConfigValidationError ? error.message : 'Application startup failed');
  process.exitCode = 1;
});
