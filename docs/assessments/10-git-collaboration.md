# Assessment 10: Git Collaboration

**Status:** Partial

## What Was Asked
Use feature branches, meaningful commits, pull requests, `CODEOWNERS`, branch protection, review checklists, and conflict resolution.

## What I Built
* Clean incremental commit history on `main` plus merged feature-branch PRs recorded in `git log --oneline --merges`:
  * `ab5156c` — `Merge pull request #1 from shantanupatel12/fix/member-removal`
  * `6212446` — `Merge pull request #2 from shantanupatel12/feat/batch1-backend-hardening`
  * `2e43e9c` — `Merge pull request #3 from shantanupatel12/feat/batch1-seed-script`
  * `37e7f43` — `Merge pull request #4 from shantanupatel12/feat/ui-controls`

## How to Verify
* Run `git --no-pager log --oneline --merges -n 10`

## Test & CI Evidence
* Verified the 4 merge commits and branch names in `git log --oneline --merges` on `main`.

## Honest Status & Known Gaps
* **Partial:** Solo workflow means `CODEOWNERS`, enforced branch protection rules, and multi-reviewer approvals are not configured.
