#!/bin/sh
# Announcer lines from the sibling VoiceTool repo. Usage, from the repo root: sh scripts/make-voice.sh RAW_DIR
mkdir -p "$1" public/voice
../VoiceTool/.venv/Scripts/voicetool --library ../VoiceTool/voices batch scripts/voice.csv -o "$1" --skip-existing --check --report "$1/check.csv"
for f in "$1"/*.wav; do ffmpeg -v error -y -i "$f" -af "aecho=0.8:0.7:45:0.18,loudnorm=I=-17:TP=-1.5" -ar 44100 -ac 1 -b:a 80k "public/voice/$(basename "$f" .wav).mp3"; done
