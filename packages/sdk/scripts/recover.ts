import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recover, RecoveryError } from '../src/recovery.ts';
import { terminateProver } from '../src/index.ts';

const usage =
  'node packages/sdk/scripts/recover.ts --recipient G... [--card path.json] [--submit]\nDefault: read-only rehearsal. Card input defaults to piped stdin. --submit funds a disposable fee payer and broadcasts to Testnet.';
try {
  const { values } = parseArgs({
    options: {
      recipient: { type: 'string' },
      card: { type: 'string' },
      submit: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) console.log(usage);
  else {
    if (!values.recipient || (!values.card && process.stdin.isTTY)) throw new RecoveryError(usage);
    const text = readFileSync(values.card ?? 0, 'utf8');
    console.log(JSON.stringify(await recover(text, values.recipient, values.submit)));
  }
} catch (error) {
  console.error(
    JSON.stringify({
      error:
        error instanceof RecoveryError
          ? error.message
          : 'Recovery stopped. Check the file, recipient, RPC and contract lifetime. After any submission check the ledger before retrying.',
    }),
  );
  process.exitCode = 1;
} finally {
  await terminateProver();
}
