# Harmony Tool 🎵

A browser-based music theory, rhythm, and MIDI sketching instrument built with Tone.js, D3, and Web MIDI.

## 🌟 Key Features

- **3-Zone Zero-Distraction Instrument Layout**:
  - **Top Bar**: Web MIDI live status, 5-word Session Goal field, Tonic selector (`C`–`B`) + **7 Greek Modes** (`Ionian`, `Dorian`, `Phrygian`, `Lydian`, `Mixolydian`, `Aeolian`, `Locrian`), BPM + **TAP Tempo**, **35-min Routine Timer** (with soft phase chime), **10-step Undo (`Ctrl+Z`)**, Panic (`Esc`), and **MIDI / JSON** export-import.
  - **Center Stage**:
    - **Armonía (Circle of Fifths)**: Interactive chord wheel, 12 chromatic scale degrees (`1` to `12` with `b`/`#` enharmonics), A/B section switching (`A`, `B`, `A→B`), per-chord tensions & inversions (`✎`), **Auto Voice-Leading**, and live MIDI chord capture (`⏺ Capturar acorde` including extensions & inversions).
    - **Ritmo (Caja de Ritmos + Acordes)**: Configurable **8 / 12 / 16 / 24 / 32-step** synthesized drum machine (`Kick`, `Snare`, `Hi-Hat`, `Perc`) + chord brush track (`Acordes`: Sustain / Staccato), per-track Mute (click track name), and progression sync.
    - **Melodía (Tonnetz)**: True continuous-pitch Tonnetz lattice highlighting active progression triads and notes.
    - **Presets & Strudel 1:1**: Atmospheric, modal, and classic progression presets + full **1:1 Strudel sync** (exporting active harmony, rhythm, BPM, waveform, ADSR, filter, and delay).
  - **Inspector Sidebar**: 4 quick synth sketch presets (*Pad Catedral*, *Pluck Frío*, *Bajo Sub*, *Textura Polvo*), expanded Tone.js palette (`Sine`, `Triangle`, `Chorus Triangle`, `Super Saw`, `FM Cristal`, `AM Orgánica`, `Sawtooth`, `Square`, `White/Pink/Brown Noise`), ADSR + Lowpass Filter + **Reverb & Delay**, and chord extension matrix.
  - **Bottom Dock**: Live extended chord & slash-inversion monitor (e.g. `Fm9`, `DbMaj7`, `Fm/Ab`) + full-width 3-octave keyboard (`C3`–`B5` markers, `Oct -`/`Oct +`, and PC keyboard **Active Scale `A–K`**, **Piano**, or **Tonnetz** modes).

- **Keyboard Shortcuts**:
  - `Space`: Play / Stop active loop or drum machine
  - `Ctrl + Z`: Undo last change (up to 10 snapshots, zero DOM bloat)
  - `Esc`: Panic / Silence all voices & stop active loops
  - `A S D F G H J K L`: Play notes locked to active Key & Mode (in *Escala Activa* mode)

- **DAW Integration**:
  - **Multi-track MIDI Export (`.mid`)**: Exports Section `A` + `B` chords (preserving per-slot extensions, inversions, voice-leading, and rhythmic placement) on Track 1, and Section `A` + `B` GM Drum Map (Channel 10) on Track 2.
  - **Session Persistence**: Auto-saves full state to `localStorage` and supports `.json` export/import.

## 🚀 How to Run
1. Serve the folder over HTTP (e.g. `python -m http.server 8123`).
2. Open `http://localhost:8123` in Chrome or Edge (for Web MIDI support).
3. Connect your MIDI controller and start sketching.
