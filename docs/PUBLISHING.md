# Publishing `pi-model-thinking`

## Status

- **Repo:** `pungggi/pi-model-thinking`, public, default branch `main`. Created 2027-01-01.
- **npm name:** `pi-model-thinking`, free on 2027-01-01. Not published yet.
- **Bootstrap 0.1.0: pending.** It is a manual publish from a laptop, as `AGENTS.md` describes. The npm session on this machine was not valid on 2027-01-01 (`npm whoami` returned `E401`), so the publish did not happen.

## Bootstrap steps

1. `npm whoami` must print the package owner (`ngsoftware`). If it prints `E401`, log in again first.
2. Temporarily drop the `prepublishOnly` script from `package.json`. Commit that on a branch and merge it, so the guard never lives on a laptop copy only.
3. `npm publish --access public`, with no `--provenance`. Provenance needs the Trusted Publisher, which needs the package.
4. Restore `prepublishOnly` and commit.
5. On npmjs.com, open the package, **Settings, Trusted Publisher**, and add the row below. Tick **Allowed actions: `npm publish`**.
6. Ship `0.1.1` through the CI recipe within 2 days. Check `npm view pi-model-thinking@0.1.1 _npmUser dist.attestations` and expect `GitHub Actions` and a provenance attestation.

| field | value |
|---|---|
| Organization or user | `pungggi` (the GitHub user, not the npm account) |
| Repository | `pi-model-thinking` |
| Workflow filename | `release.yml` |
| Environment | *(empty)* |
| Allowed actions | tick `npm publish` |

## Every later release

Follow the release recipe in the parent [`AGENTS.md`](../../AGENTS.md). The base branch is `main`.
