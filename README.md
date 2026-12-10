# VoiceStudio AI

Public frontend for Indonesian text-to-speech using the existing Chatterbox TTS API running in Google Colab.

## Architecture

- GitHub Pages: public static website (`index.html`, `app.js`, `config.js`).
- Cloudflare Worker: API gateway. It keeps the Chatterbox API key and Turnstile secret off the browser.
- Google Colab + ngrok: GPU-backed Chatterbox TTS runtime.

The website remains publicly available while Colab is stopped, but audio generation requires the Colab runtime and ngrok tunnel to be active.

## Important security rules

- Never place `TTS_API_KEY`, `TURNSTILE_SECRET_KEY`, `HF_TOKEN`, `NGROK_AUTHTOKEN`, or `GITHUB_AUTHTOKEN` in `config.js`, HTML, JavaScript, notebook output, or GitHub.
- Do not commit `runtime_connection.json`, `mcp_client_config.json`, `.env`, model files, voice reference audio, or generated audio.
- The public repository and GitHub Pages website are visible to everyone. Review every file before changing the repository visibility to Public.
- The Worker only exposes the `Female Indonesia F1` voice profile. Add other voices deliberately after checking that you have permission to publish/use their voice references.

## 1. Prepare the Colab backend

1. Open `colab_launcher_public.ipynb` in Google Colab.
2. In Colab Secrets, configure the secrets required by the notebook: `GITHUB_AUTHTOKEN`, `HF_TOKEN`, `NGROK_AUTHTOKEN`, and `NGROK_DOMAIN`. Enable notebook access to each secret.
3. Use a GPU runtime (T4 or better).
4. Run the backend setup and launch cells through the server launch step.
5. Confirm the health check reports that the API is online.
6. The notebook stores runtime credentials in your private Google Drive file:
   `MyDrive/chatterbox-tts-mcp/data/secrets/runtime_connection.json`
7. Open that file privately in Google Drive. Copy `api_url` for `TTS_API_URL` and copy `api_key` for the Cloudflare Worker secret `TTS_API_KEY`. Do not paste the API key into GitHub or this chat.
8. Run the voice registration cell for `Female Indonesia F1` if the profile has not already been registered.

The public notebook copy has all saved cell outputs and widget state removed, and its connection cell never prints the API key or MCP configuration. The public API URL is not an API key, but it should still be updated in the Worker whenever the Colab tunnel URL changes. A configured ngrok reserved domain helps keep the URL stable across Colab restarts.

## 2. Create a Cloudflare Turnstile widget

1. In the Cloudflare dashboard, open Turnstile and create a widget.
2. Add the hostname `rucovancent.github.io` (or your own custom domain if you use one).
3. Copy the **site key** into `config.js` as `TURNSTILE_SITE_KEY`.
4. Keep the **secret key** private; it will be added to the Worker as `TURNSTILE_SECRET_KEY`.

The site key is public by design. The secret key is not.

## 3. Deploy the Cloudflare Worker

Install Node.js, then from this folder run:

```bash
npx wrangler@latest login
npx wrangler@latest deploy
npx wrangler@latest secret put TTS_API_KEY
npx wrangler@latest secret put TURNSTILE_SECRET_KEY
```

When prompted, paste the values from the private Google Drive runtime file and the Turnstile dashboard. Never put these values in a tracked file.

Before deploying, edit `wrangler.toml`:

- `TTS_API_URL`: the `api_url` value from `runtime_connection.json` (without a trailing slash).
- `ALLOWED_ORIGIN`: `https://rucovancent.github.io` for this GitHub Pages project.
- `TURNSTILE_HOSTNAME`: `rucovancent.github.io`.

The rate limit binding is configured for an approximate maximum of 3 generation requests per minute per client IP. This is a basic abuse-control for an anonymous public demo; people sharing one public IP may share the same quota. Cloudflare's rate-limit counters are approximate and apply separately in each Cloudflare location. The Rate Limiting API requires Wrangler 4.36.0 or later.

After deployment, copy the Worker URL, for example `https://voicestudio-tts-gateway.<your-subdomain>.workers.dev`, into `config.js` as `API_BASE_URL`.

## 4. Configure the frontend

Edit `config.js`:

```js
window.VOICESTUDIO_CONFIG = {
  API_BASE_URL: "https://YOUR-DEPLOYED-WORKER.workers.dev",
  TURNSTILE_SITE_KEY: "YOUR_PUBLIC_TURNSTILE_SITE_KEY",
  MAX_CHARS: 2000
};
```

Only the Worker URL and Turnstile site key belong in this file. Do not add any API secret.

## 5. Publish with GitHub Pages

1. Review the repository for credentials, `.env` files, runtime JSON files, voice reference audio, and generated audio. Remove anything private before publishing.
2. Change the repository visibility to Public only after the review is complete.
3. Upload the website files to the repository root: `index.html`, `app.js`, and `config.js`.
4. Open **Settings -> Pages**.
5. Select **Deploy from a branch**, choose branch `main`, folder `/(root)`, then Save.
6. The project website URL will be `https://rucovancent.github.io/voicestudio-ai/`.

The Worker CORS origin must be the origin only (`https://rucovancent.github.io`), not the full project path.

## 6. Test the integration

1. Start the Colab runtime and confirm `/health` is healthy.
2. Open the GitHub Pages website.
3. Confirm the header shows `Backend connected` and the Female Indonesia F1 profile shows `Connected`.
4. Complete Turnstile verification.
5. Enter a short Indonesian sentence and click Generate Speech.
6. Play the WAV preview and test Download WAV.

If the Colab runtime stops, the website stays online but generation will show `Backend unavailable`. Restart the notebook server and update `TTS_API_URL` in the Worker if the tunnel URL changed.

## Notes about controls

- `Expression` maps to the API's `exaggeration` field.
- `cfg_weight` is set to `0.5`, matching the existing notebook test.
- `Preview Playback Speed` changes only browser playback. The downloaded WAV remains at its original generated speed; the existing notebook's `/v1/tts/voice-clone` test does not demonstrate a generation speed parameter.
