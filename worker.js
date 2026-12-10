const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Expose-Headers": "X-TTS-Latency-Ms, X-TTS-Voice, X-TTS-Model",
    "Vary": "Origin"
  };
}

function jsonResponse(data, status, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...corsHeaders(env), "Cache-Control": "no-store" }
  });
}

function validOrigin(request, env) {
  return request.headers.get("Origin") === env.ALLOWED_ORIGIN;
}

function apiBase(env) {
  return String(env.TTS_API_URL || "").replace(/\/+$/, "");
}

function checkConfiguration(env) {
  if (!apiBase(env) || !env.TTS_API_KEY || !env.TURNSTILE_SECRET_KEY || !env.ALLOWED_ORIGIN) {
    return "Worker configuration is incomplete.";
  }
  return "";
}

async function getFemaleVoice(env) {
  const response = await fetch(apiBase(env) + "/v1/voices", {
    headers: { "Authorization": "Bearer " + env.TTS_API_KEY },
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Voice catalog request failed.");
  const data = await response.json();
  const voices = Array.isArray(data.voices) ? data.voices : [];
  return voices.find((voice) =>
    String(voice.name || "").trim().toLowerCase() === "female indonesia f1"
  ) || null;
}

async function verifyTurnstile(token, request, env) {
  if (!token) return false;
  const form = new URLSearchParams();
  form.set("secret", env.TURNSTILE_SECRET_KEY);
  form.set("response", token);
  const remoteIp = request.headers.get("CF-Connecting-IP");
  if (remoteIp) form.set("remoteip", remoteIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form
  });
  if (!response.ok) return false;
  const result = await response.json();
  if (!result.success) return false;
  if (env.TURNSTILE_HOSTNAME && result.hostname !== env.TURNSTILE_HOSTNAME) return false;
  if (result.action !== "tts_generate") return false;
  return true;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(env);

    if (!validOrigin(request, env)) {
      return new Response("Origin not allowed", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const configError = checkConfiguration(env);
    if (configError) return jsonResponse({ error: configError }, 503, env);

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/health") {
      try {
        const response = await fetch(apiBase(env) + "/health", { cache: "no-store" });
        if (!response.ok) return jsonResponse({ ok: false, message: "Colab backend is not ready." }, 503, env);
        return jsonResponse({ ok: true, status: "online" }, 200, env);
      } catch (_) {
        return jsonResponse({ ok: false, message: "Colab backend is unreachable." }, 503, env);
      }
    }

    if (request.method === "GET" && url.pathname === "/api/voices") {
      try {
        const voice = await getFemaleVoice(env);
        return jsonResponse({ voices: voice ? [{
          name: voice.name,
          voice_id: voice.voice_id,
          language: voice.language || "id"
        }] : [] }, 200, env);
      } catch (_) {
        return jsonResponse({ error: "Voice catalog is unavailable. Check the Colab runtime." }, 503, env);
      }
    }

    if (request.method === "POST" && url.pathname === "/api/tts/voice-clone") {
      if (env.TTS_RATE_LIMITER) {
        const ip = request.headers.get("CF-Connecting-IP") || "anonymous";
        const limit = await env.TTS_RATE_LIMITER.limit({ key: ip });
        if (!limit.success) return jsonResponse({ error: "Too many requests. Please wait before generating again." }, 429, env);
      }

      const contentLength = Number(request.headers.get("Content-Length") || 0);
      if (contentLength > 25000) return jsonResponse({ error: "Request is too large." }, 413, env);

      let payload;
      try {
        payload = await request.json();
      } catch (_) {
        return jsonResponse({ error: "Invalid JSON request." }, 400, env);
      }

      const text = String(payload.text || "").trim();
      if (!text) return jsonResponse({ error: "Text is required." }, 400, env);
      if (text.length > 2000) return jsonResponse({ error: "Text is limited to 2,000 characters." }, 400, env);

      const verified = await verifyTurnstile(String(payload.turnstileToken || ""), request, env);
      if (!verified) return jsonResponse({ error: "Verification failed. Please complete the challenge again." }, 403, env);

      try {
        const voice = await getFemaleVoice(env);
        if (!voice || !voice.voice_id) {
          return jsonResponse({ error: "Female Indonesia F1 is not registered in the Colab backend." }, 409, env);
        }
        if (payload.voice_id && payload.voice_id !== voice.voice_id) {
          return jsonResponse({ error: "Selected voice is not allowed." }, 400, env);
        }

        const exaggeration = Number(payload.exaggeration ?? 0.55);
        if (!Number.isFinite(exaggeration) || exaggeration < 0 || exaggeration > 1) {
          return jsonResponse({ error: "Expression value must be between 0.00 and 1.00." }, 400, env);
        }

        const upstream = await fetch(apiBase(env) + "/v1/tts/voice-clone", {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + env.TTS_API_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            text,
            voice_id: voice.voice_id,
            language: "id",
            exaggeration,
            cfg_weight: 0.5,
            response_format: "wav"
          })
        });

        if (!upstream.ok) {
          return jsonResponse({ error: "TTS backend returned HTTP " + upstream.status + ". Check the Colab server logs." }, 502, env);
        }

        const headers = {
          ...cors,
          "Content-Type": upstream.headers.get("Content-Type") || "audio/wav",
          "Cache-Control": "no-store",
          "Content-Disposition": "attachment; filename=voicestudio-generated.wav"
        };
        for (const name of ["X-TTS-Latency-Ms", "X-TTS-Voice", "X-TTS-Model"]) {
          const value = upstream.headers.get(name);
          if (value) headers[name] = value;
        }
        return new Response(upstream.body, { status: 200, headers });
      } catch (_) {
        return jsonResponse({ error: "Unable to reach the Colab TTS backend." }, 502, env);
      }
    }

    return jsonResponse({ error: "Not found." }, 404, env);
  }
};
