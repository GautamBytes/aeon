# AEON without the website

These receipts came from separate Testnet vaults. No production assets, external participants or hosted signers were involved.

## Two envelopes

The final styled browser run used one tab with three temporary accounts. Browser automation set the default 60/40 split, opened both cards and tried the first one again. It took 73 seconds from starting live setup to showing settlement on the test machine. A separate run took 80 seconds. Network conditions, browser performance and human reading time vary.

- [Create](https://horizon-testnet.stellar.org/transactions/b652bae067b837af7999a5ff4b86333c72dbe94b0eee092eaa3ef06462d7c0ba)
- [Deposit](https://horizon-testnet.stellar.org/transactions/3e8ed4ad22f293a5de64a443e4fed7fb3a758f0ec1104e1c9a97171df0c6df9a)
- [Seal](https://horizon-testnet.stellar.org/transactions/07bd2ea69df0a63de7b46e62d2ca57664a53e32eeee8651ea1bc272f593ba114)
- [First credit, 6 XLM](https://horizon-testnet.stellar.org/transactions/2f0ba7f0a8ccd3c01514ce904f514fda271916cf09c967f1ea746fd596be3ecb/effects)
- [Second credit, 4 XLM](https://horizon-testnet.stellar.org/transactions/c89ba3dcc522edce8e31f0aee0268a7c428f529a21e8c3884ae4a1f156c5c36a/effects)

## After shutdown

The harness downloaded the kit and two individual cards from a local session, closed the original browser and stopped the loopback HTTP server. In new browser profiles, it opened only the downloaded recovery file. The vault was `CAJE7DCG4G226MZ4YJQ5EHX55QW3YEGX3QNM6NDFUGB5OSNECKIDNKLS`.

1. Chrome checked an individual JSON card offline, then [collected 5.5 test XLM](https://horizon-testnet.stellar.org/transactions/ee15afb0fa0140e425cf1753b378e53bd9767e719382fd6d0be6f03d2a87542c/effects).
2. A fresh session checked the same card, found the spent flag and offered no claim action.
3. Firefox decoded a generated QR image for the other share, then [collected 4.5 test XLM](https://horizon-testnet.stellar.org/transactions/da3321146e0be5c9a9fc98ba09390937292cb1dbc0713a067d3d4a3651709b3f/effects).

Chrome, Firefox and WebKit rejected malformed and altered cards and verified intact cards before any external request. These tests used local files and synthetic QR images. They do not establish a physical printing guarantee. See [recovery limits](RECOVERY.md) and the [test procedure](../.agents/skills/verify-aeon/features/portable.md).

A second shutdown trial sent [5.5 test XLM](https://horizon-testnet.stellar.org/transactions/99cc8b8be42abedd7d982b8399c4bc69d6de84b20132f4b6637cb773a52d7d1d/effects) to a new disposable account. Firefox then sent [4.5 test XLM](https://horizon-testnet.stellar.org/transactions/6a2a0e4df09c8e408938ae4206ab8a15746c97322d40e1be2c87736db22e5294/effects) to a separately funded G address. The test read back 10,000 claimed basis points and zero estate value from vault `CAIATK6FHYVQVR25M4BTGIGCZUHOYX4QLK77SYH75BRWYTIOPRSZCDRX`.
