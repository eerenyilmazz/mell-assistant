// Binding self-check (PLAN.md 12.1): every published port in a Compose file must be on 127.0.0.1.
// Usage: node scripts/check-compose-binding.mjs [file]; exit 1 and list offenders otherwise.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LOOPBACK = /^(127\.0\.0\.1|\[::1\]):/;

/** Returns the port mappings that are not bound to loopback. */
export function nonLoopbackPorts(yaml) {
  const offenders = [];
  let portsIndent = -1;
  for (const line of yaml.split(/\r?\n/)) {
    const indent = line.length - line.trimStart().length;
    const text = line.trim();
    if (text === '' || text.startsWith('#')) continue;
    if (/^ports:\s*$/.test(text)) {
      portsIndent = indent;
      continue;
    }
    if (portsIndent >= 0 && indent <= portsIndent) portsIndent = -1;
    if (portsIndent < 0) continue;
    const item = text.match(/^-\s*["']?([^"'#]+?)["']?\s*(#.*)?$/);
    if (item && !LOOPBACK.test(item[1])) offenders.push(item[1]);
  }
  return offenders;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2] ?? 'infrastructure/docker-compose.yml';
  const bad = nonLoopbackPorts(readFileSync(file, 'utf8'));
  if (bad.length > 0) {
    console.error(`Non-loopback port bindings in ${file}:\n  ${bad.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${file}: all published ports are on loopback`);
}
