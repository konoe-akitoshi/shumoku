# Triage

How issues and pull requests from outside the project get a reply. The promise in
CONTRIBUTING.md is a first reply within a week; nothing here promises a fix.

## Discord

A new issue or pull request from outside the project is posted to the maintainers' private
Discord channel at once (`triage.yml`), and every Monday at 09:00 JST the `needs-triage` queue
is sent there too (`triage-digest.yml`, skipped when the queue is empty). Both mention the
configured user or role. Setup, once:

- Repository secret `DISCORD_TRIAGE_WEBHOOK`: the channel's webhook URL
  (channel settings → Integrations → Webhooks).
- Repository variable `DISCORD_TRIAGE_USER_ID` and/or `DISCORD_TRIAGE_ROLE_ID`: who is
  mentioned (Discord developer mode → right-click → Copy ID).

Without the secret both steps are skipped, so nothing fails before setup.

## Once a week

1. Open the queue: [`is:open label:needs-triage`](https://github.com/konoe-akitoshi/shumoku/issues?q=is%3Aopen+label%3Aneeds-triage)
   (issues and pull requests alike, oldest first).
2. Reply to each one. The first reply from the project removes `needs-triage` by itself
   (`.github/workflows/triage.yml`). Then one of:
   - **Will do / looks right** — label it (`bug`, `enhancement`, …) and leave it open.
   - **Need more** — ask, and add `needs-info`. `.github/workflows/stale.yml` closes it after
     three weeks without an answer; remove `needs-info` when the answer comes.
   - **Environment-specific** — community support does not cover investigating one network
     or host (SUPPORT.md). Say what we can see from the report, and point to
     COMMERCIAL_SUPPORT.md if hands-on work is needed.
   - **Not for Shumoku** — say why and close it (`not planned`). A clear no beats silence.
   - **Already fixed** — name the PR or release and close it.
3. A large pull request that arrived without an issue: reply on scope first, before reviewing
   the code (CONTRIBUTING.md asks for an issue before non-trivial work).
4. A security report in public: thank them, move it to a private advisory
   (SECURITY.md), and hide details if needed.

## Labels

| Label | Set by | Meaning |
|---|---|---|
| `external` | triage workflow | Opened by someone outside OWNER / MEMBER / COLLABORATOR |
| `needs-triage` | triage workflow | No reply from the project yet |
| `needs-info` | a maintainer | Waiting on the reporter |
| `stale` | stale workflow | `needs-info` for two weeks; closes a week later |
