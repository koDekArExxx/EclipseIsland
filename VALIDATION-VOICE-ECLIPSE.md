# Voice session fix r3

Application 1.0.9. Runtime marker 1.0.9-voice-eclipse-r3. Native helper 0.11.8.

Reproduced root cause: Vosk 0.3.45 recognizer_reset preserves cumulative word timestamps. The application incorrectly treated the wake-word end timestamp as an offset inside the current phrase. After unrelated speech, even an exact, confidence-1.0 recognized phrase was rejected as a bad wake word (or cropped past its audio).

The loaded model is retained. A completed utterance now replaces only its decoder, guaranteeing zero-based timestamps without accumulated rounding offsets. A wake-only endpoint keeps the current decoder until the command finishes, preserving the next word's lookahead audio.

Regression evidence:
- Before fix, one persistent production recognizer failed on the first named command after four unrelated utterances: 25.0 seconds of input, reason=wake.
- After fix, the same persistent process accepted 46 named commands over 314.3 seconds of input, including normal/quiet speech, unrelated phrases, nine pauses after the name and expired wake phrases. No new VoiceRecognizer instance was created between samples.
- Existing production decoder fixtures: 54/54 positive synthetic samples, 108 negative samples without false actions.
- 46 native checks and three Node routing checks passed. Updated JavaScript syntax checked.
- Windows x64 helper rebuilt from included sources using SDK 10.0.100 compiler and unchanged Windows SDK/WinRT dependencies; existing apphost/runtime retained and changed file hashes updated.

Run scripts/test-voice.ps1 on Windows to repeat native, fixture and continuous-session tests. Complete current application sources were not attached, so the full application suite was not run. Audio checks use synthetic speech and attenuated/noisy copies; a live Windows microphone remains a manual check.
