# Release and rollback

## One command

From a clean `main` (on home-serve, or any machine that can SSH to the host):

```sh
npm run release -- --dry-run   # preflight, snapshot preview, package; uploads nothing
npm run release                # the whole sequence below
npm run release -- --test      # also typecheck, build and run the Playwright suite first
```

`scripts/release.mjs` refuses to start off `main`, with uncommitted tracked changes, with untracked files in release paths, or behind the remote. It then refreshes `src/data/serverSnapshot.json` from home-serve and
`src/data/githubSnapshot.json` through the `gh` CLI and commits each when it changed (without
GitHub or `gh` it warns and keeps the committed one), runs `npm run release:package`, uploads the package with the three deploy
helpers to every static host in `RELEASE_HOST`, runs
`deploy-release.py` on each (steps 1–6 below, with rollback), prunes to three releases, checks the
public site, submits the sitemap to IndexNow and pushes `main`. A failed push after activation is
a warning: the site is already live, so push by hand. `--skip-snapshot` (both), `--skip-indexnow` and
`--no-push` turn single steps off.

## Static hosts

While the public entry moves from Tokyo to Hong Kong (from 2026-12-31) both hosts get every release and every GitHub
refresh, so DNS can point at either one. The default is `RELEASE_HOST=hk-entry,root@100.98.6.14`
(`scripts/release-hosts.mjs`): `hk-entry` is an ssh alias on home-serve that logs in as root, the other is japan-gateway
over Tailscale. Run releases on home-serve; the alias of the same name on the Mac logs in as a user that cannot deploy.

A release stops before any change when a host cannot be reached. If activation fails on the second host the message
names the one that is already live. To go on with a single host, set it: `RELEASE_HOST=hk-entry npm run release`.
When Tokyo is retired, remove it from the default.

## GitHub numbers between releases

`npm run publish:github` (`scripts/publish-github-data.mjs`) takes a new GitHub snapshot and replaces one file on the
live site, `current/data/github.json`. The about, open-source and resume pages read it in the browser and fall back to
the snapshot from the build. It needs `gh`, SSH to the static host, and a live release that has the file. It commits
nothing; the next release refreshes the committed snapshot, the prerendered text and its own copy of the file.

home-serve runs it once a day from crontab, through the wrapper that reports failures to Uptime Kuma. cron does not
read `.bashrc`, so the line sets the PATH for `gh` and the proxy for GitHub itself:

```cron
40 12 * * * PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin HTTPS_PROXY=http://127.0.0.1:7890 KUMA_RUN_TIMEOUT=20m /data/tools/kuma-run ljj-world-github /usr/bin/node $HOME/personal-portfolio/scripts/publish-github-data.mjs >>$HOME/.local/state/ljj-world-github.log 2>&1
```

A pull request that a maintainer closes after taking the code in counts once `src/data/closedPulls.json` says so. The
last line of the daily log, which the monitor passes on, says how many are waiting for that decision, and the lines
above it name them. [docs/open-source-data.md](../docs/open-source-data.md) has the rules and the steps. If the new
list lost a pull request that is on the page, or most of the stars, the script publishes nothing and fails. When it is
really gone (its repository was deleted, say), run it once with `-- --allow-removals`.

## By hand

Use the complete source/site archives and `release-manifest.json` produced by
`npm run release:package`, not a checkout of an unrelated Git HEAD. Verify the
archive hashes before extracting. The source package records the selected Git commit and reads
the tracked files directly from that commit. Untracked application files block both preflight
and packaging. Commit the files to include, or move or ignore local experiments. Files outside
the release paths stay out of the package. A change of HEAD during packaging stops the release.

The server numbers describe the snapshot date. Before releasing, review the service descriptions
and hardware captions separately. Refreshing the numbers does not verify which services are running.
Incomplete GitHub pages, duplicate records and partial replies preserve the previous snapshot.
A closed pull request counts only when `src/data/closedPulls.json` confirms it.
Run `node --test tests/github-snapshot.test.mjs tests/release-source.test.mjs` for offline checks.

1. Extract `site.tar.gz` into a new, uniquely named directory under `releases/`.
2. Verify its files against `release-manifest.json`. Smoke-test the production
   bundle before activation. Keep the old `current` target recorded.
3. Retain the hashed assets from both the outgoing and incoming releases:

```sh
python3 deploy/retain-assets.py --release /srv/portfolio/current --release /srv/portfolio/releases/NEW_RELEASE --shared /srv/portfolio/shared
```

4. The Caddy template serves current assets first and retained immutable assets
   second. Missing assets return 404 with `no-store`; they never return HTML.
   Non-hashed current assets revalidate after one hour. Fingerprint all changed
   images because older browsers may still have the previous cache policy.
   `deploy/deploy-release.py <release_id> <expected_previous> <manifest_sha256>`
   performs steps 1–5 on the host (verify the package, extract, retain assets,
   swap `current`, verify every prerendered route, sitemap, RSS and the 404
   status against the local origin, and swap back on any failure).
5. Atomically replace the `current` symlink only after the new directory is
   complete and readable by Caddy. Validate the live homepage, article deep link,
   JS Content-Type, a retained old JS URL, and a missing asset with a unique URL.
   Also check the SEO output: `/sitemap.xml` and `/rss.xml` return XML, an article
   deep link such as `/blog/grok-register-panel` returns its own `<title>` and
   `og:url` (served from `blog/<slug>/index.html`), and an unknown path returns
   status 404 with the app shell from `404.html`. The Caddy template's
   `try_files {path} {path}/index.html` and `@missing` block must be in place.
6. Roll back by atomically restoring the previous symlink. Retain assets from the
   outgoing release first, including during rollback, so open browser tabs keep
   their lazy-loaded chunk URLs. Do not garbage-collect shared assets as part of
   a deploy or rollback.

7. Tell the IndexNow engines (Bing and others) about the new sitemap from the repo:
   `npm run indexnow`. It checks that the key file in `public/` is served and
   submits every URL in the live sitemap. Google reads the sitemap through
   Search Console instead; submit `https://ljj.world/sitemap.xml` there once.

8. Prune old releases once the new one is verified. Preview first, then apply:

```sh
python3 deploy/prune-releases.py --root /srv/portfolio --keep 3
python3 deploy/prune-releases.py --root /srv/portfolio --keep 3 --apply
```

   It keeps the newest releases and packages, the `current` target and the
   rollback target recorded for it, and never touches `shared/`.
   Releases only accumulate on deploy, so pruning at the end of each deploy keeps
   the release root bounded without a separate timer.

Updating the Caddy configuration does not require deploying new frontend files.
Back up the site configuration, validate the full configuration with `caddy
validate`, reload gracefully, and restore the backup on verification failure.
Retained assets must be readable by Caddy; never copy environment files, source
maps, or private release metadata into the shared public directory.

The template paths and hostname are examples. Preserve any existing logging,
security headers, and redirects when integrating it into a live site.
