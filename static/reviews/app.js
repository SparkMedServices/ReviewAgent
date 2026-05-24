(function () {
  const form = document.querySelector("#review-form");
  const businessTypeInput = document.querySelector("#business-type");
  const starRatingInput = document.querySelector("#star-rating");
  const stars = Array.from(document.querySelectorAll(".star"));
  const notesInput = document.querySelector("#raw-keywords");
  const speakButton = document.querySelector("#speak-button");
  const generateButton = document.querySelector("#generate-button");
  const output = document.querySelector("#review-output");
  const status = document.querySelector("#status");
  const statusBadge = document.querySelector("#status-badge");
  const goBackButton = document.querySelector("#go-back-button");
  const copyButton = document.querySelector("#copy-button");
  const shareButton = document.querySelector("#share-button");

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let recording = false;

  setRating(Number(starRatingInput.value));

  stars.forEach((star) => {
    star.addEventListener("click", () => setRating(Number(star.dataset.rating)));
    star.addEventListener("keydown", (event) => {
      const current = Number(starRatingInput.value);
      if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        event.preventDefault();
        setRating(Math.min(5, current + 1));
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        event.preventDefault();
        setRating(Math.max(1, current - 1));
      }
    });
  });

  if (!SpeechRecognition) {
    speakButton.disabled = true;
    speakButton.textContent = "No Speech";
  } else {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.addEventListener("result", (event) => {
      const phrases = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          phrases.push(result[0].transcript);
        }
      }
      if (phrases.length) {
        appendDictation(phrases.join(" "));
      }
    });

    recognition.addEventListener("end", () => {
      if (recording) {
        recognition.start();
      }
    });

    recognition.addEventListener("error", (event) => {
      stopRecording();
      status.textContent = event.error === "not-allowed"
        ? "Microphone access was blocked."
        : "Speech recognition stopped. Try again when you're ready.";
    });
  }

  speakButton.addEventListener("click", () => {
    if (!recognition) {
      return;
    }
    if (recording) {
      stopRecording();
    } else {
      startRecording();
    }
  });

  goBackButton.addEventListener("click", () => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = "/";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await generateReview();
  });

  copyButton.addEventListener("click", async () => {
    const text = output.textContent.trim();
    if (!text) {
      return;
    }
    await navigator.clipboard.writeText(text);
    status.textContent = "Copied to clipboard.";
    setStatusBadge("Copied");
  });

  shareButton.addEventListener("click", async () => {
    const text = output.textContent.trim();
    if (!text) {
      return;
    }
    if (navigator.share) {
      await navigator.share({ title: "Generated Review", text });
      status.textContent = "Share sheet opened.";
      setStatusBadge("Shared");
    } else {
      await navigator.clipboard.writeText(text);
      status.textContent = "Sharing is not available here, so the review was copied.";
      setStatusBadge("Copied");
    }
  });

  function setRating(rating) {
    starRatingInput.value = String(rating);
    stars.forEach((star) => {
      const active = Number(star.dataset.rating) <= rating;
      star.classList.toggle("is-active", active);
      star.setAttribute("aria-checked", Number(star.dataset.rating) === rating ? "true" : "false");
      star.tabIndex = Number(star.dataset.rating) === rating ? 0 : -1;
    });
  }

  function startRecording() {
    recording = true;
    speakButton.classList.add("is-recording");
    speakButton.textContent = "Stop";
    speakButton.setAttribute("aria-pressed", "true");
    status.textContent = "Listening...";
    setStatusBadge("Listening");
    recognition.start();
  }

  function stopRecording() {
    recording = false;
    speakButton.classList.remove("is-recording");
    speakButton.textContent = "Speak";
    speakButton.setAttribute("aria-pressed", "false");
    status.textContent = "Ready";
    setStatusBadge("Ready");
    if (recognition) {
      recognition.stop();
    }
  }

  function appendDictation(transcript) {
    const cleaned = transcript.trim().replace(/\s+/g, " ");
    if (!cleaned) {
      return;
    }
    const current = notesInput.value.trim();
    notesInput.value = current ? `${current}, ${cleaned}` : cleaned;
    notesInput.dispatchEvent(new Event("input", { bubbles: true }));
  }

  async function generateReview() {
    stopRecording();
    output.textContent = "";
    status.textContent = "Generating...";
    setStatusBadge("Generating");
    generateButton.disabled = true;
    copyButton.disabled = true;
    shareButton.disabled = true;

    try {
      const response = await fetch("/api/generate-review-stream/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": getCookie("csrftoken"),
        },
        body: JSON.stringify({
          business_type: businessTypeInput.value.trim(),
          star_rating: Number(starRatingInput.value),
          raw_keywords: notesInput.value.trim(),
        }),
      });

      if (!response.ok || !response.body) {
        const message = await response.text();
        throw new Error(message || "The review could not be generated.");
      }

      const decoder = new TextDecoder();
      const reader = response.body.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        output.textContent += decoder.decode(value, { stream: true });
        output.scrollTop = output.scrollHeight;
      }

      output.textContent += decoder.decode();
      status.textContent = output.textContent.trim() ? "Complete" : "No review text was returned.";
      setStatusBadge(output.textContent.trim() ? "Complete" : "Ready");
      copyButton.disabled = !output.textContent.trim();
      shareButton.disabled = !output.textContent.trim();
    } catch (error) {
      status.textContent = error.message;
      setStatusBadge("Needs attention");
    } finally {
      generateButton.disabled = false;
    }
  }

  function setStatusBadge(text) {
    statusBadge.textContent = text;
  }

  function getCookie(name) {
    const cookies = document.cookie ? document.cookie.split(";") : [];
    for (const cookie of cookies) {
      const [key, ...valueParts] = cookie.trim().split("=");
      if (key === name) {
        return decodeURIComponent(valueParts.join("="));
      }
    }
    return "";
  }
})();
