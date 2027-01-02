# dashboard-v2

A personal tracker — gym, body weight, nutrition, habits. A rebuild of a
single-user Supabase-client app into a multi-user client/server one.

npm workspaces: `shared/` and `server/` are CommonJS, `client/` is ESM and
bundled. React 19 · RSBuild 2 · Tailwind 4 · TanStack Query v5 · Express 4 ·
`pg` · Postgres 17 on Supabase.

**This file is for what reading the code will not tell you.** Anything derivable
from the source is deliberately absent.

## Always

- Dates are `YYYY-MM-DD` strings, never a JS `Date`.
- Every repository function takes `userId` first, and every query filters on it.
- No GET handler writes, ever. The public demo depends on it.
- Gate derived values on `isPending`, never `isLoading`.
- Never edit `.env` to reach production. Use the one-command override.
- Stage explicit paths, never `git add -A`: it has swept an unrelated file into
  a commit before.

---

## The design history is in another repository

Specs, plans and reviews are **not here**: they live in a separate, private
repository, and `CLAUDE.local.md` (gitignored) says where it is on this machine.
Searching only inside this repo makes every phase of work look unplanned, so
read the plan from there before building or changing a feature it covers, and
tell a subagent doing that work where it is. A small fix or a question doesn't
need it. The plan is a proposal, not a record of what shipped; the two can drift.

---

## Dates are strings, end to end

`node-pg` parses a `date` column into a `Date` at **local midnight**, so during
BST `toISOString()` gives the previous day. Half a year's rows shift by one and
the other half do not, which looks like corruption rather than a bug. So every
query selects `date::text`, calendar arithmetic uses `shiftISO` (pure string
maths), and the charts place points by day count, never by parsing a date. A time
is selected as text too (`isoText`), so `ORDER BY` has to name the table, or it
sorts by that text.

**`toLocalISO()` is for the client, `todayISO(timeZone)` for the server.** A
deployed server is UTC for everyone, so server-side work must be handed the
user's `profiles.timezone`. `toLocalISO()` on the server is right in local
development and wrong in production, the worst way for it to be wrong. The day
something was saved is the user's own too: `localDay` (`sql.ts`), never the first ten
characters of `created_at`, which are UTC's.

