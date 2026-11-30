Synthetic Russian speech fixtures, generated with Piper ru_RU-denis-medium.
16 kHz mono PCM16; ordinary synthesized speech and attenuated copies, not human whisper recordings.
Nine named commands at gains 1, 0.04, 0.008 and 0.002; nine commands with a one-second pause after the name.
Negative cases include ordinary commands without the name, papa-like words, other assistant names, unrelated requests and expired wake phrases. Older voice fixtures remain negative under mandatory wake-word policy.
Run scripts/test-voice.ps1 against the bundled official Vosk model and Windows engine.

r2 adds nine quiet speech samples mixed with deterministic background noise and 24 negated/unrelated request samples.
