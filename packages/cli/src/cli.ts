#!/usr/bin/env node
import { createRequire } from 'node:module';
import { parseCommand, USAGE, UsageError } from './args.js';
import { hostsInUri, StartError, startExplorer } from './server.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

async function main(): Promise<void> {
  const command = parseCommand(process.argv.slice(2));
  if (command.kind === 'help') {
    process.stdout.write(USAGE);
    return;
  }
  if (command.kind === 'version') {
    console.log(version);
    return;
  }

  const explorer = await startExplorer(command.options);
  // The connection string is never printed back: it usually holds a password.
  console.log(`
  Mongo Explorer ${version}

  Database   ${explorer.database} on ${hostsInUri(command.options.uri)}
  Open       ${explorer.url}

  Read-only. Press Ctrl+C to stop.`);
  if (explorer.exposed) {
    console.log(`
  Listening on ${command.options.host}: anyone who can reach this address can read the database.`);
  }
  console.log();

  let stopping = false;
  const stop = () => {
    // A second Ctrl+C while connections drain ends the process right away.
    if (stopping) process.exit(1);
    stopping = true;
    explorer.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  if (err instanceof UsageError) {
    console.error(`${err.message}\n\nRun "mongo-explorer --help" for the options.`);
  } else if (err instanceof StartError) {
    console.error(err.message);
  } else {
    console.error(err);
  }
  process.exit(1);
});
