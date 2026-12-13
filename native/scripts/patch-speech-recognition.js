/* Runs after `npm install` (see package.json "postinstall").

   Fixes @capacitor-community/speech-recognition on Android, where tapping the
   mic sometimes switched it off again before the beep. Seen in logcat:
   every start() cancelled AND destroyed the previous SpeechRecognizer and
   created a new one. Destroying unbinds Google's speech service, which then
   sent an error (often an unlisted code, reported as "Didn't understand,
   please try again.") to the NEW request ~40 ms-1 s later, before its mic
   opened. A cancelled session's late "No match" / "Client side error" could
   also land on the new request, even after its mic was open.

   The patch:
   1. Reuse the recognizer instead of destroying it (the service stays bound).
   2. Each start gets its own listener; the previous one is retired ("dead")
      and ignores everything after that. If the previous session was still
      running, it is cancelled and the new one starts 400 ms later, so the
      cancelled session's leftover errors reach the retired listener, not the
      new one. After a finished session the new one starts at once.
   3. Safety net: an error before onReadyForSpeech is ignored. If the mic is
      still not ready 1.5 s later the start is retried ONCE with a fresh
      recognizer; if that also fails, the error is reported.
   Idempotent: safe to run again. */
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "..", "node_modules", "@capacitor-community", "speech-recognition",
  "android", "src", "main", "java", "com", "getcapacitor", "community", "speechrecognition", "SpeechRecognition.java");
const MARK = "/* aventura: speech patch v4 */";

if (!fs.existsSync(FILE)) { console.log("[patch-speech] plugin not installed - skipped"); process.exit(0); }
let src = fs.readFileSync(FILE, "utf8");
if (src.includes(MARK)) { console.log("[patch-speech] already applied"); process.exit(0); }
if (src.includes("/* aventura:")) {
  console.error("[patch-speech] an older patch is applied - reinstall the plugin first:\n" +
    "  rm -rf node_modules/@capacitor-community/speech-recognition && npm install");
  process.exit(1);
}

function rep(from, to) {
  const n = src.split(from).length - 1;
  if (n !== 1) { console.error("[patch-speech] expected 1 match, found " + n + " for:\n" + from); process.exit(1); }
  src = src.replace(from, to);
}
const J = (lines) => lines.map(l => l + "\n").join("");

// Plugin fields.
rep("    private final ReentrantLock lock = new ReentrantLock();\n",
    "    private final ReentrantLock lock = new ReentrantLock();\n" +
    "    private boolean retryNext = false; " + MARK + "\n" +
    "    private SpeechRecognitionListener current = null;\n");

// 1 + 2: start without destroying; retire the previous listener; wait for a busy one.
rep(J([
  "                            if (speechRecognizer != null) {",
  "                                speechRecognizer.cancel();",
  "                                speechRecognizer.destroy();",
  "                                speechRecognizer = null;",
  "                            }",
  "",
  "                            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(bridge.getActivity());",
  "                            SpeechRecognitionListener listener = new SpeechRecognitionListener();",
  "                            listener.setCall(call);",
  "                            listener.setPartialResults(partialResults);",
  "                            speechRecognizer.setRecognitionListener(listener);",
  "                            speechRecognizer.startListening(intent);",
  "                            SpeechRecognition.this.listening(true);",
  "                            if (partialResults) {",
  "                                call.resolve();",
  "                            }",
]), J([
  "                            final boolean isRetry = SpeechRecognition.this.retryNext;",
  "                            SpeechRecognition.this.retryNext = false;",
  "                            final SpeechRecognitionListener prev = SpeechRecognition.this.current;",
  "                            final boolean busy = prev != null && !prev.finished;",
  "                            if (prev != null) prev.retire();",
  "                            if (speechRecognizer != null && (busy || isRetry)) speechRecognizer.cancel();",
  "                            if (speechRecognizer != null && isRetry) {",
  "                                speechRecognizer.destroy();",
  "                                speechRecognizer = null;",
  "                            }",
  "",
  "                            final SpeechRecognitionListener listener = new SpeechRecognitionListener();",
  "                            listener.setCall(call);",
  "                            listener.setPartialResults(partialResults);",
  "                            listener.retried = isRetry;",
  "                            listener.restart = () -> {",
  "                                SpeechRecognition.this.retryNext = true;",
  "                                beginListening(language, maxResults, prompt, partialResults, showPopup, call);",
  "                            };",
  "                            SpeechRecognition.this.current = listener;",
  "                            final Runnable go = () -> {",
  "                                try {",
  "                                    SpeechRecognition.this.lock.lock();",
  "                                    if (listener.dead) return;",
  "                                    if (speechRecognizer == null) {",
  "                                        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(bridge.getActivity());",
  "                                    }",
  "                                    speechRecognizer.setRecognitionListener(listener);",
  "                                    speechRecognizer.startListening(intent);",
  "                                    SpeechRecognition.this.listening(true);",
  "                                    if (partialResults) {",
  "                                        call.resolve();",
  "                                    }",
  "                                } catch (Exception ex) {",
  "                                    call.reject(ex.getMessage());",
  "                                } finally {",
  "                                    SpeechRecognition.this.lock.unlock();",
  "                                }",
  "                            };",
  "                            if (busy) {",
  "                                Logger.info(getLogTag(), \"Previous session still running - starting in 400 ms\");",
  "                                bridge.getWebView().postDelayed(go, 400);",
  "                            } else {",
  "                                go.run();",
  "                            }",
]));

// Listener state.
rep("        private boolean partialResults;\n", J([
  "        private boolean partialResults;",
  "        private boolean ready = false;",
  "        boolean dead = false;",
  "        boolean finished = false;",
  "        private int earlyError = -1;",
  "        boolean retried = false;",
  "        Runnable restart;",
  "",
  "        /* A newer start() replaced this listener: settle its call and go quiet. */",
  "        void retire() {",
  "            if (dead) return;",
  "            dead = true;",
  "            if (!finished && call != null) call.reject(\"Replaced by a new start\");",
  "            finished = true;",
  "        }",
]));

rep("        public void onReadyForSpeech(Bundle params) {}", J([
  "        public void onReadyForSpeech(Bundle params) {",
  "            if (dead) return;",
  "            ready = true;",
  "            Logger.info(getLogTag(), \"Mic ready\");",
  "        }",
]).replace(/\n$/, ""));

// 3: early errors -> wait for the mic, retry once.
rep("        public void onError(int error) {\n", J([
  "        public void onError(int error) {",
  "            if (dead) return;",
  "            if (!ready) {",
  "                final boolean first = earlyError < 0;",
  "                earlyError = error;",
  "                Logger.info(getLogTag(), \"Ignoring error \" + error + \" before the mic was ready\");",
  "                if (first) bridge.getWebView().postDelayed(() -> {",
  "                    if (ready || dead) return;",
  "                    if (!retried && restart != null) {",
  "                        Logger.info(getLogTag(), \"Mic never got ready - starting again\");",
  "                        dead = true;      // quiet, without rejecting: the retry reuses this call",
  "                        finished = true;",
  "                        restart.run();",
  "                    } else {",
  "                        dead = true;",
  "                        finished = true;",
  "                        SpeechRecognition.this.stopListening();",
  "                        if (call != null) call.reject(getErrorText(earlyError));",
  "                    }",
  "                }, 1500);",
  "                return;",
  "            }",
  "            finished = true;",
]));

rep("        public void onResults(Bundle results) {\n", J([
  "        public void onResults(Bundle results) {",
  "            if (dead) return;",
  "            finished = true;",
]));

fs.writeFileSync(FILE, src);
console.log("[patch-speech] applied");
