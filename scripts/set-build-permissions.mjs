import { chmodSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

for (const entry of readdirSync('dist', { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.js')) {
    continue;
  }

  const path = join('dist', entry.name);
  chmodSync(path, statSync(path).mode | 0o111);
}
