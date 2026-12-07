import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const tarballs = process.argv.slice(2);
assert.equal(tarballs.length, 1, 'Provide exactly one prepared npm tarball.');
const [tarball] = tarballs;
const { name, version } = JSON.parse(
  execFileSync('tar', ['-xOzf', tarball, 'package/package.json'], { encoding: 'utf8' }),
);
const packageVersion = `${name}@${version}`;
const integrity = `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;

const publish = spawnSync('npm', ['publish', tarball, '--provenance'], { stdio: 'inherit' });
if (publish.error) throw publish.error;

if (publish.status !== 0) {
  // A publish can fail locally after npm has accepted the tarball.
  const publishedIntegrity = JSON.parse(
    execFileSync('npm', ['view', packageVersion, 'dist.integrity', '--json', '--prefer-online'], {
      encoding: 'utf8',
    }),
  );
  assert.equal(
    publishedIntegrity,
    integrity,
    `${packageVersion} on npm differs from the prepared tarball.`,
  );
  console.log(`${packageVersion} is already published with the prepared tarball's integrity.`);
}
