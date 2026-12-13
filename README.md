# Lorebat

Lorebat is a local-first worldbuilding editor. It keeps a world's people, places, events, relationships and articles on one chronological timeline per project, and is meant to check them for consistency.

It is a personal tool, built first for its author. It has no accounts, onboarding or multi-user features.

## Status

Early development (0.\*.\*): breaking changes may be made aggressively until 1.0.0. There is no compatibility promise: a later version may not open projects made with an earlier one, so keep project folders in git.

| Area | State |
| --- | --- |
| [Wiki](./docs/wiki/pages.md) | Usable draft |
| [Astronomy](./docs/astronomy/README.md) | Mostly built |
| [Timeline](./docs/timeline/view.md) | Partial: view, general events, calendars |
| People, places, relationships, bindings, recurrences | Stored and loaded, not editable |
| Checks and warnings, family tree | Not built |

What's left is in [requirements](./docs/requirements/README.md), and what each version includes is in the [changelog](./CHANGELOG.md).

## Principles

- **Self-contained projects.** A project is a folder of JSON files, one per entity, each identified by a UUID. References always use UUIDs, so renaming never breaks links.
- **Isolation.** Projects share nothing, and each runs in its own engine. Each carries its own settings (`settings.json`) and view state (`view.json`).
- **Open format.** The on-disk [format](./docs/format/README.md) is strictly defined and closed, so other clients can read and edit the same projects.
- **Consistency over enforcement.** Problems are meant to raise [warnings](./docs/requirements/warnings.md) rather than block edits.
- **One shared "now".** A current-day cursor is global to the project.
- **Git-friendly storage.** Files are pretty-printed with a fixed key order, so diffs stay small. Long-term history comes from keeping the project folder in git; in-app undo and redo cover the current session.

## Platform

The app runs in the browser. In Chromium-based browsers it reads and writes project folders directly through the File System Access API. Elsewhere, such as in Firefox, Safari and Brave, it keeps projects in the browser's own storage, and you move them in and out as zip files. Those projects are lost if the site data is cleared, so download them regularly. A download doesn't reach a git folder until you unzip it there, and importing it again makes a second project rather than updating the first. The engine is pure TypeScript with no dependency on the DOM or file system; it runs in a Web Worker ([architecture](./docs/app/architecture.md)).

An article can embed images from the web. They load when the article is shown, so each image's host sees your IP address; keep that in mind when opening a project someone else wrote.

## Development

Requires Node.js 24 or later.

```sh
npm install
npm run check      # type-check, lint and test
npm test           # tests only
npm run dev        # the app, at http://localhost:5173
npm run build      # a static build in packages/ui/dist
npm run preview    # build, then serve it locally as the Cloudflare Worker would
npm run deploy     # build, then deploy to Cloudflare (run `npx wrangler login` first)
```

The app is hosted at <https://lorebat.enlarium.com>, deployed as a Cloudflare Worker that only serves the static build (`wrangler.jsonc`). Projects stay on the user's machine. With Workers Builds connected to the repository, set the build command to `npm run check && npm run build` and the deploy command to `npx wrangler deploy`, so nothing deploys unless the checks pass. GitHub Actions runs the same checks on pushes to `master` and on pull requests.

Packages and import rules are in [module layout](./docs/app/architecture.md#module-layout).

## Feedback

The start screen and status bar link to GitHub issue forms for bug reports and feature requests (`.github/ISSUE_TEMPLATE/`). Submitting one needs a GitHub account. New issues are labelled `needs-triage`.

## Documentation

[`docs/`](./docs/README.md) indexes it.



## License

The code, JSON schemas and documentation are licensed under the [Apache License 2.0](./LICENSE.md).
