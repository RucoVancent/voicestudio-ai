(() => {
  "use strict";

  const config = window.VOICESTUDIO_CONFIG || {};
  const apiBase = String(config.API_BASE_URL || "").replace(/\/+$/, "");
  const siteKey = String(config.TURNSTILE_SITE_KEY || "");
  const maxChars = Number(config.MAX_CHARS || 2000);

  const textInput = document.getElementById("textInput");
  const count = document.getElementById("count");
  const speed = document.getElementById("speed");
  const speedValue = document.getElementById("speedValue");
  const expression = document.getElementById("expression");
  const expressionValue = document.getElementById("expressionValue");
  const generateButton = document.getElementById("generateButton");
  const backendStatus = document.getElementById("backendStatus");
  const statusMessage = document.getElementById("statusMessage");
  const femaleVoiceStatus = document.getElementById("femaleVoiceStatus");
  const femaleVoiceSelected = document.getElementById("femaleVoiceSelected");
  const outputCard = document.getElementById("outputCard");
  const audioPlayer = document.getElementById("audioPlayer");
  const downloadLink = document.getElementById("downloadLink");
  const audioMeta = document.getElementById("audioMeta");
  const turnstileNote = document.getElementById("turnstileNote");

  let backendReady = false;
  let voiceId = "";
  let turnstileToken = "";
  let turnstileWidgetId = null;
  let generating = false;
  let audioObjectUrl = "";

  function isConfigured() {
    return apiBase.startsWith("https://") && !apiBase.includes("YOUR-WORKER") &&
      siteKey.length > 10 && !siteKey.includes("PASTE_");
  }

  function showMessage(message, type) {
    statusMessage.textContent = message;
    statusMessage.className = "message show" + (type ? " " + type : "");
  }

  function clearMessage() {
    statusMessage.textContent = "";
    statusMessage.className = "message";
  }

  function updateButton() {
    const ready = isConfigured() && backendReady && Boolean(voiceId) && Boolean(turnstileToken) && !generating;
    generateButton.disabled = !ready;
    if (generating) {
      generateButton.textContent = "Generating audio...";
    } else if (!isConfigured()) {
      generateButton.textContent = "Complete setup in config.js";
    } else if (!backendReady) {
      generateButton.textContent = "Backend not connected";
    } else if (!voiceId) {
      generateButton.textContent = "Female F1 voice is not ready";
    } else if (!turnstileToken) {
      generateButton.textContent = "Complete verification to generate";
    } else {
      generateButton.textContent = "Generate Speech";
    }
  }

  function setBackendStatus(text, state) {
    backendStatus.textContent = text;
    backendStatus.className = "status" + (state ? " " + state : "");
  }

  function updateCount() {
    count.textContent = textInput.value.length.toLocaleString("id-ID");
    textInput.maxLength = maxChars;
    updateButton();
  }

  async function checkBackend() {
    if (!isConfigured()) {
      setBackendStatus("Setup required", "offline");
      femaleVoiceStatus.textContent = "Complete config.js setup first";
      turnstileNote.textContent = "Set the Worker URL and Turnstile site key in config.js.";
      updateButton();
      return;
    }

    try {
      const response = await fetch(apiBase + "/api/health", { cache: "no-store" });
      if (!response.ok) throw new Error("Backend returned HTTP " + response.status);
      const data = await response.json();
      if (!data.ok) throw new Error(data.message || "Backend is not ready");
      backendReady = true;
      setBackendStatus("Backend connected", "online");
      await loadVoices();
    } catch (error) {
      backendReady = false;
      setBackendStatus("Backend unavailable", "offline");
      femaleVoiceStatus.textContent = "Waiting for Colab runtime";
      showMessage("Backend belum tersedia. Pastikan Google Colab runtime aktif dan API tunnel berjalan.", "error");
    }
    updateButton();
  }

  async function loadVoices() {
    try {
      const response = await fetch(apiBase + "/api/voices", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load voice list");
      const female = (data.voices || []).find((voice) =>
        String(voice.name || "").toLowerCase() === "female indonesia f1"
      );
      if (!female || !female.voice_id) {
        voiceId = "";
        femaleVoiceStatus.textContent = "Belum terdaftar di backend";
        femaleVoiceSelected.textContent = "!";
        return;
      }
      voiceId = female.voice_id;
      femaleVoiceStatus.textContent = "Indonesian - Connected";
      femaleVoiceSelected.textContent = "Selected";
    } catch (error) {
      voiceId = "";
      femaleVoiceStatus.textContent = "Voice profile unavailable";
      femaleVoiceSelected.textContent = "!";
    }
    updateButton();
  }

  function setGenerating(value) {
    generating = value;
    updateButton();
  }

  async function generateAudio() {
    clearMessage();
    const text = textInput.value.trim();
    if (!text) {
      showMessage("Masukkan teks terlebih dahulu.", "error");
      return;
    }
    if (text.length > maxChars) {
      showMessage("Teks melebihi batas " + maxChars + " karakter.", "error");
      return;
    }
    if (!turnstileToken) {
      showMessage("Selesaikan verifikasi terlebih dahulu.", "error");
      return;
    }

    setGenerating(true);
    generateButton.textContent = "Generating audio...";
    try {
      const response = await fetch(apiBase + "/api/tts/voice-clone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice_id: voiceId,
          language: "id",
          exaggeration: Number(expression.value),
          cfg_weight: 0.5,
          response_format: "wav",
          turnstileToken
        })
      });

      if (!response.ok) {
        let detail = "TTS generation failed (HTTP " + response.status + ")";
        try {
          const errorData = await response.json();
          detail = errorData.error || errorData.detail || detail;
        } catch (_) { /* Keep generic error text. */ }
        throw new Error(detail);
      }

      const blob = await response.blob();
      if (!blob.size) throw new Error("Backend returned an empty audio file.");
      if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
      audioObjectUrl = URL.createObjectURL(blob);
      audioPlayer.src = audioObjectUrl;
      audioPlayer.playbackRate = Number(speed.value);
      downloadLink.href = audioObjectUrl;
      outputCard.hidden = false;
      audioMeta.textContent = "Voice: Female Indonesia F1 | Format: WAV | Playback speed only changes this preview.";
      showMessage("Audio berhasil dibuat. Kamu bisa memutar preview atau mengunduh file WAV.", "success");
    } catch (error) {
      showMessage(error.message || "Terjadi kesalahan saat membuat audio.", "error");
    } finally {
      turnstileToken = "";
      if (window.turnstile && turnstileWidgetId !== null) {
        window.turnstile.reset(turnstileWidgetId);
      }
      setGenerating(false);
    }
  }

  textInput.addEventListener("input", updateCount);
  speed.addEventListener("input", () => {
    speedValue.textContent = Number(speed.value).toFixed(2) + "x";
    audioPlayer.playbackRate = Number(speed.value);
  });
  expression.addEventListener("input", () => {
    expressionValue.textContent = Number(expression.value).toFixed(2);
  });
  generateButton.addEventListener("click", generateAudio);

  window.onTurnstileLoad = function onTurnstileLoad() {
    if (!isConfigured() || !window.turnstile) return;
    try {
      turnstileWidgetId = window.turnstile.render("#turnstile-container", {
        sitekey: siteKey,
        action: "tts_generate",
        callback: (token) => {
          turnstileToken = token;
          updateButton();
        },
        "expired-callback": () => {
          turnstileToken = "";
          updateButton();
        },
        "error-callback": () => {
          turnstileToken = "";
          turnstileNote.textContent = "Verification failed. Refresh the page and try again.";
          updateButton();
        }
      });
      turnstileNote.textContent = "Complete the Cloudflare verification to enable generation.";
    } catch (error) {
      turnstileNote.textContent = "Turnstile could not be initialized. Check the site key in config.js.";
    }
    updateButton();
  };

  updateCount();
  updateButton();
  checkBackend();
})();
