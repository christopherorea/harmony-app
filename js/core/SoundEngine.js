class SoundEngine {
    constructor(bus) {
        this.bus = bus;
        this.audioStarted = false;
        this.muted = false;
        this.synthType = 'rhodes';
        this.bassMode = 'sustain'; // 'sustain' | 'pulse' | 'off'
        this.params = {
            attack: 0.02,
            decay: 0.25,
            sustain: 0.45,
            release: 1.1,
            filterCutoff: 3600,
            filterQ: 1,
            reverb: 0.28,
            delay: 0.14
        };

        // Cadena maestra: Bus Instrumentos -> Filtro -> Delay -> Reverb -> Limitador -> Destino
        this.limiter = new Tone.Limiter(-1).toDestination();
        this.reverbNode = new Tone.Reverb({
            decay: 3.8,
            preDelay: 0.02,
            wet: this.params.reverb
        }).connect(this.limiter);
        this.delayNode = new Tone.FeedbackDelay({
            delayTime: '8n.',
            feedback: 0.32,
            wet: this.params.delay
        }).connect(this.reverbNode);
        this.filter = new Tone.Filter({
            frequency: this.params.filterCutoff,
            type: 'lowpass',
            Q: this.params.filterQ
        }).connect(this.delayNode);

        // Capa de Bajo dedicada (limpia en graves, fuera del reverb/delay para pegada)
        this.bassFilter = new Tone.Filter({ frequency: 420, type: 'lowpass', Q: 1.2 }).connect(this.limiter);
        this.bassSynth = new Tone.MonoSynth({
            volume: -7,
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.01, decay: 0.2, sustain: 0.65, release: 0.25 },
            filterEnvelope: { attack: 0.01, decay: 0.15, sustain: 0.3, release: 0.2, baseFrequency: 110, octaves: 2 }
        }).connect(this.bassFilter);

        // Capa de Melodía / Lead dedicada (para que el SMK25 y MelodyLooper corten claro sobre los acordes)
        this.leadSynth = new Tone.PolySynth(Tone.Synth, { maxPolyphony: 8 }).connect(this.delayNode);
        this.leadSynth.set({
            volume: -9,
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.01, decay: 0.18, sustain: 0.35, release: 0.45 }
        });

        this.pianoSampler = null;
        this.pianoLoaded = false;

        this.synth = null;
        this.activeMidiNotes = new Map();
        this.activeBassMidi = null;
        this.activeLeadNotes = new Map();
        this.pendingNoteOffs = new Set();
        this.startPromise = null;
        this.maxVoices = 16;

        this.createSynth(this.synthType);
        this.attachEvents();
        this.initDOM();
    }

    isNoiseType(type) {
        return type === 'noise' || type === 'white' || type === 'pink' || type === 'brown';
    }

    isSpecialVoiceType(type) {
        return type === 'fm' || type === 'am' || type === 'rhodes' || type === 'piano';
    }

    ensurePianoSampler() {
        if (this.pianoSampler) return this.pianoSampler;
        this.pianoSampler = new Tone.Sampler({
            urls: {
                C3: 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3', A3: 'A3.mp3',
                C4: 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3', A4: 'A4.mp3',
                C5: 'C5.mp3', 'D#5': 'Ds5.mp3'
            },
            release: 1.2,
            baseUrl: 'https://tonejs.github.io/audio/salamander/',
            onload: () => {
                this.pianoLoaded = true;
            }
        }).connect(this.filter);
        this.pianoSampler.volume.value = -6;
        return this.pianoSampler;
    }

    releaseAllVoices() {
        if (this.synth) {
            try {
                if (typeof this.synth.releaseAll === 'function') {
                    this.synth.releaseAll();
                } else if (!this.isNoiseType(this.synthType)) {
                    // Sampler
                } else {
                    this.synth.triggerRelease(Tone.now() + 0.01);
                }
            } catch (e) { }
        }
        try { this.bassSynth?.triggerRelease(Tone.now() + 0.01); } catch (e) { }
        try { this.leadSynth?.releaseAll(); } catch (e) { }
    }

    createSynth(type) {
        if (this.synth && this.synth !== this.pianoSampler) {
            this.releaseAllVoices();
            try { this.synth.dispose(); } catch (e) { }
        }
        this.activeMidiNotes.clear();
        this.synthType = type || 'rhodes';

        const envConfig = {
            attack: this.params.attack,
            decay: this.params.decay,
            sustain: this.params.sustain,
            release: this.params.release
        };

        if (this.synthType === 'piano') {
            this.synth = this.ensurePianoSampler();
            this.synth.release = this.params.release;
        } else if (this.synthType === 'rhodes') {
            this.synth = new Tone.PolySynth(Tone.FMSynth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -10,
                harmonicity: 1,
                modulationIndex: 1.8,
                oscillator: { type: 'sine' },
                modulation: { type: 'sine' },
                envelope: { attack: Math.max(0.008, this.params.attack), decay: 0.45, sustain: 0.35, release: this.params.release },
                modulationEnvelope: { attack: 0.005, decay: 0.25, sustain: 0.1, release: 0.4 }
            });
        } else if (this.isNoiseType(this.synthType)) {
            const noiseType = this.synthType === 'noise' ? 'white' : this.synthType;
            this.synth = new Tone.NoiseSynth({
                volume: -14,
                noise: { type: noiseType },
                envelope: envConfig
            }).connect(this.filter);
        } else if (this.synthType === 'fm') {
            this.synth = new Tone.PolySynth(Tone.FMSynth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -11,
                harmonicity: 2,
                modulationIndex: 3.5,
                oscillator: { type: 'sine' },
                modulation: { type: 'triangle' },
                envelope: envConfig
            });
        } else if (this.synthType === 'am') {
            this.synth = new Tone.PolySynth(Tone.AMSynth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -10,
                harmonicity: 1.5,
                oscillator: { type: 'triangle' },
                modulation: { type: 'sine' },
                envelope: envConfig
            });
        } else {
            this.synth = new Tone.PolySynth(Tone.Synth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -10,
                oscillator: { type: this.synthType },
                envelope: envConfig
            });
        }
    }

    applyParams(partial = {}) {
        Object.assign(this.params, partial);

        if (this.synth) {
            if (this.synthType === 'piano') {
                this.synth.release = this.params.release;
            } else {
                this.synth.set({
                    envelope: {
                        attack: this.params.attack,
                        decay: this.params.decay,
                        sustain: this.params.sustain,
                        release: this.params.release
                    }
                });
            }
        }

        if (this.filter) {
            this.filter.frequency.value = this.params.filterCutoff;
            this.filter.Q.value = this.params.filterQ;
        }
        if (this.reverbNode) {
            this.reverbNode.wet.value = Math.max(0, Math.min(0.9, this.params.reverb ?? 0));
        }
        if (this.delayNode) {
            this.delayNode.wet.value = Math.max(0, Math.min(0.75, this.params.delay ?? 0));
        }
    }

    getState() {
        return {
            type: this.synthType,
            bassMode: this.bassMode,
            ...this.params
        };
    }

    syncDOMControls() {
        const selectSynthType = document.getElementById('select-synth-type');
        if (selectSynthType) selectSynthType.value = this.synthType;
        const selectBassMode = document.getElementById('select-bass-mode');
        if (selectBassMode) selectBassMode.value = this.bassMode;

        const bindings = [
            ['synth-attack', 'synth-attack-val', this.params.attack, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-decay', 'synth-decay-val', this.params.decay, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-sustain', 'synth-sustain-val', this.params.sustain, (v) => Number(v).toFixed(2)],
            ['synth-release', 'synth-release-val', this.params.release, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-cutoff', 'synth-cutoff-val', this.params.filterCutoff, (v) => `${Math.round(v)} Hz`],
            ['synth-q', 'synth-q-val', this.params.filterQ, (v) => Number(v).toFixed(1)],
            ['synth-reverb', 'synth-reverb-val', this.params.reverb, (v) => `${Math.round(v * 100)}%`],
            ['synth-delay', 'synth-delay-val', this.params.delay, (v) => `${Math.round(v * 100)}%`]
        ];

        bindings.forEach(([inputId, valId, value, fmt]) => {
            const input = document.getElementById(inputId);
            const label = document.getElementById(valId);
            if (input) input.value = value;
            if (label) label.textContent = fmt(value);
        });
    }

    initDOM() {
        document.getElementById('select-synth-type')?.addEventListener('change', (e) => {
            this.bus.emit('synthTypeChanged', e.target.value);
        });

        document.getElementById('select-bass-mode')?.addEventListener('change', (e) => {
            this.bassMode = e.target.value;
            if (this.bassMode === 'off') {
                try { this.bassSynth?.triggerRelease(Tone.now() + 0.01); } catch (err) { }
            }
            this.bus.emit('synthParamsChanged', { bassMode: this.bassMode });
        });

        const sliderMap = [
            ['synth-attack', 'attack', (v) => `${Number(v).toFixed(2)}s`, 'synth-attack-val'],
            ['synth-decay', 'decay', (v) => `${Number(v).toFixed(2)}s`, 'synth-decay-val'],
            ['synth-sustain', 'sustain', (v) => Number(v).toFixed(2), 'synth-sustain-val'],
            ['synth-release', 'release', (v) => `${Number(v).toFixed(2)}s`, 'synth-release-val'],
            ['synth-cutoff', 'filterCutoff', (v) => `${Math.round(v)} Hz`, 'synth-cutoff-val'],
            ['synth-q', 'filterQ', (v) => Number(v).toFixed(1), 'synth-q-val'],
            ['synth-reverb', 'reverb', (v) => `${Math.round(v * 100)}%`, 'synth-reverb-val'],
            ['synth-delay', 'delay', (v) => `${Math.round(v * 100)}%`, 'synth-delay-val']
        ];

        sliderMap.forEach(([id, paramKey, fmt, labelId]) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                const label = document.getElementById(labelId);
                if (label) label.textContent = fmt(val);
                this.bus.emit('synthParamsChanged', { [paramKey]: val });
            });
        });

        document.getElementById('btn-panic')?.addEventListener('click', () => this.bus.emit('panic'));

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.bus.emit('panic');
        });

        const btnToggleAudio = document.getElementById('btn-toggle-audio');
        if (btnToggleAudio) {
            btnToggleAudio.addEventListener('click', async () => {
                this.muted = !this.muted;
                Tone.Destination.mute = this.muted;
                this.bus.emit('audioMuted', this.muted);
                this.releaseAllVoices();

                if (this.muted) {
                    btnToggleAudio.textContent = "AUDIO: OFF";
                    btnToggleAudio.style.background = "#555";
                    btnToggleAudio.style.borderColor = "#444";
                } else {
                    btnToggleAudio.textContent = "AUDIO: ON";
                    btnToggleAudio.style.background = "#254099";
                    btnToggleAudio.style.borderColor = "#3a5cce";
                    if (Tone.context.state !== 'running') {
                        await Tone.start();
                        this.audioStarted = true;
                    }
                    const currentType = document.getElementById('select-synth-type')?.value || this.synthType;
                    this.createSynth(currentType);
                }
            });
        }
    }

    async ensureAudioStarted() {
        if (this.audioStarted) return true;
        if (!this.startPromise) {
            this.startPromise = Tone.start().then(() => {
                this.audioStarted = true;
            }).finally(() => {
                this.startPromise = null;
            });
        }
        await this.startPromise;
        return true;
    }

    attachEvents() {
        this.bus.on('synthTypeChanged', (type) => {
            const rebuildNeeded = this.isNoiseType(this.synthType) !== this.isNoiseType(type)
                || this.isNoiseType(type)
                || this.isSpecialVoiceType(this.synthType)
                || this.isSpecialVoiceType(type);
            if (rebuildNeeded) {
                this.createSynth(type);
            } else {
                this.synthType = type;
                this.synth.set({ oscillator: { type } });
            }
            this.syncDOMControls();
        });

        this.bus.on('synthParamsChanged', (partial) => {
            if (partial?.bassMode) this.bassMode = partial.bassMode;
            this.applyParams(partial);
            this.syncDOMControls();
        });

        this.bus.on('panic', () => {
            this.pendingNoteOffs.clear();
            this.activeMidiNotes.clear();
            this.activeLeadNotes.clear();
            this.activeBassMidi = null;
            this.releaseAllVoices();
        });

        window.addEventListener('blur', () => {
            this.bus.emit('panic');
        });

        // Capa de Bajo dedicada
        this.bus.on('bassOn', async (data) => {
            if (this.muted || this.bassMode === 'off' || data?.midi === undefined) return;
            await this.ensureAudioStarted();
            const freq = Tone.Frequency(data.midi, 'midi').toNote();
            const when = data.time ?? Tone.now();
            const vel = Math.max(0.1, Math.min(1, (data.velocity ?? 95) / 127));
            try {
                this.bassSynth.triggerAttack(freq, when, vel);
                this.activeBassMidi = data.midi;
            } catch (e) { }
        });

        this.bus.on('bassOff', (data) => {
            if (this.activeBassMidi === null) return;
            const when = data?.time ?? (Tone.now() + 0.01);
            try { this.bassSynth.triggerRelease(when); } catch (e) { }
            this.activeBassMidi = null;
        });

        // Capa de Lead dedicada (para MelodyLooper o melodía explícita)
        this.bus.on('leadOn', async (data) => {
            if (this.muted || data?.midi === undefined) return;
            await this.ensureAudioStarted();
            const freq = Tone.Frequency(data.midi, 'midi').toNote();
            const when = data.time ?? Tone.now();
            const vel = Math.max(0.1, Math.min(1, (data.velocity ?? 95) / 127));
            try {
                this.leadSynth.triggerAttack(freq, when, vel);
                this.activeLeadNotes.set(data.midi, { freq, time: when });
            } catch (e) { }
        });

        this.bus.on('leadOff', (data) => {
            const entry = this.activeLeadNotes.get(data?.midi);
            if (!entry) return;
            this.activeLeadNotes.delete(data.midi);
            try {
                this.leadSynth.triggerRelease(entry.freq, Math.max(Tone.now(), entry.time + 0.02));
            } catch (e) { }
        });

        // Capa principal de Acordes / Teclado
        this.bus.on('noteOn', async (data) => {
            if (this.muted) return;

            const midi = data.midi;
            if (midi === undefined || midi === null) return;
            this.pendingNoteOffs.delete(midi);

            if (!this.audioStarted) {
                await this.ensureAudioStarted();
                if (this.pendingNoteOffs.delete(midi)) return;
            }

            if (this.synthType === 'piano' && !this.pianoLoaded) return;

            if (this.activeMidiNotes.has(midi)) {
                const oldEntry = this.activeMidiNotes.get(midi);
                try {
                    const releaseAt = Math.max(Tone.now(), oldEntry.time + 0.01);
                    if (this.isNoiseType(this.synthType)) {
                        this.synth.triggerRelease(releaseAt);
                    } else {
                        this.synth.triggerRelease(oldEntry.freq, releaseAt);
                    }
                } catch (e) { }
                this.activeMidiNotes.delete(midi);
            } else if (!this.isNoiseType(this.synthType) && this.activeMidiNotes.size >= this.maxVoices) {
                const oldest = this.activeMidiNotes.entries().next().value;
                if (oldest) {
                    try { this.synth.triggerRelease(oldest[1].freq, Math.max(Tone.now(), oldest[1].time + 0.01)); } catch (e) { }
                    this.activeMidiNotes.delete(oldest[0]);
                }
            }

            const freq = Tone.Frequency(midi, "midi").toNote();
            const velocity = Math.max(0.05, Math.min(1, (data.velocity ?? 100) / 127));
            const now = data.time ?? Tone.now();

            try {
                if (this.isNoiseType(this.synthType)) {
                    this.synth.triggerAttack(now, velocity);
                } else {
                    this.synth.triggerAttack(freq, now, velocity);
                }
                this.activeMidiNotes.set(midi, { freq, time: now });
            } catch (e) {
                console.error("Error al disparar nota:", e);
            }
        });

        this.bus.on('noteOff', (data) => {
            const midi = data.midi;
            if (midi === undefined || midi === null) return;

            if (!this.activeMidiNotes.has(midi)) {
                this.pendingNoteOffs.add(midi);
                return;
            }

            const entry = this.activeMidiNotes.get(midi);
            this.activeMidiNotes.delete(midi);
            try {
                const releaseAt = Math.max(data.time ?? Tone.now(), entry.time + 0.02);
                if (this.isNoiseType(this.synthType)) {
                    if (this.activeMidiNotes.size === 0) {
                        this.synth.triggerRelease(releaseAt);
                    }
                } else {
                    this.synth.triggerRelease(entry.freq, releaseAt);
                }
            } catch (e) { }
        });
    }
}
