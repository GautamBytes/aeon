# Third-party notices

The [MIT license](LICENSE) covers AEON's original code. Third-party components retain their own licenses.

## Circuit and witness calculator

The [AEON circuit](circuits/aeon_heir.circom) uses templates from [circomlib 2.0.5](https://www.npmjs.com/package/circomlib/v/2.0.5), copyright 2018 0KIMS association. The [seven included source files](third-party/circomlib/circuits) are unmodified copies from that package. AEON distributes the combined witness calculator at `circuits/artifacts/aeon_heir.wasm` under the [GNU General Public License, version 3](third-party/GPL-3.0.txt), without warranty.

These commands rebuild the witness calculator from the included sources with Circom 2.1.9 and compare it with the distributed file. They leave the Testnet proving and verification keys unchanged.

```sh
mkdir -p circuits/build
circom circuits/aeon_heir.circom --wasm -l third-party -o circuits/build
cmp circuits/artifacts/aeon_heir.wasm circuits/build/aeon_heir_js/aeon_heir.wasm
```

[The full setup script](circuits/scripts/build_circuit.sh) generates fresh demonstration keys. It is separate from the witness comparison.

## Dependencies

[pnpm-lock.yaml](pnpm-lock.yaml) and [Cargo.lock](Cargo.lock) record the dependency versions. The local prover uses [circomlibjs 0.1.7](https://www.npmjs.com/package/circomlibjs/v/0.1.7) and [snarkjs 0.7.6](https://www.npmjs.com/package/snarkjs/v/0.7.6). Both packages declare GPL-3.0. The source distribution leaves package installation to pnpm and Cargo.

## Demo materials

Bricolage Grotesque, Caveat and DM Sans use the SIL Open Font License 1.1. The offline evidence site includes their copyright and license texts in its `assets` folder.

The film *In the top drawer* uses synthetic narration from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). The mother uses `af_heart` and the narrator uses `am_michael`. The film includes rendered audio. The model weights and voice files stay outside the release.

## Portable browser files

The generated local HTML includes snarkjs 0.7.6 and the Circom witness WASM. Keep the [GPL-3.0 text](third-party/GPL-3.0.txt), corresponding source, dependency notices, lockfile and build script with any distribution. The browser implementation uses [poseidon-lite 0.3.0](https://www.npmjs.com/package/poseidon-lite/v/0.3.0) under MIT. The hosted HTML files are built from this source with `pnpm portable`.

Card and backup protection use [jose 6.3.1](https://github.com/panva/jose) under the [MIT license](third-party/jose-LICENSE.md).

The [portable build notices](third-party/PORTABLE-NOTICES.txt) list the software and fonts included in the two browser files. Download the corresponding [snarkjs 0.7.6 source](https://gautambytes.github.io/aeon/snarkjs-source.zip) alongside the AEON source.
