# Security

## Reporting a problem

Use the contact listed in [security.txt](site/.well-known/security.txt).
Please keep sensitive details out of public issues.

## Browser policy

The site serves its own scripts, styles, fonts and images. Each page sets a
Content Security Policy and disables referrer information on outbound links.
The policy requires Trusted Types in browsers that support them.

The policy is set in HTML, so it cannot enforce `frame-ancestors`.
[guard.js](site/assets/js/guard.js) hides the page when it detects a frame.
That check depends on JavaScript.

## Publishing

[The site checks](tools/check.mjs) run on pushes, pull requests and before
deployment. They check the policy on each page, flag external assets and
inline scripts, and verify internal links and RSS entries.

[The deployment workflow](.github/workflows/deploy.yml) builds the Pages
artifact from `site/` on `main`. Only the deployment job requests permission
to publish. Workflows pin actions to commit IDs and disable credential
persistence during checkout. Dependabot checks the pins weekly.

## Repository settings

- Protect `main` against force pushes and deletion.
- Restrict the `github-pages` environment to `main`.
- Enable HTTPS in the Pages settings.
