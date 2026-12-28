# node-smol

[![Follow @SocketSecurity](https://img.shields.io/twitter/follow/SocketSecurity?style=social)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://img.shields.io/badge/Follow-@socket.dev-1DA1F2?style=social&logo=bluesky)](https://bsky.app/profile/socket.dev)

Socket's customized Node.js distribution — source patches, builtins, SEA packaging, platform artifacts, and release assembly.

node-smol owns the Node source patches, builtins, SEA packaging, platform
artifacts, and release assembly for Socket's customized Node.js distribution.
Reusable native capabilities remain Rust-canonical in their owner repositories;
`upstream/` holds shallow, pinned source references, and adapters consume those
references through a `.node` addon or a narrow `node:smol-*` builtin contract.

## Install

Use Node.js 24 or later and pnpm 11.0.5 or newer within the 11.x series.
Run the workspace setup from the repository root before using the build scripts.

```sh
pnpm install
```

### Build the binary

Follow the [builder guide](packages/node-smol-builder/README.md#build) to
initialize the upstream submodules and prepare the native toolchain. You need
CMake, Ninja, Python 3.11 or later and a C++17 compiler. Then run a clean
development build from the repository root.

```sh
pnpm --filter node-smol-builder run clean
pnpm --filter node-smol-builder run build
```

### Preview or build the Docker image

The root script builds the compile environment. Its `--target binary` option
only prints directions to the workspace builder. The dry run prints the plan
without starting Docker. Building the image requires Docker with Buildx and
access to the base image.

```sh
node scripts/repo/build.mts --dry-run
node scripts/repo/build.mts --target base
```

Release assembly is a separate step. `scripts/repo/release.mts` previews
the release by default.

## Usage

Run the executable shown as `Final` in the build summary. This example checks
the version after a local development build on an Apple silicon Mac.

```sh
./packages/node-smol-builder/build/dev/darwin-arm64/out/Final/node/node --version
```

### Upstream contracts

- `upstream/stuie` — terminal UI and ANSI mouse parsing. The Rust crate is the
  canonical implementation; future `node:smol-tui` integration must run its
  shared fixture corpus before a pin advances.

## Development

<details>
<summary>Contributor commands</summary>

```sh
git submodule update --init --depth 1
pnpm install
pnpm run check
pnpm run test
```

</details>

The first extraction wave moves the Node-specific builder and release surfaces
from socket-btm without changing public package names.

## License

MIT
