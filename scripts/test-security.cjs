const { spawnSync } = require('node:child_process');

const docker = ['compose', '-p', 'lexvita-security', '--profile', 'test'];
const run = (command, args) => spawnSync(command, args, { stdio: 'inherit' }).status ?? 1;
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run npm run test:security');

const offlineStatus = run(process.execPath, [npm, 'test']);
if (offlineStatus !== 0) {
  process.exitCode = offlineStatus;
} else {
  const integrationStatus = run('docker', [...docker, 'run', '--build', '--rm', 'tests']);
  const cleanupStatus = run('docker', [...docker, 'rm', '--stop', '--force', 'tests', 'initialize-test', 'mysql-test']);
  process.exitCode = integrationStatus || cleanupStatus;
}
