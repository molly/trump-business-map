# Trump business map

An interactive, pan-and-zoom map of the Trump family's business and crypto ventures, published at [map.citationneeded.news](https://map.citationneeded.news).

Built with Preact + TypeScript + Vite. Node and edge data live in a SQLite database (`data/trump_crypto.db`) and are exported to `public/data.json` at build time by `prepare_data.py`, then rendered over a base SVG diagram.

## Develop

```bash
npm install
python prepare_data.py   # generate public/data.json + public/diagram.svg
npm run dev              # start the Vite dev server
```

## Build

```bash
npm run build   # runs prepare_data.py, then vite build → dist/
```

## Other scripts

- `npm run tests` — run the Python data tests
- `npm run og` — regenerate the share image `public/og-image.png` (needs Playwright)

See [DEPLOY.md](DEPLOY.md) for deployment details.

## License

MIT — see [LICENSE.md](LICENSE.md).
