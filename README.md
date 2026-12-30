# YPhoenix
Collaborative editing demo app using [y_ex](https://github.com/satoren/y_ex) and [phoenix framework](https://www.phoenixframework.org/).

## Demo

* [excalidraw](https://y-phoenix.gigalixirapp.com/excalidraw)
* [quill](https://y-phoenix.gigalixirapp.com/quill)
* [blocknote](https://y-phoenix.gigalixirapp.com/blocknote)
* [lexical](https://y-phoenix.gigalixirapp.com/lexical)
* [tiptap](https://y-phoenix.gigalixirapp.com/tiptap)
* [prosemirror](https://y-phoenix.gigalixirapp.com/prosemirror)

## Sentry

Errors, traces and logs are sent to [Sentry](https://sentry.io) when a DSN is set. All variables are optional.

| Variable | When | Description |
| --- | --- | --- |
| `SENTRY_DSN` | runtime | DSN of the server project |
| `SENTRY_FRONTEND_DSN` | runtime | DSN of the browser project |
| `SENTRY_TRACES_SAMPLE_RATE` | runtime | Defaults to `0.1` in production and `1.0` elsewhere |
| `SENTRY_ENVIRONMENT` | runtime | Defaults to the Mix environment |
| `SENTRY_RELEASE` | runtime | Defaults to `SOURCE_VERSION` at build time, the commit SHA on Gigalixir |
| `SENTRY_AUTH_TOKEN` | build | Uploads the browser source maps in `mix assets.deploy` |
