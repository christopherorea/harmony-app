class StrudelLiveCoder {
    constructor(bus) {
        this.bus = bus;
        this.container = document.getElementById('strudel-container');
        this.editor = null;
        this.isPlaying = false;

        // Estado de grabación
        this.isRecording = false;
        this.recordedNotes = [];
        this.env = {};

        this.initDOM();
        this.attachEvents();
    }

    initDOM() {
        if (!this.container) return;

        this.container.innerHTML = `
            <div class="strudel-card">
                <div class="strudel-header">
                    <div>
                        <h3 class="strudel-title">Strudel Live Coding</h3>
                        <p class="strudel-subtitle">Experimenta patrones rítmicos o graba notas desde tu teclado / SMK25.</p>
                    </div>
                    <div class="strudel-actions">
                        <button id="btn-strudel-sync" class="btn" title="Generar código Strudel 1:1 con tu progresión, caja de ritmos y timbre actuales">🔄 Sincronizar 1:1</button>
                        <button id="btn-strudel-rec" class="btn btn-strudel-rec" title="Grabar notas tocadas y convertirlas a Strudel">🔴 Grabar notas</button>
                        <button id="btn-strudel-play" class="btn btn-primary" title="Evaluar patrón (Ctrl+Enter)">▶️ Evaluar</button>
                        <button id="btn-strudel-stop" class="btn btn-danger" title="Detener Strudel">⏹️ Detener</button>
                    </div>
                </div>
                <textarea id="strudel-editor" class="strudel-editor" spellcheck="false">// Polirritmo base (Ctrl+Enter para evaluar)
setcpm(30);

stack(
  // 1. Kick con cortes en compases 4, 7 y 8
  note("c1 ~ ~ ~ c1 ~ ~ ~ c1 ~ ~ ~ c1 ~ ~ ~")
    .s("sine")
    .mask("<1 1 1 0 1 1 0 0>")
    .decay(0.04).release(0.1)
    .gain(1.2),

  // 2. Snare
  note("~ ~ ~ g4 ~ ~ g4 ~ ~ ~ ~ g4 ~ ~ g4 ~")
    .s("square")
    .mask("<1 1 1 0 1 1 0 0>")
    .decay(0.005).release(0.05)
    .cutoff(900)
    .gain(1.1),

  // 3. Bajo
  note("b1 ~ ~ ~ g1 ~ ~ ~ d1 ~ ~ ~ a1 ~ ~ ~")
    .s("sine")
    .decay(0.15).release(0.2)
    .cutoff(140)
    .gain(1.2),

  // 4. Hi-hats
  note("c6*16")
    .s("saw")
    .layer(x => x.slow(8).fast("<1 1 1 1 2 2 2 2>"))
    .decay(0.002).release(0.015)
    .cutoff(4500)
    .gain(0.35)
    .pan(sine.slow(4).range(-0.5, 0.5)),

  // 5. Melodía con delay
  note("f#3 ~ e3 ~ d3 ~ c#3 ~ f#3 ~ e3 ~ d3 ~ c#3 ~")
    .s("saw")
    .layer(x => x.slow(8).transpose("<-12 -12 -12 -12 0 0 0 0>"))
    .decay(0.08).release(0.15)
    .cutoff(1400)
    .delay(0.4).delaytime(0.25).delayfeedback(0.4)
    .gain(0.55)
)</textarea>
                <div class="strudel-footer">
                    <span>Atajo: <code>Ctrl + Enter</code> para evaluar · <code>Esc</code> para silenciar todo</span>
                </div>
            </div>
        `;

        this.editor = document.getElementById('strudel-editor');
        const btnPlay = document.getElementById('btn-strudel-play');
        const btnRec = document.getElementById('btn-strudel-rec');
        const btnStop = document.getElementById('btn-strudel-stop');
        if (btnStop) {
            btnStop.addEventListener('click', () => this.stopStrudel());
        }

        const btnSync = document.getElementById('btn-strudel-sync');
        if (btnSync) {
            btnSync.addEventListener('click', () => this.syncFromEnvironment());
        }

        // Ejecutar con botón PLAY
        btnPlay.addEventListener('click', async () => this.evaluateCode());

        // Ejecutar con atajo de teclado (Ctrl+Enter o Cmd+Enter)
        this.editor.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                this.evaluateCode();
            }
        });

        // Lógica del botón REC
        if (btnRec) {
            btnRec.addEventListener('click', () => {
                this.isRecording = !this.isRecording;
                if (this.isRecording) {
                    btnRec.style.background = '#ff4f4f';
                    btnRec.style.color = '#fff';
                    this.recordedNotes = []; // Limpiamos al empezar a grabar
                } else {
                    btnRec.style.background = '#222';
                    btnRec.style.color = '#ff4f4f';
                    this.flushRecordingToEditor(); // Volcamos las notas al textarea
                }
            });
        }
    }

    attachEvents() {
        // 1. Escuchar si el SoundEngine principal apaga el audio general
        this.bus.on('audioMuted', (isMuted) => {
            if (isMuted && this.strudel && this.strudel.hush) {
                this.strudel.hush();
                this.isPlaying = false;
            }
        });

        this.bus.on('panic', () => this.stopStrudel());

        // 2. Escuchar el teclado para grabar las notas en vivo agrupando por acordes/tiempos
        this.bus.on('noteOn', (data) => {
            if (this.isRecording && data.midi) {
                const strudelNote = this.midiToStrudel(data.midi);
                const ahora = performance.now();

                // Estructuramos cada nota con su marca de tiempo exacta
                this.recordedNotes.push({
                    note: strudelNote,
                    time: ahora
                });
            }
        });

        // 3. Escuchar inyecciones o solicitudes de sincronización 1:1
        this.bus.on('injectToEditor', (code) => {
            if (this.editor) {
                this.editor.value = code;
                this.editor.style.boxShadow = "0 0 10px rgba(79, 168, 255, 0.8)";
                setTimeout(() => this.editor.style.boxShadow = "none", 300);
            }
        });

        this.bus.on('requestStrudelSync', () => {
            this.syncFromEnvironment();
        });
    }

    setEnvironmentSources(sources = {}) {
        this.env = sources;
    }

    syncFromEnvironment() {
        if (!this.editor) return;
        const { progressionManager: pm, soundEngine: se, drumMachine: dm } = this.env || {};
        const bpm = parseInt(document.getElementById('loop-bpm')?.value || '90', 10) || 90;
        const drumSteps = dm?.steps || 16;
        const bars = drumSteps / 16;
        const cpm = +((bpm / 4) / bars).toFixed(2);

        const synthState = se ? se.getState() : { type: 'triangle', attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.8, filterCutoff: 4000, reverb: 0.2, delay: 0.1 };
        const strudelWave = ['sine', 'triangle', 'sawtooth', 'square'].includes(synthState.type)
            ? synthState.type
            : 'triangle';

        const mapped = pm?.mappedChords || [];
        let prevNotes = null;
        const chordStrings = mapped.map((c, idx) => {
            const notes = pm.getChordMidiNotes(c.chord, idx, prevNotes) || [];
            if (pm.voiceLeadingEnabled) prevNotes = notes;
            const sNotes = notes.map(m => this.midiToStrudel(m));
            return sNotes.length > 0 ? `[${sNotes.join(',')}]` : '~';
        });

        const chordTrackObj = dm?.tracks?.[4];
        const chordTrack = (!chordTrackObj?.muted && chordTrackObj?.steps) ? chordTrackObj.steps : [];
        const hasRhythmicChords = chordTrack.some(v => v && typeof v === 'object');
        let chordPattern = '~';
        if (chordStrings.length > 0) {
            if (hasRhythmicChords) {
                chordPattern = chordTrack.map(step => {
                    if (step && typeof step === 'object') {
                        return chordStrings[step.slot % chordStrings.length];
                    }
                    return '~';
                }).join(' ');
            } else {
                chordPattern = `<${chordStrings.join(' ')}>`;
            }
        }

        const delayMix = Number(synthState.delay ?? 0);
        const delayChain = delayMix > 0.01
            ? `\n    .delay(${delayMix.toFixed(2)}).delaytime(0.25).delayfeedback(0.35)`
            : '';

        const layers = [
            `  note("${chordPattern}")` +
            `\n    .s("${strudelWave}")` +
            `\n    .attack(${Math.max(0.005, Number(synthState.attack)).toFixed(2)}).decay(${Math.max(0.01, Number(synthState.decay)).toFixed(2)}).sustain(${Number(synthState.sustain).toFixed(2)}).release(${Math.max(0.02, Number(synthState.release)).toFixed(2)})` +
            `\n    .cutoff(${Math.round(synthState.filterCutoff || 4000)})${delayChain}` +
            `\n    .gain(0.55)`
        ];

        const drumDefs = [
            { idx: 0, note: 'c1', sound: 'sine',     extra: '.decay(0.08).release(0.1).gain(1.0)' },
            { idx: 1, note: 'g4', sound: 'square',   extra: '.decay(0.01).release(0.05).cutoff(1600).gain(0.7)' },
            { idx: 2, note: 'c6', sound: 'sawtooth', extra: '.decay(0.005).release(0.02).cutoff(6000).gain(0.3)' },
            { idx: 3, note: 'g5', sound: 'triangle', extra: '.decay(0.02).release(0.03).gain(0.45)' }
        ];

        drumDefs.forEach(def => {
            const trackObj = dm?.tracks?.[def.idx];
            const steps = (!trackObj?.muted && trackObj?.steps) ? trackObj.steps : [];
            if (steps.some(Boolean)) {
                const pat = steps.map(on => on ? def.note : '~').join(' ');
                layers.push(`  note("${pat}").s("${def.sound}")${def.extra}`);
            }
        });

        this.lastCpm = cpm;
        const code = `// Entorno 1:1 (${pm?.currentKey || 'C'} ${pm?.currentMode || 'ionian'} · ${bpm} BPM · ${drumSteps} pasos)\nsetcpm(${cpm});\n\nstack(\n${layers.join(',\n')}\n)`;
        this.bus.emit('injectToEditor', code);
        const footer = this.container?.querySelector('.strudel-footer span');
        if (footer) {
            footer.textContent = `✅ Sincronizado 1:1 (${pm?.currentKey || 'C'} ${pm?.currentMode || 'ionian'} · ${bpm} BPM · ${mapped.length} acordes) — Ctrl+Enter para evaluar`;
        }
    }

    flushRecordingToEditor() {
        if (this.recordedNotes.length === 0) return;

        // 1. ALGORITMO DE AGRUPACIÓN (Cuantización Temporal)
        const umbralAcorde = 50;
        const bloques = [];
        let bloqueActual = [];

        this.recordedNotes.forEach((objetoNota, index) => {
            if (index === 0) {
                bloqueActual.push(objetoNota.note);
            } else {
                const diferencia = objetoNota.time - this.recordedNotes[index - 1].time;

                if (diferencia < umbralAcorde) {
                    bloqueActual.push(objetoNota.note);
                } else {
                    bloques.push([...bloqueActual]);
                    bloqueActual = [objetoNota.note];
                }
            }
        });
        if (bloqueActual.length > 0) bloques.push(bloqueActual);

        // 2. FORMATEO PARA STRUDEL (Diferenciación de Acordes vs Notas Melódicas)
        const secuenciaStrudel = bloques.map(bloque => {
            if (bloque.length > 1) {
                return `[${bloque.join(', ')}]`; // Acorde polifónico
            }
            return bloque[0]; // Nota individual de progresión
        }).join(' ');

        // 3. ⚠️ ESTRUCTURA DE CÓDIGO CRÍTICA PARA STRUDEL
        // - Envolvemos la secuencia con < > para forzar el avance secuencial paso por paso.
        // - Usamos .sustain(0) y .release(0.2) para que las notas mueran a tiempo y liberen el motor.
        const newCode = `s("sawtooth")\n  .note("<${secuenciaStrudel}>")\n  .decay(0.2)\n  .sustain(0)\n  .release(0.2)`;

        this.editor.value = newCode;

        this.editor.style.boxShadow = "0 0 10px rgba(255, 79, 79, 0.5)";
        setTimeout(() => this.editor.style.boxShadow = "none", 300);
    }

    async evaluateCode() {
        this.editor = document.getElementById('strudel-editor');
        const code = this.editor ? this.editor.value : '';
        if (!code.trim()) return;

        try {
            // 1. Carga inteligente e inicialización de Strudel
            if (!this.strudel) {
                const mod = await import('https://esm.sh/@strudel/web@1.3.0?bundle');

                const initStrudel = mod.initStrudel || mod.default?.initStrudel;
                const evaluate = mod.evaluate || mod.default?.evaluate;
                const hush = mod.hush || mod.default?.hush;
                const setcps = mod.setcps || mod.default?.setcps;
                const setcpm = mod.setcpm || mod.default?.setcpm;

                if (!initStrudel || !evaluate) {
                    throw new Error("No se pudieron cargar las funciones nativas de @strudel/web");
                }

                await initStrudel();
                this.strudel = { evaluate, hush, setcps, setcpm };
            }

            if (this.lastCpm) {
                try {
                    if (typeof this.strudel.setcpm === 'function') this.strudel.setcpm(this.lastCpm);
                    else if (typeof this.strudel.setcps === 'function') this.strudel.setcps(this.lastCpm / 60);
                } catch (e) { }
            }

            // 2. Detener audio previo de forma segura (Hush)
            if (this.isPlaying && typeof this.strudel.hush === 'function') {
                try {
                    await this.strudel.hush();
                } catch (e) {
                    console.warn("Nada que silenciar aún.");
                }
            }

            // 3. Evaluación asíncrona del código mini-notation
            if (this.strudel && typeof this.strudel.evaluate === 'function') {
                console.log("Evaluando código en Strudel:", code);
                await this.strudel.evaluate(code);
                this.isPlaying = true;
            }

            // Feedback visual de éxito
            this.editor.style.boxShadow = "0 0 10px rgba(79, 168, 255, 0.5)";
            setTimeout(() => this.editor.style.boxShadow = "none", 200);

        } catch (error) {
            console.error("Error crítico en Strudel:", error);
            const footer = this.container?.querySelector('.strudel-footer span');
            if (footer) {
                footer.textContent = `❌ Error en Strudel: ${error.message || error}`;
            }
            this.editor.style.boxShadow = "0 0 10px rgba(255, 79, 79, 0.5)";
            setTimeout(() => this.editor.style.boxShadow = "none", 200);
        }
    }

    stopStrudel() {
        if (this.strudel && typeof this.strudel.hush === 'function') {
            try {
                this.strudel.hush();
                this.isPlaying = false;
                console.log("🛑 Strudel silenciado con éxito.");
            } catch (error) {
                console.error("No se pudo detener Strudel:", error);
            }
        } else if (typeof window.hush === 'function') {
            // Respaldo por si se registró globalmente
            window.hush();
            this.isPlaying = false;
        } else {
            console.warn("No se encontró la función 'hush' para detener el audio.");
        }
    }

    midiToStrudel(midi) {
        const notes = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
        const octave = Math.floor(midi / 12) - 1;
        const note = notes[midi % 12];
        return `${note}${octave}`;
    }
}