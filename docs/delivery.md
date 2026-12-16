# Installing a tested build

Every pull request runs static checks, type checking, application tests and a clean installation in a temporary directory. Chromium and WebKit then exercise the unpacked application. These jobs share one candidate archive.

After both browsers pass on a push to main, a separate job checks the candidate's commit and hashes. GitHub Actions creates [build provenance](https://docs.github.com/en/actions/concepts/security/artifact-attestations) for the application archive, the CycloneDX dependency inventory and the build metadata. Only this job can request an identity token and write attestations. It does not check out or execute application code. It uploads the tested files for 30 days. A candidate alone is insufficient proof of a successful run.

## Download and verify

Select a successful main push in [CI](https://github.com/amirrmonfared/daymark/actions/workflows/ci.yml) and copy its run ID. Use an empty working directory and an authenticated [GitHub CLI with attestation verification](https://cli.github.com/manual/gh_attestation_verify). Inspect the reported commit before installing.

```sh
set -eu
repository=amirrmonfared/daymark
read -r run
commit=$(gh run view "$run" -R "$repository" --json conclusion,headSha,headBranch,event --jq 'select(.conclusion=="success" and .headBranch=="main" and .event=="push") | .headSha')
test -n "$commit"
gh run download "$run" -R "$repository" --name "daymark-$commit" --dir download
cd download
for file in daymark-*.tar.gz build.json sbom.json
do
  gh attestation verify "$file" -R "$repository" --signer-workflow "$repository/.github/workflows/ci.yml" --source-ref refs/heads/main --source-digest "$commit"
done
shasum -a 256 -c SHA256SUMS
cat build.json
```

The archive contains the compiled web client, TypeScript server and shared contracts, dependency lock, local setup guides, license notices and optional Swift helper source. Install using Node 24.14 or newer. The distribution still needs npm registry access or a populated npm cache for runtime dependencies. The inventory covers production npm dependencies. See NOTICES.md for additional artwork and font details.

```sh
mkdir app
tar -xzf daymark-*.tar.gz -C app
cd app
npm ci --omit=dev --ignore-scripts
npm start
```

On a compatible Mac, optionally compile the helper before starting with `swiftc -parse-as-library scripts/Intent.swift -o dist/daymark-intent`. To connect the browser run `npm run pair` in a second terminal in the same app directory. Enter the code at [the local owner page](http://127.0.0.1:4178). See [provider setup](connections.md) and [operating instructions](hosting.md).

## Upgrades and recovery

Keep private configuration and storage outside the versioned installation. Test a new build with a separate empty data directory and distinct ports. Stop the old service, make a complete backup, then switch to the verified application using the original settings. Confirm access, account status and the next appointment. For rollback, stop the new process and restore both the previous application and matching data backup. Review changes made at remote providers separately. Never let two processes publish for the same calendars.

## Local verification

From a source checkout, use `npm run package` followed by `npm run test:package`. The latter installs only runtime dependencies in a temporary directory and tests both listeners, pairing and revocation. Include new runtime files in the package allowlist. Package assembly uses tracked TypeScript files. Stage new files first. A locally changed tree produces a build marked `dirty` and cannot be promoted in CI.
