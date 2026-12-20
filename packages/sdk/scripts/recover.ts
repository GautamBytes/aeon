import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { recover, RecoveryError } from '../src/recovery.ts';
import { isProtected, unlockCard, needsKeyFile } from '../src/protection.ts';
import { terminateProver } from '../src/index.ts';

const usage =
  'node packages/sdk/scripts/recover.ts --recipient G... [--card path.json] [--code-stdin] [--key-file path.json] [--submit]\nDefault: read-only rehearsal. Plain card input defaults to piped stdin. For encrypted cards, use --card with --code-stdin and pipe only the unlock code. --submit funds a disposable fee payer and broadcasts to Testnet.';
try {
  const { values } = parseArgs({
    options: {
      recipient: { type: 'string' },
      card: { type: 'string' },
      'code-stdin': { type: 'boolean' },
      'key-file': { type: 'string' },
      submit: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) console.log(usage);
  else {
    if (!values.recipient || (!values.card && process.stdin.isTTY)) throw new RecoveryError(usage);
    if (values['code-stdin'] && (!values.card || process.stdin.isTTY))
      throw new RecoveryError('Use --card and pipe the unlock code through standard input.');
    let text = readFileSync(values.card ?? 0, 'utf8');
    if (isProtected(text)) {
      if (!values['code-stdin'])
        throw new RecoveryError('Protected card. Use --card and --code-stdin.');
      if (needsKeyFile(text) !== !!values['key-file'])
        throw new RecoveryError('Use --key-file only with a card requiring a second file.');
      try {
        text = await unlockCard(
          text,
          readFileSync(0, 'utf8'),
          values['key-file'] ? readFileSync(values['key-file'], 'utf8') : undefined,
        );
      } catch {
        throw new RecoveryError(
          'Could not unlock the card. Check the file and separate credentials.',
        );
      }
    } else if (values['code-stdin'] || values['key-file']) {
      throw new RecoveryError('Expected a protected card. No transaction was requested.');
    }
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
