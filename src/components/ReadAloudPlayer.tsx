"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatSummaryText, splitIntoSentences } from "@/lib/textUtils";
import type { DetectedLanguage, SummaryResult } from "@/lib/types";
import type { SummaryView } from "./SummaryPanel";

export type ReadSource = "summary" | "full";

interface ReadAloudPlayerProps {
  fullText: string;
  summary: SummaryResult | null;
  summaryView: SummaryView;
  language: DetectedLanguage;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

type PlaybackStatus = "idle" | "playing" | "paused";

function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
  language: DetectedLanguage
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  if (language === "hi") {
    const exactHi = voices.find((v) => v.lang.toLowerCase() === "hi-in");
    if (exactHi) return exactHi;
    const anyHi = voices.find((v) => v.lang.toLowerCase().startsWith("hi"));
    if (anyHi) return anyHi;
  }

  const enIn = voices.find((v) => v.lang.toLowerCase() === "en-in");
  const enUs = voices.find((v) => v.lang.toLowerCase() === "en-us");
  const enGb = voices.find((v) => v.lang.toLowerCase() === "en-gb");
  const anyEn = voices.find((v) => v.lang.toLowerCase().startsWith("en"));

  if (language === "mixed") {
    return (
      voices.find((v) => v.lang.toLowerCase() === "hi-in") ??
      enIn ??
      enUs ??
      anyEn ??
      voices[0]
    );
  }

  return enUs ?? enGb ?? enIn ?? anyEn ?? voices[0];
}

function sortVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const rank = (voice: SpeechSynthesisVoice) => {
    const lang = voice.lang.toLowerCase();
    if (lang.startsWith("hi")) return 0;
    if (lang.startsWith("en")) return 1;
    return 2;
  };

  return [...voices].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

