import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function GET() {
  const reader = await readFile(
    join(process.cwd(), 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'),
  );
  return new Response(new Uint8Array(reader), { headers: { 'Content-Type': 'application/wasm' } });
}
