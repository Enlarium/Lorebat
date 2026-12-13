# Pull request policy

How changes reach `dev` and `master`.

## Branches

| Branch | Holds |
| --- | --- |
| `master` | Released versions. Each release is tagged here, and it is what [lorebat.enlarium.com](https://lorebat.enlarium.com) serves. |
| `dev` | Work for the next release. Every feature and fix lands here first. |
| `feature/<name>`, `fix/<name>` | One change each, branched from `dev`. |

Nothing is pushed straight to `master` or `dev`: every change goes through a pull request.

- Feature and fix branches open their pull request against `dev`.
- A release is a pull request from `dev` to `master`. It bumps the version in `package.json` and adds the release to the [changelog](./CHANGELOG.md).

## Before opening a pull request

- **One change per pull request.** Unrelated fixes or refactors go in their own.
- **Up to date with `dev`.** Rebase onto `dev`, or merge it in, and resolve conflicts on the branch, not in the merge.
- **Checks pass locally.** Run `npm run check` (type-check, lint and test) and `npm run build`.
- **Tests.** Engine changes come with tests in `packages/engine/test`. UI changes are tested where the code allows it.
- **Docs follow the code.** Outside `docs/requirements/`, documents describe what exists, so update them in the same pull request. When a feature is built, move its description out of `docs/requirements/` ([docs index](./docs/README.md)).
- **Format changes.** A change to the on-disk project format updates the schemas in `schemas/`, the [format docs](./docs/format/README.md) and the format version, and says whether older projects still open ([decision](./docs/decisions/format.md#app-version-and-format-version)).

## The description

- **What** changes, in a sentence or two.
- **Why**, or the issue it closes (`Closes #12`).
- **How it was tested**: commands run, and what was tried in the app. Add screenshots for visible UI changes.
- **Preview**: a link to the branch's preview build, if one is deployed, so reviewers can try the change without building it.
- **Format impact**: none, or what changes for existing projects.

## Review and merge

- **CI must be green.** GitHub Actions runs `npm run check` and `npm run build` on every pull request, and uploads an undeployed preview whose link is posted on the pull request. Check the change there.
- **Review.** At least one approval from a maintainer before merging. The author resolves or answers every review comment.
- **Merging into `dev`:** squash, so each feature is one commit with a clear message.
- **Merging into `master`:** a merge commit, so `dev`'s history is kept.
- **Clean up.** Delete the branch once it is merged.
