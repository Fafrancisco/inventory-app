# Inventory App — source of truth and production releases

## Mandatory for every change
- `origin/main` is the only authoritative source. Before editing, fetch the remote and start a fresh branch at its current HEAD (or update an existing work branch onto the latest main without discarding user changes). Never start from a cached checkout, an old OTA, or a historical branch.
- If the live app differs from main, stop and investigate before editing. Recover any missing source into main through a reviewed PR first; verify the tree against the published commit. Do not silently overwrite newer UI or data workflows.
- Make the smallest appropriate change, keep existing UI and data intact, and run the relevant type checks and tests. Open a PR targeting main, wait for its checks, and merge before deploying. Do not deploy from the PR branch.
- Before a production deployment, fetch main again and verify the clean release checkout is exactly the current remote main SHA. Record that SHA in the release/deployment metadata. If main advanced, stop and repeat validation on the new HEAD.
- Android OTA: use the **Android OTA production** GitHub Actions workflow on main. Confirm the Expo production channel, expected runtime version, update ID and published commit, and verify the production manifest. Never publish from an old local working directory or a recovery branch.
- API/web: deploy the exact verified main checkout to the intended production project; confirm the public alias and smoke checks. Keep Vercel's production branch set to main.
- Database: use migrations committed to main, with backups/compatibility and non-destructive changes by default. Never reset or recreate production data just to publish UI changes.
- A rollback is a revert/fix PR merged into main, followed by a new production deployment from that commit. Do not republish a historical bundle or promote a deployment from another branch. Emergency exceptions require explicit owner approval.
- Report the PR, main commit, deployment result, and any failed or unverified checks. Never claim a deployment is live until verified.
