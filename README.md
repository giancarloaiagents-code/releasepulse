# ReleasePulse

**ReleasePulse adds release intelligence to every pull request.** It compares GitHub refs, generates a conventional-commit changelog, and scores release risk from 0–10.

> Run it as a GitHub Action. No separate website or server is required.

## GitHub Action

Add this workflow to `.github/workflows/releasepulse.yml`:

```yaml
name: ReleasePulse

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

permissions:
  contents: read
  pull-requests: write
  issues: write

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - name: Generate release report
        uses: giancarloaiagents-code/releasepulse@v1
        with:
          post_comment: "true"
          fail_threshold: "8"
```

The action posts a Markdown report to pull requests and writes a detailed report to the Actions summary.

## Inputs

| Input | Default | Purpose |
|---|---|---|
| `base` | PR base SHA or `main` | Starting branch, tag, or commit |
| `head` | PR head SHA or current SHA | Ending branch, tag, or commit |
| `repo` | `GITHUB_REPOSITORY` | Repository in `owner/name` format |
| `token` | `GITHUB_TOKEN` | API and comment token |
| `post_comment` | `true` | Post the report on pull requests |
| `fail_threshold` | `11` | Fail at this score or higher; `11` disables |

## Outputs

- `risk_score`: integer from 0–10
- `risk_level`: `Low`, `Medium`, or `High`
- `changelog`: Markdown changelog

## Install on GitHub

1. Create a release from the `v1` tag.
2. Open the repository's Marketplace publication page.
3. Select **GitHub Actions** and complete the listing.
4. Enable GitHub Sponsors for direct supporter payments.

GitHub currently has no native paywall for an arbitrary GitHub Action. The supported direct-on-GitHub sales path is a public Action plus GitHub Sponsors or a separately licensed hosted service.

## Local preview

```bash
npm start
```

Open `http://127.0.0.1:3000`.
