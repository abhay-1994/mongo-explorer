#!/usr/bin/env node
/**
 * Publishes every package at one version.
 *
 *   npm run release              asks for the version
 *   npm run release -- 1.2.0     takes it from the command line
 *   npm run release -- --dry-run rehearses everything, publishes nothing, changes nothing
 *
 * It sets the version in every package.json (and the ranges the packages use
 * for each other), runs the build and the tests, and publishes the packages
 * in dependency order. Until the first package is out, any failure puts the
 * files back as they were. If it stops after that, run it again with the same
 * version: packages that are already on the registry are skipped.
 *
 * It leaves git alone. Commit and tag the version change yourself.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** In publishing order: a package comes after the ones it depends on. */
const PACKAGES = ['@mongo-explorer/ui', '@mongo-explorer/core', '@mongo-explorer/nestjs', '@mongo-explorer/cli'];

/**
 * The manifests that carry the version: the root, then the packages in the
 * order above. The example is not among them. It is private, is never
 * published, and depends on whatever version the workspace has.
 */
const MANIFESTS = [
  'package.json',
  'packages/ui/package.json',
  'packages/core/package.json',
  'packages/nestjs/package.json',
  'packages/cli/package.json',
];
const LOCKFILE = 'package-lock.json';

// The grammar of semver.org, without build metadata.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;

const read = (file) => readFileSync(join(root, file), 'utf8');
const write = (file, text) => writeFileSync(join(root, file), text);

/** Runs a command with its output on the terminal, so that npm can ask for a one-time password. */
function run(args, { allowFailure = false } = {}) {
  const { status } = spawnSync(npm, args, { cwd: root, stdio: 'inherit' });
  if (status !== 0 && !allowFailure) throw new Error(`"npm ${args.join(' ')}" failed.`);
  return status === 0;
}

function capture(args) {
  const { status, stdout } = spawnSync(npm, args, { cwd: root, encoding: 'utf8' });
  return { ok: status === 0, text: (stdout ?? '').trim() };
}

const isPublished = (name, version) => {
  const { ok, text } = capture(['view', `${name}@${version}`, 'version']);
  return ok && text !== '';
};

/** The manifest with the new version, and with the ranges on sibling packages pointing at it. */
function withVersion(manifestText, version) {
  const manifest = JSON.parse(manifestText);
  manifest.version = version;
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (PACKAGES.includes(name)) manifest[field][name] = `^${version}`;
    }
  }
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const versionArgument = args.find((arg) => !arg.startsWith('-'));

  const versions = new Set(PACKAGES.map((_, index) => JSON.parse(read(MANIFESTS[index + 1])).version));
  if (versions.size !== 1) {
    throw new Error(`The packages are at different versions (${[...versions].join(', ')}). Align them first.`);
  }
  const [currentVersion] = versions;

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let version;
  try {
    version = (versionArgument ?? (await prompt.question(`Current version is ${currentVersion}. New version: `))).trim();
    if (!SEMVER.test(version)) throw new Error(`"${version}" is not a version like 1.2.3 or 1.2.3-beta.1.`);

    const registry = capture(['config', 'get', 'registry']).text;
    let user = '(not needed for a dry run)';
    if (!dryRun) {
      const whoami = capture(['whoami']);
      if (!whoami.ok) throw new Error('You are not logged in to npm. Run "npm login" first.');
      user = whoami.text;
    }

    // A pre-release must not become what "npm install" picks by default.
    const tag = version.includes('-') ? 'next' : 'latest';
    const published = new Set(PACKAGES.filter((name) => isPublished(name, version)));
    if (published.size === PACKAGES.length) {
      console.log(`\nEvery package is already published at ${version}. Nothing to do.`);
      return;
    }

    console.log(`\n${dryRun ? 'Dry run of publishing' : 'About to publish'} ${currentVersion} → ${version}`);
    for (const name of PACKAGES) {
      console.log(`  ${name}@${version}${published.has(name) ? '   already published, will be skipped' : ''}`);
    }
    console.log(`  registry  ${registry}\n  as        ${user}\n  tag       ${tag}\n`);

    const confirmed = dryRun || /^y(es)?$/i.test((await prompt.question('Publish? [y/N] ')).trim());
    if (!confirmed) {
      console.log('Nothing was changed.');
      return;
    }

    const originals = new Map([...MANIFESTS, LOCKFILE].map((file) => [file, read(file)]));
    const restore = () => originals.forEach((text, file) => write(file, text));
    let publishedAny = false;
    const onInterrupt = () => {
      if (!publishedAny) restore();
      process.exit(130);
    };
    process.on('SIGINT', onInterrupt);

    try {
      for (const file of MANIFESTS) write(file, withVersion(originals.get(file), version));
      run(['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund']);
      // "npm test" builds first, so what is published is what was tested.
      run(['test']);

      for (const name of PACKAGES) {
        if (published.has(name)) continue;
        const publishArgs = ['publish', '--workspace', name, '--access', 'public', '--tag', tag];
        if (dryRun) publishArgs.push('--dry-run');
        console.log(`\n${dryRun ? 'Rehearsing' : 'Publishing'} ${name}@${version}`);
        run(publishArgs);
        publishedAny ||= !dryRun;
      }
    } catch (err) {
      if (publishedAny) {
        console.error(`\n${err.message}\nSome packages are published. Run the release again with ${version} to publish the rest.`);
        process.exitCode = 1;
        return;
      }
      restore();
      throw err;
    } finally {
      process.off('SIGINT', onInterrupt);
    }

    if (dryRun) {
      restore();
      console.log(`\nDry run finished: ${version} would publish cleanly. No file was changed.`);
    } else {
      console.log(`\nPublished ${PACKAGES.length - published.size} packages at ${version}.`);
      console.log(`The version change is in your working tree. Commit it and tag it: git tag v${version}`);
    }
  } finally {
    prompt.close();
  }
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
