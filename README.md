# Harmony Tool 🎵

A browser-based music theory, rhythm, and MIDI sketching instrument built with Tone.js, D3, and Web MIDI.

## 🌟 Key Features

- **3-Zone Instrument Layout**:
  - **Top Bar**: Web MIDI status, Tonic + **7 Greek Modes** (`Ionian`, `Dorian`, `Phrygian`, `Lydian`, `Mixolydian`, `Aeolian`, `Locrian`), BPM, **35-min Session Timer**, Panic (`Esc`), and **MIDI / JSON** export-import.
  - **Center Stage**:
    - **Armonía (Circle of Fifths)**: Interactive chord wheel with A/B section switching (`A`, `B`, `A→B`), per-chord tensions & inversions (`✎`), **Auto Voice-Leading**, and live chord capture (`⏺ Capturar acorde`).
    - **Ritmo (Caja de Ritmos)**: 16-step synthesized drum machine (`Kick`, `Snare`, `Hi-Hat`, `Perc`) + **Acordes** rhythmic track (sustain / staccato) synced with the progression.
    - **Melodía (Tonnetz)**: True continuous-pitch Tonnetz lattice highlighting active progression triads and notes.
    - **Presets & Strudel**: Progression presets and optional Strudel live-coding tab.
  - **Inspector Sidebar**: 4 quick synth sketch presets (*Pad Catedral*, *Pluck Frío*, *Bajo Sub*, *Textura Polvo*), ADSR + Lowpass Filter + **Reverb & Delay**, and chord extension matrix.
  - **Bottom Dock**: Live chord monitor + full-width 3-octave keyboard with octave shift (`Oct -` / `Oct +`).

- **DAW Integration**:
  - **Multi-track MIDI Export (`.mid`)**: Exports Section `A` + `B` chords (using real Drum Machine chord rhythm when active) on Track 1 and GM Drum Map (Channel 10) on Track 2.
  - **Session Persistence**: Auto-saves full state to `localStorage` and supports `.json` export/import.

## 🚀 How to Run
1. Serve the folder over HTTP (e.g. `python -m http.server 8123`).
2. Open `http://localhost:8123` in Chrome or Edge (for Web MIDI support).
3. Connect your MIDI controller and start sketching.
