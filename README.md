# Harmony Tool 🎵

A browser-based music theory experiment and MIDI controller interface designed to help musicians (especially guitarists) explore harmony, chords, and rhythmic sequencing using a visual and interactive approach.

## 🌟 Overview

The Harmony Tool is an educational and creative environment where you can connect your MIDI controller to explore music theory in real-time. Instead of relying solely on traditional keyboard layouts, it provides visual representations of music theory to make learning and experimenting more intuitive.

### Key Features

- **MIDI Integration**: Full support for MIDI controllers to trigger sounds and interact with the interface.
- **Visual Music Theory**:
    - **Circle of Fifths**: Interactive visualization to change keys and explore harmonic relationships.
    - **Interactive Tonnetz**: A grid-based representation of harmonic space.
    - **Chord Detection**: Real-time analysis of notes played via MIDI to identify chords.
- **Rhythm Circle (Circular Sequencer)**: 
    - A visual step-sequencer arranged in a circle.
    - **Chord Progression Integration**: The rhythm is driven by the active chord progression, ensuring that the sequence stays harmonically consistent and provides a solid bass foundation.
- **Dynamic Sound Engine**: A polyphonic synthesizer capable of different waveform types (Sine, Square, Sawtooth, Triangle).

## 🚀 Getting Started

### Prerequisites
- A modern web browser (Chrome, Edge, etc.) with Web MIDI API support.
- A MIDI controller (optional, but recommended).

### How to Run
1. Clone the repository.
2. Open `index.html` in your browser.
3. Connect your MIDI controller.
4. Click the **AUDIO: ON** button to enable the sound engine (required by browser security policies).

## 🛠️ Technical Architecture

The project follows an event-driven architecture using a central **EventBus (`appBus`)** to decouple components:

- **`MidiManager`**: Handles raw MIDI input and emits `noteOn`/`noteOff` events.
- **`MusicTheory`**: Analyzes active notes to detect chords and harmonic modes.
- **`SoundEngine`**: Manages audio synthesis using `Tone.js`.
- **`CircularSequencer`**: Manages the rhythmic loop and maps it to the current progression.
- **`CircleOfFifths` / `ProgressionManager`**: Handle the harmonic context and global key/mode state.

## 🚧 Roadmap & To-Do

### Immediate Improvements
- [ ] **Sound Palette Expansion**: Implement different sound types (Synth, Noise, etc.) beyond basic oscillators.
- [ ] **Component Connectivity**: Fix integration issues between some UI components to ensure a seamless flow of data via the EventBus.
- [ ] **Refine Rhythm Circle**: Enhance the interaction between the piano roll and the rhythmic sequence.

### Future Ideas
- [ ] Support for more complex chord extensions.
- [ ] Export functionality for created progressions and rhythms.
- [ ] More advanced synthesis options (ADSR envelopes, filters).


Credits and inspiration from: https://www.youtube.com/watch?v=Jx0uqsv7ZbQ&t=2696s
