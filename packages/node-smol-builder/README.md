# node-smol-builder

Builds custom Node.js binary (~23-27MB) with Socket Security patches, SEA, and VFS support.

Targets SEA (Single Executable Application) production use. Built `--without-amaro` (no TypeScript stripping) to reduce binary size by ~3MB since SEA applications are pre-compiled.

## Build

Start with the [workspace setup](../../README.md#install). Install CMake, Ninja,
Python 3.11 or later and a C++17 toolchain (Xcode Command Line Tools on macOS,
`build-essential` on Linux, MSVC on Windows). Individual submodules may require
additional tools. The `temporal-infra` C++ port supplies Temporal.

Initialize the builder submodules from the repository root before the first build.
The Node.js checkout alone takes about 1 GB.

```bash
git submodule update --init --recursive packages/node-smol-builder/upstream
```

Clean before each build to clear stale checkpoints. For a development build,
run these commands from the repository root.

```bash
pnpm --filter node-smol-builder run clean && \
  pnpm --filter node-smol-builder run build
```

For a production build with link-time optimization, use `--prod`.

```bash
pnpm --filter node-smol-builder run clean && \
  pnpm --filter node-smol-builder run build --prod
```

Builds from source — no prebuilt path for this one. Depends on `lief-builder` (optional, enabled with `--with-lief`), `curl-builder` (for stub integration), and the `binject` / `binpress` / `binflate` / `bin-infra` / `build-infra` source packages, which are auto-mirrored into `additions/source-patched/src/socketsecurity/` during the prepare-external-sources step.

The build summary prints the final executable path. The executable is named
`node` (`node.exe` on Windows) and lives in
`packages/node-smol-builder/build/<mode>/<platform-arch>/out/Final/node/`.

## Auditing the binary's glibc surface

`pnpm --filter node-smol-builder run glibc:audit` runs `objdump -T` on the latest built binary and prints a per-version symbol count plus any `> floor` violations. The `--fallback-report` flag annotates each violation with whether our compat layer (`additions/source-patched/src/socketsecurity/glibc-2.17-compat/glibc_2_17_compat.{h,cc}`) already wraps it. See [docs/plans/glibc-floor-lowering.md](./docs/plans/glibc-floor-lowering.md) for the full staged plan to lower the floor to 2.17 (RHEL 7 / Amazon Linux 1 / 2).
