# Desktop builds and AWS releases

The desktop launcher runs the copied root Playwright configuration and OTC48 workflow. It does not implement a second workflow. The installed application is a snapshot: source edits require a new build and installation.

## Local validation

Close the application before replacing build output.

```powershell
npm run setup_build
npm run build_manifest_test
npm run packaged_regression
npm run desktop_test
npm run setup_test
& '.\release\otc_setup.exe'
```

`packaged_regression` uses the package's Node, Chromium, workflow sources and compiled API against local simulations. It rejects a package whose recorded source inputs changed after building. It does not connect to JDE. Tests copied into the package are excluded from the installer build and integrity manifest; CI builds the installer before running those tests.

`build_manifest.json` records the app version, source commit, uncommitted-change flag and SHA-256 hashes. Source, compiled API, dependencies, root runner/config and launcher files are verified. Downloaded browser components are verified separately by the installer. Startup and each Playwright launch reject changed, missing or unexpected application files. The UI displays the version, with the commit in its tooltip; workflow logs record both. Local builds with uncommitted changes are permitted for testing and marked accordingly.

The EXE intentionally does not read the development `.env`. Credentials come from the app's local sign-in, and workbooks come from the selected app snapshot. Development environment overrides and JDE saved queries/session state can differ even when code hashes match. Never package credentials or operational Excel files to make environments match.

## Publishing

1. Choose a new version if the previous version was already published. Keep `desktop/application/desktop_app.cs`, `desktop/updates/desktop_updates.cs` and `scripts/build/setup_build.ps1` versions aligned.
2. Commit and push the release code. Leave operational workbook edits out of the release commit.
3. Wait for Simulation CI, including the packaged regression and installation tests, to succeed.
4. Publish from the tested commit:

```powershell
& '.\scripts\update_publish.ps1' -profile otc_demo -ci_run_id THE_SUCCESSFUL_RUN_ID
```

Normal publishing downloads `otc_setup.exe` and `release_manifest.json` from that CI run. It verifies version, clean commit, installer SHA-256 and length before any AWS upload. A local rebuild is not used for normal AWS publishing. Older CI runs without the release manifest cannot be published using this process; run the new workflow first. The bootstrap option remains only for an initial locally tested release.

Each published version is immutable. Retry a failed publication with the same CI run to reuse the same bytes. Do not rebuild and overwrite a published version.

## Business outcomes

A completed workflow acknowledges submissions, not asynchronous JDE report completion. Verify report job status/output in JDE when required. A partially completed full run may already have created an order/load; inspect those identifiers and select the remaining processes rather than creating another order to test packaging. Persistent record reservations remain fatal; package identity does not prove who owns a JDE reservation.
