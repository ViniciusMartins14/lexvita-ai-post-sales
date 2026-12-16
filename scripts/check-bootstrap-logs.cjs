const fs = require('node:fs');

try {
  const secrets = JSON.parse(fs.readFileSync('/secrets/initialize/master.json', 'utf8'));
  const logs = fs.readFileSync(0, 'utf8');
  let checked = 0;
  for (const value of Object.values(secrets)) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new Error('Invalid secret store');
    checked += 1;
    if (logs.includes(value)) throw new Error('Secret found in logs');
  }
  if (checked !== 5 || logs.length === 0) throw new Error('Incomplete evidence');
  console.log(JSON.stringify({ checkedSecrets: checked, leakedSecrets: 0, logBytes: Buffer.byteLength(logs) }));
} catch {
  console.error('Bootstrap log security check failed');
  process.exitCode = 1;
}
