/* Runs after `npm install` (see package.json "postinstall").

   Fixes @capacitor-community/speech-recognition on Android: every start()
   destroys the previous SpeechRecognizer and creates a new one. Google's
   speech service then sends a stale "Didn't understand" (ERROR_NO_MATCH) or
   "Client side error" (ERROR_CLIENT) to the NEW listener before its mic has
   even opened. The plugin rejects the call, the app turns the mic off and
   shows "Try again" - and the beep/mic opening comes a moment later.

   The patch: the listener remembers whether onReadyForSpeech has fired, and
   ignores those two errors until it has. Real errors (network, audio,
   permissions, busy, timeouts) still go through, and both errors still count
   once the mic is ready. Idempotent: safe to run again. */
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "..", "node_modules", "@capacitor-community", "speech-recognition",
  "android", "src", "main", "java", "com", "getcapacitor", "community", "speechrecognition", "SpeechRecognition.java");
const MARK = "/* aventura: ignore stale errors */";

if (!fs.existsSync(FILE)) { console.log("[patch-speech] plugin not installed - skipped"); process.exit(0); }
let src = fs.readFileSync(FILE, "utf8");
if (src.includes(MARK)) { console.log("[patch-speech] already applied"); process.exit(0); }

function rep(from, to) {
  const n = src.split(from).length - 1;
  if (n !== 1) { console.error("[patch-speech] expected 1 match, found " + n + " for:\n" + from); process.exit(1); }
  src = src.replace(from, to);
}

rep("        private boolean partialResults;\n",
    "        private boolean partialResults;\n" +
    "        private boolean ready = false; " + MARK + "\n");

rep("        public void onReadyForSpeech(Bundle params) {}",
    "        public void onReadyForSpeech(Bundle params) {\n" +
    "            ready = true;\n" +
    "        }");

rep("        public void onError(int error) {\n",
    "        public void onError(int error) {\n" +
    "            if (!ready && (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_CLIENT)) {\n" +
    "                Logger.info(getLogTag(), \"Ignoring stale error \" + error + \" before the mic was ready\");\n" +
    "                return;\n" +
    "            }\n");

fs.writeFileSync(FILE, src);
console.log("[patch-speech] applied");
