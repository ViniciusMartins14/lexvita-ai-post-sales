const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

function writePrivate(filename, value, uid) {
  const temporary = `${filename}.tmp`;
  fs.writeFileSync(temporary, value, { mode: 0o600 });
  fs.chownSync(temporary, uid, uid);
  fs.chmodSync(temporary, 0o400);
  fs.renameSync(temporary, filename);
}

function main() {
  for (const directory of ['/secrets/mysql', '/secrets/initialize', '/secrets/runtime', '/secrets/tests']) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o755 });
  }
  const masterPath = path.join('/secrets/initialize', 'master.json');
  if (!fs.existsSync(masterPath)) {
    const master = Object.fromEntries(['root', 'migration', 'runtime', 'webhook', 'audit']
      .map((key) => [key, randomBytes(32).toString('hex')]));
    fs.writeFileSync(masterPath, JSON.stringify(master), { flag: 'wx', mode: 0o600 });
  }
  const master = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
  for (const key of ['root', 'migration', 'runtime', 'webhook', 'audit']) {
    if (typeof master[key] !== 'string' || !/^[a-f0-9]{64}$/.test(master[key])) throw new Error('Invalid secret store');
  }
  writePrivate('/secrets/mysql/root-password', master.root, 0);
  writePrivate('/secrets/mysql/migration-password', master.migration, 0);
  writePrivate('/secrets/initialize/database.json', JSON.stringify({
    root: master.root, migration: master.migration, runtime: master.runtime,
  }), 1000);
  writePrivate('/secrets/runtime/application.json', JSON.stringify({
    runtime: master.runtime, webhook: master.webhook, audit: master.audit,
  }), 1000);
  writePrivate('/secrets/tests/database.json', JSON.stringify({
    migration: master.migration, runtime: master.runtime,
  }), 1000);
  console.log('Local bootstrap secrets ready');
}

try { main(); } catch { console.error('Secret bootstrap failed'); process.exitCode = 1; }
