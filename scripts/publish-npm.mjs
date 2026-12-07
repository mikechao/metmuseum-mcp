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
// npm removes SemVer build metadata from the registry version and dist-tags.
const [npmVersion] = version.split('+', 1);
const packageVersion = `${name}@${npmVersion}`;
const integrity = `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;

const distTag = npmVersion.includes('-') ? 'next' : 'latest';
const distTagArgs = distTag === 'next' ? ['--tag', distTag] : [];
const publish = spawnSync('npm', ['publish', tarball, '--provenance', ...distTagArgs], {
  stdio: 'inherit',
});
if (publish.error) throw publish.error;

if (publish.status !== 0) {
  // A publish can fail locally after npm has accepted the tarball.
  const published = JSON.parse(
    execFileSync(
      'npm',
      ['view', packageVersion, 'dist.integrity', 'dist-tags', '--json', '--prefer-online'],
      { encoding: 'utf8' },
    ),
  );
  assert.equal(
    published['dist.integrity'],
    integrity,
    `${packageVersion} on npm differs from the prepared tarball.`,
  );
  assert.equal(
    published['dist-tags']?.[distTag],
    npmVersion,
    `npm's ${distTag} tag must point to ${packageVersion}.`,
  );
  console.log(
    `${packageVersion} is already published under ${distTag} with the expected integrity.`,
  );
}
