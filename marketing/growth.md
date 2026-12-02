# Growth snapshots

Run from this repository using Node.js 22 or newer and an authenticated GitHub CLI.

```bash
node scripts/snapshot-growth.mjs 21505
```

Every run creates a timestamped private JSON in `~/.shotluma-growth/`. Optionally set `SHOTLUMA_GROWTH_DIR` to a private directory outside the checkout. The optional PR number protects against GitHub search indexing lag. The script records completed requests even if another endpoint fails and reports partial failure with a nonzero exit status.

| Source | Fields | Access |
|---|---|---|
| GitHub repository REST | Stars, forks | Public |
| GitHub Traffic REST | 14-day rolling views and unique visitors, clones and unique cloners, daily buckets, and top referring sites | Existing authorized GitHub CLI session, or repository-scoped token with Administration read and Metadata read for the target repository |
| npm Downloads API | Last day and week, plus daily counts for the reported week | Public |
| Official Registry and upstream PR | Latest published Registry version, PR state and merge timestamp | Public metadata; the PR request uses the authenticated CLI |
| External directory audit | Observed listing version and acceptance status | [Manual channel ledger](../docs/distribution.md) |

Save daily when monitoring a launch, at least weekly otherwise, using the maintainer's existing private automation or a local terminal. The timestamped JSON files are the history. Keep the archive directory and any credentials outside Git. The CLI prints only totals and referrer count. The GitHub rolling windows overlap so their totals cannot be added. npm counts may include CI and repeat downloads. GitHub clones may include automated crawlers. Neither is a count of people or a conversion denominator.

[GitHub REST traffic](https://docs.github.com/en/rest/metrics/traffic) · [npm Downloads API](https://github.com/npm/registry/blob/main/docs/download-counts.md)

## Initial baseline

2026-12-02 09:13 PST: GitHub 0 stars, 0 forks, 59 views, 4 unique visitors, 388 clones, 114 unique cloners, one referring site. npm reported 253 downloads for 2026-12-01 and 742 from 2026-11-25 through 2026-12-01. The public Registry returned 0.5.0. This capture preceded the Awesome PR, which was included in a later private snapshot. The referrer name and daily Traffic rows are kept in the private archive.
