# Voice decoder fixtures

Generated Russian command samples, PCM16 LE mono 16 kHz. Nine commands at 100%, 4%, 0.8% and 0.2% amplitude, plus three unrelated phrases and five noise samples (silence, white noise, hum, clicks, faint noise burst). Silence surrounds each utterance so the production gate and endpoint handling are exercised.

Generated for these tests with Piper (https://github.com/OHF-Voice/piper1-gpl), the public ru_RU-denis-medium voice (https://huggingface.co/rhasspy/piper-voices/tree/main/ru/ru_RU/denis/medium). No user microphone recording or third-party song is included. The TTS engine and model are not distributed in this project. Test fixtures are excluded from the installed application by its existing files selection.

Run `scripts/test-voice.ps1` on Windows with .NET 10 SDK after `npm run fetch:voice`. The real C# decoder checks all 56 samples against the official bundled Vosk model. These synthetic samples do not replace tests of human voices or noisy microphones.

Additional negative samples: папа, папу, пара, остров папа at three input levels. Continue/resume is a ninth independent command; pause is no longer a toggle.