export function ReadAloudPlayer({
  fullText,
  summary,
  summaryView,
  language,
}: ReadAloudPlayerProps) {
  const [supported, setSupported] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>("");
  const [rate, setRate] = useState<number>(1);
  const [source, setSource] = useState<ReadSource>(summary ? "summary" : "full");
  const [status, setStatus] = useState<PlaybackStatus>("idle");
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [playerNotice, setPlayerNotice] = useState<string | null>(null);

  const statusRef = useRef<PlaybackStatus>("idle");
  const indexRef = useRef<number>(0);
  const rateRef = useRef<number>(1);
  const voiceUriRef = useRef<string>("");
  const sentencesRef = useRef<string[]>([]);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const playbackTokenRef = useRef<number>(0);
  const activeSentenceElRef = useRef<HTMLButtonElement | null>(null);

  const effectiveSource: ReadSource =
    source === "summary" && summary ? "summary" : "full";

  const activeText = useMemo(() => {
    if (effectiveSource === "summary" && summary) {
      return formatSummaryText(summary, summaryView);
    }
    return fullText;
  }, [effectiveSource, summary, summaryView, fullText]);

  const sentenceLocale = language === "hi" ? "hi" : "en";
  const sentences = useMemo(
    () => splitIntoSentences(activeText, sentenceLocale),
    [activeText, sentenceLocale]
  );

  // Keep refs synchronized with latest state
  statusRef.current = status;
  rateRef.current = rate;
  voiceUriRef.current = selectedVoiceUri;
  sentencesRef.current = sentences;
  voicesRef.current = voices;

  const hasHindiVoice = useMemo(
    () => voices.some((v) => v.lang.toLowerCase().startsWith("hi")),
    [voices]
  );

  const stopSpeech = useCallback(() => {
    playbackTokenRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    statusRef.current = "idle";
    indexRef.current = 0;
    setStatus("idle");
    setCurrentIndex(-1);
  }, []);

  const speakSentenceAt = useCallback((idx: number) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const list = sentencesRef.current;
    if (idx < 0 || idx >= list.length) {
      playbackTokenRef.current += 1;
      statusRef.current = "idle";
      indexRef.current = 0;
      setStatus("idle");
      setCurrentIndex(-1);
      return;
    }

    const synth = window.speechSynthesis;
    const token = playbackTokenRef.current + 1;
    playbackTokenRef.current = token;

    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(list[idx]);
    const matchedVoice = voicesRef.current.find(
      (v) => v.voiceURI === voiceUriRef.current
    );

    if (matchedVoice) {
      utterance.voice = matchedVoice;
      utterance.lang = matchedVoice.lang;
    } else {
      utterance.lang = sentenceLocale === "hi" ? "hi-IN" : "en-US";
    }

    utterance.rate = rateRef.current;

    utterance.onend = () => {
      if (playbackTokenRef.current !== token) return;
      if (statusRef.current !== "playing") return;
      speakSentenceAt(idx + 1);
    };

    utterance.onerror = (event) => {
      if (playbackTokenRef.current !== token) return;
      // Ignore intentional cancels (e.g. pause, seek, speed change)
      if (event.error === "canceled" || event.error === "interrupted") {
        return;
      }
      setPlayerNotice(
        "Voice playback stopped unexpectedly. Try switching voices or pressing Play again."
      );
      statusRef.current = "idle";
      setStatus("idle");
    };

    indexRef.current = idx;
    setCurrentIndex(idx);
    statusRef.current = "playing";
    setStatus("playing");
    setPlayerNotice(null);

    // Small Chrome/Safari safety: ensure queue isn't stuck paused
    if (synth.paused) {
      synth.resume();
    }
    synth.speak(utterance);
  }, [sentenceLocale]);

  const handlePlay = useCallback(() => {
    if (!supported || sentencesRef.current.length === 0) return;

    if (statusRef.current === "paused") {
      // Resume safely from saved sentence (avoids iOS Safari resume() bugs)
      speakSentenceAt(Math.max(indexRef.current, 0));
      return;
    }

    if (statusRef.current === "idle") {
      speakSentenceAt(indexRef.current >= 0 && indexRef.current < sentencesRef.current.length ? indexRef.current : 0);
    }
  }, [supported, speakSentenceAt]);

  const handlePause = useCallback(() => {
    if (statusRef.current !== "playing") return;
    // Cancel active utterance but remember current sentence index so resume works
    // reliably across desktop Chrome, desktop Safari, and mobile Safari.
    playbackTokenRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    statusRef.current = "paused";
    setStatus("paused");
  }, []);

  const handleTogglePlayPause = useCallback(() => {
    if (statusRef.current === "playing") {
      handlePause();
    } else {
      handlePlay();
    }
  }, [handlePause, handlePlay]);

  const handleSpeedChange = useCallback(
    (nextRate: number) => {
      setRate(nextRate);
      rateRef.current = nextRate;
      if (statusRef.current === "playing") {
        speakSentenceAt(Math.max(indexRef.current, 0));
      }
    },
    [speakSentenceAt]
  );

  const handleVoiceChange = useCallback(
    (nextVoiceUri: string) => {
      setSelectedVoiceUri(nextVoiceUri);
      voiceUriRef.current = nextVoiceUri;
      if (statusRef.current === "playing") {
        speakSentenceAt(Math.max(indexRef.current, 0));
      }
    },
    [speakSentenceAt]
  );

  const handleSourceChange = useCallback(
    (nextSource: ReadSource) => {
      if (nextSource === "summary" && !summary) return;
      stopSpeech();
      setSource(nextSource);
    },
    [stopSpeech, summary]
  );

  // Load voices asynchronously (required by Chrome and Safari)
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }

    const synth = window.speechSynthesis;

    const loadVoices = () => {
      const available = sortVoices(synth.getVoices());
      setVoices(available);
      voicesRef.current = available;

      if (available.length > 0 && !voiceUriRef.current) {
        const preferred = pickPreferredVoice(available, language);
        if (preferred) {
          setSelectedVoiceUri(preferred.voiceURI);
          voiceUriRef.current = preferred.voiceURI;
        }
      }
    };

    loadVoices();
    synth.addEventListener("voiceschanged", loadVoices);

    return () => {
      synth.removeEventListener("voiceschanged", loadVoices);
    };
  }, [language]);

  // Re-pick a better voice when switching to a Hindi/English document while idle
  useEffect(() => {
    if (voices.length === 0 || statusRef.current !== "idle") return;
    const preferred = pickPreferredVoice(voices, language);
    if (preferred) {
      setSelectedVoiceUri(preferred.voiceURI);
      voiceUriRef.current = preferred.voiceURI;
    }
  }, [language, voices]);

  // Stop playback when the selected text itself changes (e.g. toggling TL;DR / Detailed)
  useEffect(() => {
    stopSpeech();
  }, [activeText, stopSpeech]);

  // Cancel speech cleanly when unmounting
  useEffect(() => {
    return () => {
      playbackTokenRef.current += 1;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Keep active sentence scrolled comfortably in view
  useEffect(() => {
    if (currentIndex >= 0 && activeSentenceElRef.current) {
      activeSentenceElRef.current.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [currentIndex]);

  // Keyboard shortcuts: Space (play/pause) & Escape (stop)
  useEffect(() => {
    if (!supported) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInteractive =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        tag === "button" ||
        tag === "a" ||
        target?.isContentEditable;

      if (event.key === "Escape" && statusRef.current !== "idle") {
        event.preventDefault();
        stopSpeech();
        return;
      }

      if (event.code === "Space" && !isInteractive) {
        event.preventDefault();
        handleTogglePlayPause();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [supported, handleTogglePlayPause, stopSpeech]);

  // Default to summary automatically once it finishes loading (only while idle)
  useEffect(() => {
    if (summary && statusRef.current === "idle" && currentIndex === -1) {
      setSource("summary");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  if (!supported) {
    return (
      <section
        aria-labelledby="player-heading"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      >
        <h2 id="player-heading" className="text-base font-semibold text-slate-900">
          Read Aloud
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Your browser doesn&apos;t support built-in speech playback (Web Speech
          API). Please try current Chrome or Safari to listen to this document.
        </p>
      </section>
    );
  }

  const displayIndex = currentIndex >= 0 ? currentIndex : 0;

  return (
    <section
      aria-labelledby="player-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="player-heading"
            className="text-base font-semibold text-slate-900"
          >
            Read Aloud
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Click any sentence to start there · Space to play/pause, Esc to stop
          </p>
        </div>

        <div
          role="group"
          aria-label="Choose text to read aloud"
          className="inline-flex self-start rounded-xl bg-slate-100 p-1 sm:self-auto"
        >
          <button
            type="button"
            disabled={!summary}
            aria-pressed={effectiveSource === "summary"}
            onClick={() => handleSourceChange("summary")}
            className={[
              "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              effectiveSource === "summary"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50",
            ].join(" ")}
          >
            Summary
          </button>
          <button
            type="button"
            aria-pressed={effectiveSource === "full"}
            onClick={() => handleSourceChange("full")}
            className={[
              "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              effectiveSource === "full"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            ].join(" ")}
          >
            Full text
          </button>
        </div>
      </div>

      {/* Controls row */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex items-center gap-2">
          {status === "playing" ? (
            <button
              type="button"
              onClick={handlePause}
              aria-label="Pause reading"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
            >
              <svg
                className="h-4 w-4"
                fill="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
              <span>Pause</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePlay}
              disabled={sentences.length === 0}
              aria-label={status === "paused" ? "Resume reading" : "Play reading"}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg
                className="h-4 w-4"
                fill="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>{status === "paused" ? "Resume" : "Play"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={stopSpeech}
            disabled={status === "idle"}
            aria-label="Stop reading"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              className="h-3.5 w-3.5"
              fill="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <rect x="5" y="5" width="14" height="14" rx="1.5" />
            </svg>
            <span>Stop</span>
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span className="shrink-0">Speed</span>
            <select
              aria-label="Playback speed"
              value={rate}
              onChange={(event) => handleSpeedChange(Number(event.target.value))}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800"
            >
              {SPEED_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}x
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-700">
            <span className="shrink-0">Voice</span>
            <select
              aria-label="Voice selection"
              value={selectedVoiceUri}
              onChange={(event) => handleVoiceChange(event.target.value)}
              disabled={voices.length === 0}
              className="min-h-10 w-full max-w-64 truncate rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 disabled:opacity-60"
            >
              {voices.length === 0 ? (
                <option value="">Default browser voice</option>
              ) : (
                voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
      </div>

      {language === "hi" && voices.length > 0 && !hasHindiVoice && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
        >
          No Hindi (hi-IN) voice is installed on this browser/device yet.
          Playback will use your default voice—install a Hindi system voice or
          switch to Chrome for best pronunciation.
        </div>
      )}

      {playerNotice && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
        >
          {playerNotice}
        </div>
      )}

      {/* Sentence-level reader with live highlight */}
      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
          <span role="status" aria-live="polite">
            {status === "playing"
              ? `Reading sentence ${displayIndex + 1} of ${sentences.length}`
              : status === "paused"
                ? `Paused at sentence ${displayIndex + 1} of ${sentences.length}`
                : `${sentences.length} ${sentences.length === 1 ? "sentence" : "sentences"} ready (${effectiveSource === "summary" ? (summaryView === "tldr" ? "TL;DR" : "Detailed summary") : "Full text"})`}
          </span>
        </div>

        <div
          className="max-h-72 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 sm:text-[15px]"
          aria-label="Document sentences"
        >
          {sentences.length === 0 ? (
            <p className="text-slate-500">No readable sentences available.</p>
          ) : (
            <p className="space-x-1">
              {sentences.map((sentence, idx) => {
                const isActive = idx === currentIndex;
                return (
                  <button
                    key={`${effectiveSource}-${idx}-${sentence.slice(0, 12)}`}
                    ref={isActive ? activeSentenceElRef : null}
                    type="button"
                    onClick={() => speakSentenceAt(idx)}
                    aria-current={isActive ? "true" : undefined}
                    className={[
                      "inline rounded px-1 py-0.5 text-left transition-colors",
                      isActive
                        ? "bg-amber-200/90 font-medium text-slate-950"
                        : "hover:bg-indigo-100/70",
                    ].join(" ")}
                  >
                    {sentence}
                  </button>
                );
              })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
