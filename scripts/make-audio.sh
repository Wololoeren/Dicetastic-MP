#!/bin/sh
# Shrinks the chosen instrumentals for the web and evens out their loudness. Run from the repo root; needs ffmpeg.
SRC="../Dicetastic instruments"
one() { ffmpeg -v error -y -i "$SRC/$1.mp3" -map 0:a -map_metadata -1 -af "loudnorm=I=-20:TP=-2:LRA=9,afade=t=in:d=1" -ar 44100 -b:a 96k "public/music/$2.mp3"; }
one "The Joker" title &
one "The Cook" lobby &
one "The Demon Hunter" battle1 &
one "The Devil" battle2 &
one "The Necromancer" showdown &
wait
