class StrudelLiveCoder {
    constructor(bus) {
        this.bus = bus;
        this.container = document.getElementById('strudel-container');
        this.editor = null;
        this.isPlaying = false;

        // Estado de grabación
        this.isRecording = false;
        this.recordedNotes = [];

        this.initDOM();
        this.attachEvents();
    }

    initDOM() {
        if (!this.container) return;

        this.container.innerHTML = `
            <div style="background: #121214; border: 1px solid #b89742; padding: 15px; border-radius: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <h3 style="margin: 0; color: #fff; font-size: 14px;">Strudel Live Coding</h3>
                    <div>
                        <button id="btn-strudel-rec" style="background: #222; color: #ff4f4f; border: 1px solid #ff4f4f; padding: 4px 8px; cursor: pointer; border-radius: 4px; margin-right: 10px;">
                            🔴 REC NOTAS
                        </button>
                        <button id="btn-strudel-play" style="background: #222; color: #4fa8ff; border: 1px solid #4fa8ff; padding: 4px 8px; cursor: pointer; border-radius: 4px;">
                            ▶️ EVALUAR (Ctrl+Enter)
                        </button>
                        <button id="btn-strudel-stop" style="background: #222; color: #ff4f4f; border: 1px solid #ff4f4f; padding: 4px 8px; cursor: pointer; border-radius: 4px; margin-left: 5px;">
                            🛑 DETENER
                        </button>
                    </div>
                </div>
                <textarea id="strudel-editor" style="width: 100%; height: 120px; background: #000; color: #4fa8ff; font-family: monospace; border: none; padding: 10px; resize: vertical; box-sizing: border-box;">
// Polirritmo por defecto
s("sawtooth") // Bajo
    .note("<f2 f2 f#2 f2 f2 a#2 g2 f#2>")
    .fast(20)
    .decay(0.12).sustain(0).release(0.15)
    .cutoff(sine.slow(8).range(400, 1600))
                </textarea>
                <p style="font-size: 11px; color: #888; margin-top: 5px;">Escribe tu patrón y presiona Evaluar.</p>
            </div>
        `;

        this.editor = document.getElementById('strudel-editor');
        const btnPlay = document.getElementById('btn-strudel-play');
        const btnRec = document.getElementById('btn-strudel-rec');
        const btnStop = document.getElementById('btn-strudel-stop');
        if (btnStop) {
            btnStop.addEventListener('click', () => this.stopStrudel());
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

        // 3. Escuchar inyecciones desde el secuenciador circular
        this.bus.on('injectToEditor', (code) => {
            if (this.editor) {
                this.editor.value = code;
                this.editor.style.boxShadow = "0 0 10px rgba(79, 168, 255, 0.8)";
                setTimeout(() => this.editor.style.boxShadow = "none", 300);
            }
        });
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

                if (!initStrudel || !evaluate) {
                    throw new Error("No se pudieron cargar las funciones nativas de @strudel/web");
                }

                await initStrudel();
                this.strudel = { evaluate, hush };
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