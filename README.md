# reasoningsec.github.io

Hugo Guillaume’s personal site. The HTML, CSS, JavaScript and fonts live in
[`site/`](site/). There’s no build step.

## Local preview

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open [localhost:8000](http://127.0.0.1:8000/). Serving the directory over HTTP
also lets the browser load the fonts and scripts under the site’s content security policy.

## Writing and talks

1. Copy [the post template](templates/post.html) to
   `site/writing/<slug>/index.html` or `site/talks/<slug>/index.html`.
2. Update the title, description, navigation and article. Keep figures in the same directory.
3. Link the article from [Writing](site/writing/index.html) and add it to [the RSS feed](site/feed.xml).
   For conference articles, link the same page from [Talks](site/talks/index.html).
   The homepage has a separate selection of featured work.
4. Run `node tools/check.mjs` to check links, feed entries and site policies.

## Deployment

The [check workflow](.github/workflows/ci.yml) runs on pushes and pull requests.
The [deploy workflow](.github/workflows/deploy.yml) runs manually on `main`
and publishes only `site/` to GitHub Pages.

Select **GitHub Actions** as the Pages source, restrict the `github-pages`
environment to `main`, then run **Actions → deploy → Run workflow**.

See [SECURITY.md](SECURITY.md) for reporting and deployment details.
