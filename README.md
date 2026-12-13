# CodeBot-Extension

This repository has the CodeBot browser extension.

CodeBot is split into 4 repositories:

- [ibrahimbisen/CodeBot](https://github.com/ibrahimbisen/CodeBot): the Mac app (and the shared packages)
- [ibrahimbisen/CodeBot-Phone](https://github.com/ibrahimbisen/CodeBot-Phone): the phone app
- [ibrahimbisen/CodeBot-Servers](https://github.com/ibrahimbisen/CodeBot-Servers): the servers
- [ibrahimbisen/CodeBot-Extension](https://github.com/ibrahimbisen/CodeBot-Extension): the browser extension

## Contents

- `apps/browser-extension`: the Chrome extension (side panel).
- `packages/`: copies of the shared packages. See [SHARED-PACKAGES.md](SHARED-PACKAGES.md).

The history of these folders comes from the Mac app repository.

## Check

```sh
bun install --ignore-scripts
bun run typecheck
```

License: PolyForm Noncommercial 1.0.0 (see LICENSE and NOTICE).