**A date says its year only from half a year away** (`saysYear` in `lib/dates.ts`). Going by the
calendar year, every row for weeks back said "2026" on New Year's Day. Anything in the year to
come says it too, since time off is listed beside what has been. So a date is written by a function that is given today
(`listDate`, `longDate`, or `shortDate` where the weekday and the year don't both fit), headings included.

**One clock per page.** A page that keeps `useToday()` hands that today to its
children rather than letting them call `toLocalISO()` again, and to shared rules
such as `getTodayDayType(split, date)`. `useToday` catches
up on focus or once a minute, so a second clock runs up to a minute ahead after
midnight, and one's today is the other's tomorrow.

---

## Ownership scoping replaces RLS

There is no row-level security. Every repository function takes `userId` first:

```ts
export async function listWeights(userId: string): Promise<BodyWeightEntry[]>
export async function deleteWeight(userId: string, id: string): Promise<boolean>
```

A scoped delete that matches nothing returns `false`, so the route answers 404
rather than 403: a foreign id is never confirmed to exist. **Every repository
gets an ownership test**, the only stand-in for the guarantee given up.
Client-side, query keys are scoped by user id for the same reason.

**A new user-owned table needs three more things:**

1. **The export** (`TABLES` in `server/src/repositories/export.ts`). It is the
   user's only backup, and `tests/export.test.ts` fails until every table with a
   `user_id` column is listed. Secrets are excluded by name, as
   `password_reset_tokens` is.
2. **`truncateAll`** in `server/tests/setup.ts`. Nothing fails if you forget;
   its rows just leak from one test into the next.
3. **A restore decision.** `tests/restore.test.ts` fails until every exported
   table is in `RESTORED_TABLES` (shared, in insert order, parents first) or
   `NOT_RESTORED` (`server/src/repositories/restore.ts`). A child table also
   needs its parent in `CHILD`, or its rows point at a parent the account may
   hold under another id.

**A restore never changes what the account has.** The split comes back only to an
account with none, the exercises only to one with no exercise at all, and from
the profile only the body details in `BODY_DETAILS`, into empty fields: a new
profile column isn't restored until it is listed there. What was left alone
because it differs is named in the answer (`kept`), and the sheet says so. Sets
and exercises are held only to what the database checks, so an account's own
download always goes back in. The split and the body details are held to the
rules their routes use.

**Old downloads must stay restorable**, so a column added to a restored table
must be nullable. The insert fills a key the file lacks with NULL, not the
column's default, so even `NOT NULL DEFAULT` fails every older file. **Preview
is the restore, rolled back**, so the two can't disagree; never count
separately.

---

## The demo is read-only because no GET writes

"Try the demo" signs anyone in as `demo@demo.invalid`, with no password.
`demoReadOnly`, at the front of the API, gives a demo session a 403 for
everything but `GET`, `HEAD`, `OPTIONS` and a short `ALLOWED` list: leaving the
demo, entering it again, and the auth endpoints that act for a caller who isn't
signed in.

So **no GET handler may write**, including writes the server makes on its own
account, such as a cache or a row created on first read. The GETs were audited
by hand once (PR #23) and no test re-checks them. `/api/export` reads inside a
`READ ONLY` transaction, so the database itself refuses a write there.

**A new auth endpoint that looks a user up by email treats the demo address as
unknown** (`isDemoEmail(email) ? null : …`, as login and forgot-password do).
The demo's password is random and unknown; a reset or magic link would give it
a real one.

What the demo code won't tell you:
- **Seven datasets.** Data is regenerated on entry once the newest weigh-in is
  older than yesterday. Windows starting on the same weekday draw the same
  random numbers, so a test that checks one "today" sees one of seven.
- **New demo data gets its own random stream**, as the habits do. A draw from
  the shared `rand` reshuffles every value after it. `demoGenerate.test.ts` pins
  one day's figures to catch that, but only once something is drawn after the
  new block.
- **Sessions last 6 hours idle**, not 30 days, because only entering refreshes
  the data.
- **The refresh's advisory lock key is shared** across `app`, `app_dev` and
  `app_test`, so a test run can delay a production entry by about a second.
- **It is not the only account in production.** Anything that counts rows
  without a user filter includes the demo and every other account.
- **Deleting it is harmless.** The next click recreates it.

---

## Rate limits are in memory, and off in the tests

`middleware/rateLimit.ts` counts sign-in attempts, reset requests and food
searches per caller, in the memory of each warm instance. A shared counter
would live in Postgres and be a write on a GET, which the demo rule forbids, so
the limits are approximate by design. `createApp` leaves them off under
`NODE_ENV=test`, where every request comes from one address; a test that needs
them builds `createApp({ rateLimits: true })`, so **no other test proves a route
works with them on**. A new route that costs something per call (a hash, an
email, an outbound request) needs a limit mounted in `createApp`. Sign-ins are
also counted per account, since guesses can come from many addresses.

---

## The database: two connection paths, three schemas

| | port | used by | why |
|---|---|---|---|
| `DATABASE_URL` | 6543, transaction pooler | runtime queries | no state survives between statements, so **every table reference is schema-qualified** via `T` in `server/src/config.ts`, never `SET search_path` |
| `MIGRATION_DATABASE_URL` | 5432, session pooler | migrations, scripts | one backend, so `SET search_path` persists and DDL stays unqualified |

**`app`** is production, **`app_dev`** local, **`app_test`** tests, all in one
database. `public` held the v1 app until its tables were dropped
(`docs/CUTOVER.md`); it now holds only Supabase's own objects (`rls_auto_enable`,
behind its `ensure_rls` event trigger). No migration may
name it: the test setup migrates `app_test` in this same database, so it would
touch the real one on the next test run.

**Both paths are TLS-verified in code, not by the URL.** node-pg connects in
plaintext unless handed `ssl`, and production once did, with nothing failing
to say so. `sslFor` (`server/src/db/ssl.ts`) gives a Supabase host Supabase's
own CA; a bare `sslmode=require` would refuse it, because pg treats it as
verify-full against Node's built-in CAs. Keep `sslmode` out of the URLs, since
the URL overrides the option, and give any new `Pool` `ssl: sslFor(url)`.

**Reaching production is a one-command override, never an edit:**

```bash
DB_SCHEMA=app npm run migrate
```

`dotenv` does not overwrite an existing process variable, so isolation returns
when the command ends. An edited `.env` is inherited by the next test run.

**The API runs in London (`regions` in `vercel.json`) because the database is
there.** Vercel's default is Washington, which put an Atlantic crossing on every
query. If the database moves, move both.

**Right after a big restore Postgres plans for one row**, because it hasn't
counted the new ones yet. A join to a grouped list was then worked out again for
every row it met, so a look-up per row is written with `LATERAL` (`lastTimes`,
`listSessions`), and a restore runs `ANALYZE` on the tables it filled.

**A migration's shape decides its side of the deploy**, because merging
auto-deploys. An additive one runs on production **before** the merge: the old
code ignores a new column and the new code needs it. A dropping one runs
**after** the deploy is live: the old code still names the column. Check
`app._migrations` after either.

**Writing scripts refuse a schema by shape, before they write.** `seedDev.ts`
refuses any schema not ending in `_dev`; `tests/setup.ts` refuses anything but
`app_test` and a non-test `NODE_ENV`. A misconfigured environment then cannot
reach real data. New writing scripts get the same treatment.

**`food_items.is_favourite` is unused**, and so are its index
(`food_items_user_fav_idx`) and `cofid_foods_name_idx`, which no search can use.
Drop them with the next dropping migration; they aren't worth one of their own.

**`importV1.ts` is a historical record, not live code.** It produced the
migrated data and cannot run again, since the tables it reads are gone. Leave
its private copies of `V1_USER` and `JUNK_SET_RULE` and its mentions of the
deleted `verifyV1`: an edit means it no longer matches what ran, and nothing
would say so.

---

## Workout history: `day_name` is snapshotted, `day_type` is reused

`workout_sessions` stores both, and **`day_type` is reused across split eras**:
in the migrated history `Upper A` and `Legs` are both `1`. So **every historical
view reads `day_name`** and never resolves `day_type` through the current split,
which would relabel history plausibly enough that nobody notices.

`workout_sets` has **no foreign key to `exercises`** by design: the template gets
pruned and the sets outlive it. Anything listing exercises for stats reads
`DISTINCT exercise_name` from `workout_sets`, not the template.

**On a bodyweight set, `weight_kg` is the added weight** and 0 is plain
bodyweight, so it is never a weight lifted: volume, lift goals and estimated 1RM
leave these sets out. Among themselves, more added weight beats more reps
(`outranks` in shared). The comment in `002_domain.sql` saying it is forced to 0
and ignored is out of date.

**A best is a heavier weight or a better estimate**, in Stats as in Insights'
records. By the estimate alone, a heavier set for fewer reps was no best. Stats takes an
estimate from any number of reps, or a lift always done for 15 would never move. A
record prints the figure, so it takes one only from 2 to 10.

**Home and Gym read today's workout from one query** (`useRecentSessions`), or
they would name two. A picked date opens on the workout done that day. After
midnight Gym opens on yesterday while a workout begun then is under three hours old
(`opensOn`), or its last sets become a second session.

**A lift can be called anything, "constructor" included**, so a look-up by lift
name is a `Map`, never a plain object.

**A past week is held to a target only if every session in it is on today's split**, by
`day_name` (`trainingTarget` in shared's `review.ts`). A week trained on an older split says
"4 days" and not "4 of 5 days", since nothing records what that split asked for.

**"Last time" is per exercise, across day types** (`/api/workouts/last-times`).
Comparing against the last session of the same `day_type` reached into another
split era, and showed nothing when that session skipped the exercise.

**The advice on a lift is from the sessions before the day being logged**
(`before` on `/coaching`). Counting the day's own sets, one warm-up set of eight
said to go up in weight.

**While today repeats last time's weights, the box goes on to the next of them**
(`carriesOn` in shared), or a lift done at 60, 80 and 100 is offered 60 three
times.

**A machine note belongs to an exercise name** (`exercise_notes`), as goals and
sets do, so one note holds on every day and survives a pruned template. A rename
moves it; a merge keeps the note of the name that stays.

**Stats trends look back 32 weeks** (`liftProgress` in shared): the last 6
against the 26 before. Against all-time bests, a lift rebuilt after a layoff
would read "Going back" for months while it climbed.

---

## The muscle map: guessed from the name, corrected by the user

Gym's Muscles tab counts sets per muscle. What a lift works is read from its
**name** (`guessMuscles` in shared, where the first rule that matches wins),
unless the user has said otherwise. Nothing is stored per set, so a new rule or
a correction changes past figures too.

**Give every new rule a name in `shared/tests/muscles.test.ts`.** A rule can take
names from any rule below it, and only a test on those names shows it. Slips are
put right in the words listed in `SPELT` and no others: correcting every word
turned "chains" into "chins".

**A name that could be two things is asked about** (a rule whose answer is
`null`). "Cable fly stretch" may be a fly or a stretch, and "warm up row" a lift
or the machine. Guessing was tried both ways, and each was wrong for half of
them.

**Two parts of a rule must never both be able to claim a word.** When "row erg"
could be split two ways, a long name that repeated it took 2.5 seconds. Don't use
lookbehind either: Safari before 16.4 can't parse it, and the whole app would
fail to start there.

**No row in `exercise_muscles` means the guess; two empty lists mean "not on the
map".** Saving an answer that equals the guess deletes the row, so a better rule
still reaches it. Rows go by exercise name, as goals and notes do, except that a
merge never gives the old name's answer to a name the app can guess: with no row,
that guess is its answer.

**A set counts whole for what a lift is for and half for what helps**, so a
figure can end in ½. The 4-week average is a weekly average like any other here:
it leaves out empty days off.

**Only whole weeks are averaged** (`wholeWeeks`), up to 4. A lift done once a week
is done twice in 8 days, so a new account's average would read high. The second
button says how many weeks there are ("3-week average"), and isn't there until
there are two. Each lift's row is its part of that average week, and `halvesOf`
rounds the rows together so they add up to the figure above them. Rounding one on
its own breaks that.

**`profiles.map_body` only picks the drawing.** Don't read it from `sex` or write
it there: `sex` feeds the calorie estimate.

**The bodies are generated.** `client/scripts/muscle-bodies.mjs` writes
`bodies.json` from an npm package that is not a dependency (its header has the
commands), and decides where each pointer lands. Change the script, not the JSON.

**The numbers and their dots were placed together, by a search** (`FROM` in
`pointers.ts`, `POINT_AT` in the script), so that no two lines cross and none
passes within 8 px of another muscle's dot. Moving one by hand can break another
at another size; `tests/muscleBody.test.ts` tries both rules on twelve screens with
every combination of muscles.

**The lines inside a muscle are drawn after the next paint**, so on a slow phone
the outlines and numbers answer the tap first. Each line is cut at the muscle's
edge as it is made, because a canvas clip cost more than all the lines. They are
the user's land, but mirrored and tipped towards the feet: as it lies, two thighs
come out different and some lines run down a leg like scratches.

---

## Time off: only the empty days off are left out

Days in `time_off` don't break a streak and don't count towards a weekly
average or target, but **anything logged on one still counts**. So a figure
leaves out the days off with nothing logged (`emptyDaysOff`, and
`plannedDays` for the split, in `shared/src/domain/timeOff.ts`). A new streak,
average or weekly target must take time off too, or two screens disagree in the
week after a holiday. What a habit is asked for in a week, its first one included, is
`daysAsked`, for its target and its streak alike. Two spells can't overlap: the server answers 409, because
replacing one would delete it without asking.

---

## TanStack Query

**A disabled query reports `isLoading: false`.** In v5 `isLoading` is
`isPending && isFetching`, so a query waiting on `enabled: !!user` is idle with
no data, not loading. A component rendering a *derived value* gates on
`isPending`, or it paints conclusions from an empty array and then corrects
itself.

This bites hardest in **`useSplit()`, which returns `data ?? DEFAULT_SPLIT`**: an
unloaded split shows a real, wrong day name (`day_type 3` is Legs on a real
account and Push in the default). So `useSplit` exposes `isPending` and
deliberately not `isLoading`, and `failed` for a split that failed with nothing
cached: Gym and Home show it, and Gym decides no day while it stands. Home's
top slot (`useHomeDay`) waits for every source it reads, for the same reason.

**Offline:**
- A query keyed by today is a new key every day, so offline on a new day it
  has nothing cached and pauses.
- A paused query stays `pending`, so its spinner would never end. A hook that a
  screen waits for answers through `loadState` (`lib/loadState.ts`), which counts
  a paused query with nothing saved as failed. `loadingOffline.test.tsx` lists
  those hooks, and a new one goes on that list.
- `onlineManager` changes only on `online`/`offline` events, so
  `createQueryClient` starts it offline when `navigator.onLine` is false.
- A device online with no internet still fetches. `api()` gives up after 15 s
  (`API_TIMEOUT_MS`) as `ApiError(0, "Timed out", "timeout")`, and only the
  wait for the answer to *start* is timed: `/api/export` streams the user's
  only backup, and timing the body would cut it off on a slow connection. A
  timed-out query is not retried; other failures are retried once.

**`placeholderData` covers only the pending case:**
- Stats and History's grid show yesterday's answer from `newestCached`, scoped
  by the user id in the key prefix.
- Food's 7-day strip borrows **yesterday's exact window**, never the newest: it
  reads a missing date as "nothing logged", so any other window invents empty
  days. It stands in for a failed fetch too (`useFoodDays`).
- Home's diary and workout are keyed by today, and yesterday's answer is wrong
  there, so on a new day with no signal Home says what it couldn't load.

**Query options are shared, not re-declared.** `goalsQueryOptions`,
`exercisesQueryOptions` and `workoutDayQueryOptions` are the one definition of
their query; a second reader spreads them and overrides only `enabled`. Two
declarations of one key is how a cache entry ends up with two shapes.

**The saved cache waits for writes.** Nothing is written to it while a write is on its
way (`savesWhatIsSaved` in `lib/persister.ts`). A set shown early was saved with the rest,
and after the app was closed it came back looking logged when it had never reached the server.

**Two version constants**, neither discoverable from the code that depends on
them, and independent of each other:
- **`buster`** in `client/src/App.tsx`: bump on **any change to a cached query's
  shape**, or the previous deploy's restored cache reaches components expecting
  the new one and fails far from the cause.
- **`CACHE`** in `client/public/sw.js`: bump to expire every cached asset.

`gcTime` must stay `>=` the persister's `maxAge`, or queries are collected from
memory before their persisted copy expires and the restored cache comes back
empty.

---

## Offline: the service worker never caches `/api`, and writes never queue

The `/api` early-return is the **first path rule** in `sw.js`'s fetch handler:
after the "not a GET" and "another origin" returns, before anything that
responds. A test asserts that ordering against the source, because the hazard
is a catch-all added above it. `/api` is same-origin here, so caching it would
store one user's data where it outlives sign-out and the next person to open
the browser can read it.

**Every `/api` answer is `no-store`**, set once in `createApp`, or the browser's
own cache keeps health data on the disk past a sign-out.

Offline reads come from the persisted query cache instead, purged at every
identity change in `AuthProvider` (sign-in, registration, entering the demo,
sign-out, deleting the account, and `/me` answering 401). `qc.clear()` empties memory only, so
`persister.removeClient()` accompanies every one.

**A session can end without anyone pressing sign-out**: it expires, or a
password reset signs every device out. The only news is a 401, so a 401 from any
query or write while signed in makes `AuthProvider` ask `/me`, and `/me` decides:
401 signs the device out and purges, 200 means it was a wrong password and
nothing changes. A failed check (offline, a 500) purges nothing.

**A sign-out with no signal is owed to the server.** Only the server can end the
session, since the cookie is `httpOnly`, so `AuthProvider` keeps a flag
(`oweSignOut` in `savedUser.ts`) and sends the sign-out before it next asks `/me`.
Without it the device signs itself back in. The cookie is also shared by every tab:
one that finds a different remembered user asks `/me` again, or it would write to
the new account while showing the old one.

**Every start opens on the remembered user, and `/me` is asked behind the page.**
With one person using the app its server is nearly always asleep, and the first
answer takes about a second. `AuthProvider` starts from the identity
`savedUser.ts` keeps in localStorage, so the saved cache has a name to be read
under, and then `/me` decides: 401 signs out and purges, someone else's id clears
the cache, and no answer at all (fetch failed, or `api()` timed out) leaves the
saved data up until the signal returns and `/me` is asked again. A 5xx is an
answer, and still shows the retry card. The remembered user is not a credential
and must never outlive the cache, so **it is forgotten wherever the cache is
purged**, and on the way into a new sign-in, so a dropped signal can't open the app
as the previous person. The cost, accepted: a device signed out elsewhere shows its
cached data, a day old at most, until the server has answered.

**The page saves the other pages' code, not the worker.** Every page is its own
chunk and `sw.js` saves a chunk only when asked for it, so after a deploy a page
not opened since had nothing saved. `lib/warmCache.ts` fetches the rest once the
app is up, from the list the build writes (`/asset-manifest.json`), and drops
the previous deploy's code. It runs from the page because a worker installs
again only when `sw.js` itself changes, and that file is the same in every
deploy. It writes to the worker's cache by name, so `OFFLINE_CACHE` there and
`CACHE` in `sw.js` change together.

**A missing `/static/` file is a 404.** The catch-all rewrite in `vercel.json`
excludes `/static/`, and `sw.js` and the warm-up both refuse to save HTML under
an asset's name. Before, a chunk from the previous deploy came back as
`index.html` with a 200 and was cached as that chunk.

**Writes are not queued offline, in any feature.** They fail with a toast and
are logged again once back online, and a banner says so, because a silent
failure looks like success. The rule is `networkMode: "always"` in
`defaultOptions.mutations` (`client/src/lib/queryClient.ts`): TanStack's default
pauses a write and replays it on reconnect, so it looks saved and is lost if the
app closes first. No hook should set its own `networkMode`. Tests use
`createQueryClient()`, since a bare `new QueryClient()` lacks the rule. The
toast says **"You're offline — not saved"** (`writeFailureMessage`), matching
the banner, or **"may not have saved"** whenever the write could have landed: a
time-out, no answer at all, or a 502 to 504 from the host.

**Something new carries an id the browser made** (`useResend`, for food, cardio,
a copied day and a habit). Sent again within two minutes of a failure it has the same id,
and the server keeps the one it has, or a lost answer would leave two. A new
route that adds a row nothing else identifies needs the same. A set has its number
instead, and goes with `is_new`: two screens can both be on set 1, so the server
answers 409 to a second one unless it is the same set sent again. Home's weigh-in
sends no `notes`, which leaves the day's note alone; only `null` clears it.

**A page waits three seconds for the network, then the saved app opens** (`page` in
`sw.js`), and it opens over the host's 5xx too. A signal that stalls gives no
answer and no failure, and the installed app stood blank for most of a minute.
The late answer is saved for next time, with the code it starts with saved first.
So an older app can be running while the newer one's code arrives, and the warm-up
drops nothing until the page is on the newest.

**The saved app is an HTML answer, and nothing else** (`sw.js`). A plain file such
as `licences.txt`, opened as a page, was once saved as the app and opened in its
place offline.

---

## Design system

**Every page is a place on one map ("Atlas").** The contour lines behind the
pages, and inside the page names, are the last 17 weeks of weigh-ins drawn as
hills (`client/src/land/`). Its shape is set once per visit and never redrawn
while someone logs. Fewer than 5 weigh-ins, or nobody signed in, gives a fixed
invented land, so a page outside the app can never show real figures. Every draw
returns early without a canvas, which is every test.

**A page change has to stay cheap.** A page's name is drawn once per land and
size and kept (`linesFor` in `PlaceName.tsx`), as a `blob:` address. It was a
data URL, and the browser re-read the whole picture for every letter on every
change: two thirds of the style work on a slow phone. Judge speed on a
production build; the dev server is about 60% slower.

**On a phone the pages stand side by side on a strip that the browser scrolls and snaps** (`useStrip`, `usePanels`, `PagePanel`). Don't move it from a touch handler: that was tried, and on an iPhone it moved every other frame, because each step waited for the page to finish drawing. Native scrolling carries on while the page is busy. 1.5 s after opening, all seven are built: the open page and one each side are laid out, and the rest sit in a hidden `<Activity>`, which runs no effects and asks the server for nothing. So:
- **A page can be built long before it is opened.** Once left it is built afresh, and so are all but the open one when the day changes, or Food would open on yesterday. A link carrying state or a query also gets a fresh page.
- **A page beside the open one sees its own plain address**, never the router's, or it could take what a link sent to another page.
- **A swipe opens a page at the halfway point, but the address changes only when the strip rests**, so passing over a page leaves nothing in the history.
- **For a tap, slide the pages, never their places on the strip.** A snap point moves with its element, and the browser followed one to the wrong page.
- **The browser scrolls the strip for a sideways arrow too**, even with the focus on nothing, and brought up a page that wasn't open. `useStrip` stops it for the whole document. A box that scrolls sideways itself needs the class `overflow-x-auto`, or its arrows are stopped as well.
- **No transform on a page or the strip at rest.** A sheet is `fixed` inside its page, and a transform would pin it to the page instead of the screen.
- The routes for the seven have no element. `AppLayout` shows them from `PAGES` in `routes.tsx`.
- **A page fails alone.** Each has its own error boundary in `PagePanel`, because all seven are built whether or not they are opened, and one missing chunk offline used to replace the whole app.
- Playwright's default headless Chromium doesn't scroll for a touch. `channel: "chromium"` does.

**The menu moves at the tap, before the address does** (`useTapped`), and a page from further along follows a moment later. A desktop builds one page at a time and keeps the old one up until the next is ready. `DataAhead` asks for every
page's figures once, 1.5 s after the app opens, through the pages' own hooks. A
page that gains a query needs it added there and in `DataAhead.test.tsx`, or its
first visit fills in late.

**The same map is a diary** (`client/src/features/year/`): one row a week, newest
at the top, for the last 53 weeks. It isn't a calendar year, which would be blank
every January. It opens on yesterday, since today is usually unfinished. What it
opens on another page travels as `location.state` and is taken once by `useSent`,
which clears it, or Back and a reload would open it again.

**"Fly" is that land as hills** (`features/year/flight/`), drawn with WebGL2 and
no library, and only while something moves. Its code is fetched when it is wanted.
- **It lifts off from the flat map and settles back on it.** At `lift` 0 the land
  lies exactly where the flat drawing does (`lie`), and its lines start in that
  drawing's greys and spacing. Change the lines in `drawYear` and `shaders.ts`
  needs the same change, or the two visibly jump.
- **A hill's height isn't kilos.** The year's trend is kept low and each day's
  step off it is raised, or a year's loss would be one long slope. The lines on
  the hills are kilos, as on the flat map.
- **The hills are a stack of card, with a sheet to every fine line of the map**
  (`stack.ts`), so a sheet starts where that line runs. It is cut once, one week
  wide, and drawn three times: the land on either side is the same card, a week
  along.
- **Judge the cutting by its first run in a fresh process.** It runs once, right
  after the tap, before the browser has made any of it fast, so an array made
  inside its loops costs far more than a repeated run shows.
- **The dots and the names' poles are layers of their own**, a little nearer than
  the land they stand on. Drawn as part of the land, a dot was cut up by any edge
  that ran through it. Drawn on the page, a pole went down over the hill in front
  and seemed to stand there.
- **A weigh-in to a tenth of a kilo often lies right on a line**, and its hill
  would end in a thin chimney, or its hollow in a pinhole. `sheetsOf` leaves out
  any that small (`SCRAP`). Don't nudge the hilltops off the line instead: the
  steps then no longer start where the map's lines run.
- **A name shows only while some of its pole can be seen**, or it would seem to
  stand on the hill in front. `hidden` looks from the day towards the camera. The
  other way round, its steps slid over the hills' edges as the camera moved, and
  the names flickered.
- **The way through leans towards the records** (`winding`). A phone sees so
  little to either side that one set on a Monday was in view for half a second.
- **The figure stands behind the hills, but its decimal point never does**, or
  84.2 would read as 842. The camera looks up where the year climbs, to leave it
  room.
- **The figure is Weight's 7-day average**, so the two screens agree, and it goes
  away once a week has passed with no weigh-in.
- **Judge its speed in Chromium with the graphics chip on**
  (`--use-angle=d3d11 --enable-gpu`), or on a phone. Playwright's WebKit on
  Windows draws about 13 frames a second.

**White is the only accent, with four roles.** A filled white **block**
(`bg-accent text-bg`: the `primary` Button, or `buttonClass("primary")` on a
link) is *the one action to take*, at most one per screen. **Tinted**
(`bg-accent/10`) is *the selected item in a set*, a state, never an action. A
small filled white **circle** (24 px or less: a set tick, a habit tick, a week
dot), and the road joining two of them, is a *done mark*. And **identity
chrome**: the page's name and its dot on the trail. White as data ink, such as a
chart's line, is the data, not a role. `tests/accentRule.test.ts` lists every
file allowed a solid white fill (`bg-accent`, `bg-text`, `bg-white`) with its
reason, and fails on a listed file that no longer has one; adding one is a
decision.

**`dim` is decoration, never words.** `dim` (#555) is 2.8:1 on black:
chevrons, placeholders, disabled text, an empty "—". Anything a person reads is
`muted` (6.1:1) or brighter. `tests/dimText.test.ts` counts every `text-dim`.

**Each signal colour has one job.** `good` (green): toward your goal, or
progress advice. `caution` (amber): over a target, or a warning. `negative`
(red): an error or a destructive action. A weight trend is only ever `good` or
white (`trendTone`): whether a weight is bad depends on the phase.

**A slow rate is written to the hundredth** (`rateText`): under 0.2 kg a week, one decimal
put the rate and the weeks to the goal at odds.

**One weight rate.** Weight's rate line, Home's weight line and Insights' goal
projection all come from `trendFit` in shared: least squares over the last 56
days, at least 14 weigh-ins, "flat" under 0.05 kg a week. The composition line
reads the same fit and takes its colour from `rateTone`, so a moving weight
can't read green beside a white rate; a steady weight reads green only for its
lifts. Agreement was chosen over a faster smoothed rate, so changing the method
in one place makes screens contradict each other. The big figure above is the
7-day average on purpose, and a weight goal is reached when that average gets
there, not the fitted line: "reached" beside a big figure still short of it read as
a mistake. A goal set at the weight itself is to stay there: it is met within half a
kilo (`HOLD_KG`) and points back otherwise. A lift goal starts from the best of the 12
weeks it is judged by, since from an old best the way there looked nearly done. After a
week with no weigh-in, a weight goal says nothing about where the weight is.

**No boxes, and no " · " between facts.** Space and hairlines group things;
facts in a row are separated by a comma or a gap. `rounded-card` is for media
only (the barcode camera).

**One font, two widths.** `place` is wide and heavy: names and headings.
`figure` is narrow, light and tabular: big numbers. `lbl` is a small grey
sentence-case label. None of them uppercases, so write words the way they should
read. **`raised` is borders and gridlines only**, never data.

**Words are sized in rem**, or they stay small for someone who has set large text
in the browser. The exception is words inside a drawing, which would run into
each other: `tests/textSize.test.ts` lists those files. `large-text:` is a phone
with that text at one and a half times or more, where a row lets its figure go
under its name. A figure and its unit are joined by a space that doesn't break
(`\u00a0`), so a test that compares the words needs one too.

**Words over the land need a clear ground, and get it two ways.** On a phone
they carry a black halo (`land-words`; `no-halo` where the ground is already
plain or white). On a desktop `DeskLand` measures the page and leaves lines out
near text, drawings and anything marked `data-solid`. Gym's road isn't part of
the land, so the words beside it carry the halo there too, in the colour of their
row (`halo-tint-10` goes with `bg-accent/10`). High contrast paints a halo
in the text's own colour, so `styles.css` drops them all there. It leaves drawings
in the app's own colours, so there each `--color-*` is one of the system's.
Chromium also lays a box in the page's colour behind every line of text, which
hides the words on a white block, so text on a solid fill needs
`forced-color-adjust: none` there (`text-bg` has it). So does anything drawn with
a gradient, which high contrast drops.

---

## Client gotchas

**A write shown before its answer goes through `showAtOnce`**, called in `onMutate`
and settled in `onSettled`. Never put back a snapshot. One taken while another write
was on its way holds that write too, so when two sets failed together one stayed on the
screen as saved. A failed write is left out, and the others are done again over what
the server last said. `lastToSettle` says when to fetch again.

**The failure message comes from the global handler**, so one failure gives one
message. It lives on the **`MutationCache`** in `client/src/lib/queryClient.ts` and
must stay there: TanStack spreads a hook's options over `defaultOptions.mutations`, so
a handler there is replaced by any hook's own `onError`. (A plain option such as
`networkMode` is safe there.)

**Undo is a new write, and only fills an empty place.** A delete happens at once;
its hook's `onSuccess` calls `offerUndo` (`lib/undoToast.ts`), and Undo posts the
row to an `undo-delete` route (food: `POST /diary` with `logged_at`). Those
routes insert and never replace, so a slot logged again since answers 409. A
session that went with its last entry comes back under the `day_name` it had;
the ordinary POST would name it from today's split. Food and cardio go back under
their old id: a restore knows them by nothing else, and would add them twice. An
Undo that fails can be tried again, except after a 4xx, which is final, or a change
of user.

**An effect must not return what a scroll returns.** In newer Chrome
`scrollIntoView` and `scrollTo` return a promise. React calls whatever an effect
returns when the component goes, so `useEffect(() => el.scrollIntoView())` took
the whole page down as an editor closed. TypeScript still says they return
nothing, and Safari's really do. A lint rule refuses it.

**Back closes the open sheet**, through the router's one `useBlocker`
(`useBackClosesSheet`). React Router allows one blocker at a time, so a second
breaks it. `Sheet` registers itself; an overlay that isn't a `Sheet` calls
`useOpenSheet`.

**There is no animation library.** A sheet comes and goes in CSS (`sheet` in
`styles.css`), which carries on while the page is busy drawing. It keeps what it held
until it has gone, because whoever opened it has often let go of the row by then.

**Something measured to be drawn waits for `gliding`** (`useGlide`). Home's road was
measured while the blocks were still sliding, and stayed drawn where they had passed.

**A failure is said once, in one place:**
- Nothing loaded: the screen says "Couldn't load your X" where X would have been,
  with Retry (`Problem`), and there is no toast. A failed refetch keeps the last
  good data, so `isError` alone doesn't mean there is nothing to show.
- Old figures still on the screen: one toast, `STALE`, however many queries failed.
- A list's next page: the button that asked for it.
- A write: a toast that always says whether it saved. A form that shows the failure
  itself, such as a wrong password under its box, opts out with
  `meta: useFormFailure(open)`. That holds only while it is open, since a form closed
  on a slow signal took the news with it.

**Nothing already read may be pushed away.** A page's blocks stand in a
`fill-down`, which hides whatever comes after one still waiting, and a block
fetched again for another day keeps its height meanwhile (`KeepRoom`). What would
only move things a little is waited for once and for 0.6 s at most
(`useShortWait`).

**What a number may be is in `shared/src/limits.ts`, for both sides.** The server
refuses with `within`, and the box says why before anything is sent
(`NumberField`, `refusal`). A new number needs both halves. The longest name or
note is there too, and its box takes `maxLength` from it.

**Enter works in every sheet with boxes**: each is a form, with its button linked
by `form` because the button stands in the sheet's bar. Never by a key handler: Rename closed
as the key went down, and the rest of the same press opened it again from the button behind. `Button` is
`type="button"` unless told otherwise. user-event looks for the button only inside
the form, so a test presses Enter through `pressEnter`.

**A figure is rounded in one place.** `weightAverage` gives an average weight,
`rowSum` a total that stands over its rows, `n0` writes a whole number, `kg1` a
weight and `plural` a count with its word. Rounded where it was shown, one average
read 80.3 on one screen and 80.4 on the next. Dates are written by `lib/dates.ts`
with fixed names, since Safari's September is "Sept".

**The focus is looked after for the whole app.** `keepFocus` gives it to the
nearest thing left when what had it is taken away, which for a deleted row is the row
that took its place (`data-row` on one that isn't a `li`, `tr` or `listitem`), `AppLayout` hands it from a
link in a page to the page it opened, and `takesFocus` goes on the heading of
something whose button gave way to it. An effect that calls `focus()` for any of
these fights them. A button that greys out hands the focus on and gets it back
(`keepFocus`), and an arrow with nowhere left to go is `aria-disabled`, not
disabled (`Step`). What only the screen shows, such as a set landing in its row, is
also said (`announce`), and only once it has saved. A toast is read out already, so
nothing it says is announced. Its time stops while the focus is in it, as it does
under a mouse (`hold` in `keepFocus`). A closing sheet is `inert`: a toast gives the focus
back to what had it, which may be a row going away with the sheet. An open one is `aria-modal` except while a toast offers
something, or VoiceOver could not reach its Undo. The first Tab after an Undo or Retry comes up goes to
it, and the next one back, since toasts stand at the end of the page.

**A row or a grid of days is one stop for Tab**, with the arrow keys between the
days (`alongRow`), Up and Down by a week in a grid. A month of them was 31 presses for
every habit.

**A date is a button with a mouse, and the box itself under a finger** (`DateOver`).
The box lies unseen over the words, so by keyboard it was four stops that looked
alike, and a digit typed on one changed part of a date nobody could see.

**An arrow key held with Alt, Ctrl or Cmd belongs to the browser**: Alt and Left is
Back. A handler reads the key through `plainKey`, which answers "" for those.

**A double tap must not do a second thing.** A press that moves what is under the
finger goes through `useOneTap`, with one for the whole list: the second half of a
double tap on Add landed on the new row's Delete. A press that takes away what it was on,
as Save does with its sheet, calls `dropSecondTap`: the second half went through to the
menu behind and opened another page.

**Every line chart is drawn in `client/src/features/weight/WeightChart.tsx`**, by
hand, in SVG. There is no charting library. A new chart is a new export from it.
A chart, or anything else that is dragged sideways, needs `data-noswipe`, or the
drag also changes page on a phone.

**Mona Sans is bundled** (`@fontsource-variable/mona-sans`, the width-axis file). Never load a font from a
CDN: the app must draw offline, and a font host is a third-party request on
every first visit. `tests/fonts.test.ts` fails on any remote font source.

**Nothing may reach past the screen's edge, fixed elements included.** iOS pans
the whole page sideways for it; Chromium doesn't, so no desktop check sees it.
`styles.css` overrides sonner's phone toaster for this. Double-tap zoom is off
(`touch-action: manipulation` at `:where()` specificity), since a zoomed page
pans too; pinch zoom stays, so never lock the viewport.
`tests/viewportFit.test.ts` pins both.

**A phone's side margin is `px-side`, never `px-5`,** on anything that goes from edge to edge.
Held sideways, an iPhone keeps the first 59 px for its camera, and 590 read as 90. iOS takes no
notice of `orientation` in the manifest. No desktop browser shows it, but Chromium does over CDP
(`Emulation.setSafeAreaInsetsOverride`).

**iOS 26 and later blur the top of an installed app** (Liquid Glass's scroll edge
effect), and no meta tag or CSS property turns it off. WebKit leaves the blur out
only when a fixed, full-width, coloured box over 10px tall is uppermost at the
top edge (`fixedContainerEdges` in its source). `.top-edge` in `index.html` is that
box, painting nothing. It needs the opaque status bar, so never add
`apple-mobile-web-app-status-bar-style`: under `black-translucent` the blur stays,
and iOS reads the tag only when the icon is added. No browser here shows the
blur, so check it on an iPhone, from the home screen.

**Breakpoint pairs must be exact complements**: `lg:hidden` against `lg:block`
(the header takes over from the trail at 1024 px). A mismatch opens a band of
widths with no navigation, and jsdom never evaluates media queries;
`tests/navBreakpoints.test.tsx` can only compare the class names. `useWide()` is
for markup that truly differs. It answers false in jsdom, so a test sees the
phone unless it stubs `matchMedia`. **A width is written in rem, never px**: large
text set in the browser moves every width in rem, and one in px then drew a page
half as each layout. A list whose rows have a set height takes it from `useRem`.

**A box that scrolls has to be positioned** (`relative`). Otherwise the `sr-only`
words in it are placed on the page and stretch it: Food ran on into 800 px of
black.

**A laptop's window is short.** Under the browser's own bars a 1366 × 768 screen
leaves the page about 640 px, and a 1440 × 900 one 790. `short:` is a desktop
window up to 820 px high, and there Gym's Add set, Home's one action, Food's Add and
the charts in Weight and Stats, dates included, must be in view without scrolling. It comes after `xl:` in the built styles, so it wins over
it. Home has to fit whole, so it has two more: `snug:` up to 950 px, for a 1440 × 900
screen's window, and `low:` up to 720 px. Measure it in all four states of the day,
since a change to one block moves the others: weigh-in next, workout next, one under
way, food next. A page's content starts at `--top`, which it also sets, and ends `--end`
above the window's edge. What stands beside a list is a `SidePanel`, which ends there
too.

**A shared link's card names the production domain.** `og:image` and `og:url`
in `src/index.html` must be absolute, so they spell out
`dashboard-v2-nine-phi.vercel.app`. A new domain means editing both, or the card
silently loses its picture. `public/og.png` is rendered from
`scripts/og-image.mts` (the commands are in its comment) at 1200 × 630
(`linkPreview.test`). Redraw it there, not by hand.

**A phone keeps the card's picture by its address.** Safari went on showing the
old card after the redesign, because the new picture had the old one's address.
So `og:image` ends in `?v=` and the start of the file's hash, and
`linkPreview.test` fails with the new value when the picture changes. The address
is production's, so don't open a page with a new `?v=` on a phone until the
picture is live: the phone would save the old picture under it.

**The logo is code**: `client/scripts/logo.mjs`. `generate-icons.mjs` writes
every icon from it, the tab icon included, so change the drawing and run it
again. A phone keeps the icon it was installed with, so a new one shows only
after the app is removed from the home screen and added again.

**The barcode decoder is served by this app.** Without a native
`BarcodeDetector` (every iPhone), `barcodeDetector.ts` loads the
`barcode-detector` ponyfill, whose `locateFile` points at
`/static/wasm/zxing_reader-<version>.wasm`; `rsbuild.config.ts` copies that file
into the build (`output.copy`) under zxing-wasm's own version. Remove the copy
and the URL is a 404, so scanning fails on every iPhone. Remove `locateFile` and
the ponyfill fetches from jsDelivr at scan time.

**The Content Security Policy is in `vercel.json`, so only the deployed site has
it.** `npm run dev:web` sends no such header: something loaded from another
origin works locally and is refused in production. `'wasm-unsafe-eval'` is for
the barcode decoder and `style-src 'unsafe-inline'` for the `<style>` elements
libraries add at run time (sonner's toasts). `img-src blob:` is for the page
names; without it they are blank in production only. `tests/shellHeaders.test.ts`
pins the policy.

---

## Testing

**Mock `api` by path, never by call order.** Pages fire requests with no
serialisation, so `mockResolvedValueOnce` chains pass or fail by timing. Order a
`startsWith` route table **longest-prefix-first**, or
`/api/workouts/session-detail` is swallowed by `/api/workouts/session`.

**A test that passes before the fix is not testing the fix.** Break the fix and
confirm the test fails. Several here first passed for unrelated reasons.

**Every client test file starts at noon on 16 December 2026** (`tests/setup.ts`), and the clock
runs on from there. On the real one, ten failed on 1 January and CI would have let nothing merge.
The server's tests still run on the real day, since Postgres has its own clock.

**Negative assertions need a positive complement.** "Does not cache `/api`" is
satisfied by a handler that does nothing, so it sits beside "does serve hashed
build output".

**A sheet that is closing is still in the document** while it fades, so finding the
dialog doesn't show that it stayed open. Type in it again. A number box selects
its text when it gets the focus, so in a test typing replaces what was there.

**Don't name a `.tsx` test after a `.ts` one**, even in another case: Windows
takes `Flight.test.tsx` and `flight.test.ts` for one name, TypeScript keeps the
`.ts`, and the other is neither type-checked nor linted.

**CI runs on Linux; the suites were written on Windows.** Every PR and push to
`main` runs lint, typecheck, build and all three suites, the server's against a
throwaway Postgres 17 (`.github/workflows/ci.yml`). Vercel runs the highest Node
major that `engines` in `package.json` allows, whatever its own project setting
says, so raise that cap and CI's `node-version` together. Both may run a newer Node than
yours, and both keep UTC. Before a push, run the suites on that Node with `TZ=UTC`: an older
one refused a file nested too deep by itself, and on theirs it reached Postgres, whose error
the route didn't know. A test that shows the device's time zone pins it (`deviceZone`).
supertest starts and closes a server per request, and several fired at once
reset a connection now and then on Linux, so send a test's requests one at a
time unless concurrency is the point.

Tests run against `app_test`, and the suite refuses to start against anything
else.

---

## Local development

```bash
npm run dev:api      # Express on :3001
npm run dev:web      # RSBuild on :5173, proxying /api to :3001
```

**The other two workspaces read `shared` as it was last built.** After a change in
`shared/src`, run `npm run build -w @dashboard/shared`, or the app and its tests go on
using the old code and nothing says so.

The proxy gives the browser **one origin**. Without it the session cookie is
cross-site and dropped, and nothing authenticated works locally.

**Sign-ups are closed unless `SIGNUP_ALLOWLIST` says otherwise.** Unset means
nobody new can register, and production relies on that: holding other people's
health data brings legal duties this app is not set up for. To register locally,
set `SIGNUP_ALLOWLIST=*` in `.env` or in front of `npm run dev:api`. The test
suite sets `*` (`server/vitest.config.mts`), so **a test never proves something
works with sign-ups closed** unless it builds the app with
`createApp({ signups: parseSignupPolicy(undefined) })`, as the demo entry's test
does. Registering the demo address is always refused.

`npm run dev:web:lan` adds `--host` for a real device. It **puts the app and its
`app_dev` data on the local network**: fine at home, not on shared wifi. It
can't test the barcode scanner, since `http://<lan-ip>` is not a secure context;
test scanning on the deployed site.

`npm run seed-dev -w @dashboard/server -- --email <address> --reset` populates
an existing `app_dev` account (register it in the local app first); without it,
every gym screen is blank. "Try the demo" also works locally with no setup, but
can't save anything.
