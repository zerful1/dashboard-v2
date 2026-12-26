# client

React 19, RSBuild 2 and Tailwind 4, in the `dashboard-v2` npm workspace.

**Read the root `CLAUDE.md` first.** It has the rules for this folder: the design
system, what works offline, what a failed request shows, and how to test. They
aren't repeated here, because the copy went out of date.

Run these from the repository root:

- `npm run dev:web` serves the client on :5173 and passes `/api` on to :3001.
- `npm run dev:api` runs the API on :3001. Anything signed in needs it.
- `npm run lint`, `npm run typecheck` and `npm test` cover every workspace.

In here:

- The entry point is `src/index.tsx`.
- No component calls `fetch`. Requests go through `src/lib/api.ts`, which sends
  the session cookie and gives up on a server that doesn't answer.
- Colours are tokens under `@theme` in `src/styles.css`. Tailwind drops a class whose
  token doesn't exist, and says nothing about it.

Rsbuild keeps its docs for agents at https://rsbuild.rs/llms.txt.
