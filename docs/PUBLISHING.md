# Publishing `pi-model-thinking`

## Status

- **Repo:** `pungggi/pi-model-thinking`, public, default branch `main`. Created 2027-01-01.
- **npm name:** `pi-model-thinking`. `0.1.0` published manually on 2027-01-01 (npm user `ngsoftware`, no provenance, as the bootstrap requires).
- **Guard:** `prepublishOnly` is back on `main` (`74c53dc`). Local `npm publish` is blocked again.
- **Trusted Publisher:** configured and verified. Tag `v0.2.0` on `aa69cdd` published `0.2.0` on 2027-01-01 19:45 UTC through GitHub Actions with OIDC and a signed provenance statement (`_npmUser` is `GitHub Actions <npm-oidc-no-reply@github.com>`, SLSA provenance in the transparency log).
- **Steady state:** every later release follows the recipe in the parent `AGENTS.md`. PR to `main`, merge, tag the merged commit `vX.Y.Z`, push the tag.

## Bootstrap steps (done, kept for the record)

1. `npm whoami` printed the package owner (`ngsoftware`).
2. `prepublishOnly` was dropped on a branch and merged through PR #1.
3. `npm publish --access public --provenance=false`. The flag is needed: `publishConfig.provenance: true` in `package.json` otherwise makes npm refuse with `EUSAGE ... not supported for provider: null`. The publish asked for a browser OTP.
4. `prepublishOnly` was restored through PR #2.
5. Add the Trusted Publisher on npmjs.com (table below).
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
