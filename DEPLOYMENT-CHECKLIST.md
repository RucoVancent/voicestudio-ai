# VoiceStudio AI - deployment checklist

## Before making the repository public

- [ ] Replace the original `index.html` with the integrated version.
- [ ] Add `app.js` and `config.js`.
- [ ] Remove any API keys, access tokens, `.env` files, runtime connection JSON, voice reference files, and generated audio.
- [ ] Replace the Colab notebook with `colab_launcher_public.ipynb` if the notebook is to be published.
- [ ] Confirm notebook outputs have been cleared and the API key / MCP config are never printed.

## Cloudflare

- [ ] Create Turnstile widget for `rucovancent.github.io`.
- [ ] Add `TTS_API_URL`, `ALLOWED_ORIGIN`, and `TURNSTILE_HOSTNAME` in `wrangler.toml`.
- [ ] Deploy `worker.js` with Wrangler.
- [ ] Add `TTS_API_KEY` as a Worker secret.
- [ ] Add `TURNSTILE_SECRET_KEY` as a Worker secret.
- [ ] Copy the Worker URL into `config.js`.
- [ ] Copy the Turnstile site key into `config.js`.

## GitHub Pages

- [ ] Change repository visibility to Public.
- [ ] Set Pages source to `main` and `/(root)`.
- [ ] Open `https://rucovancent.github.io/voicestudio-ai/`.
- [ ] Verify backend status, voice status, Turnstile, generation, playback, and download.
