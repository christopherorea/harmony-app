document.addEventListener('DOMContentLoaded', () => {
    //console.log("Iniciando Harmony Tool...");

    // 1. Motores Core
    const midiManager = new MidiManager(appBus);
    const soundEngine = new SoundEngine(appBus); 
    const musicTheory = new MusicTheory(appBus); // ¡Agregamos el cerebro aquí!
    const strudelCoder = new StrudelLiveCoder(appBus);

    // 2. Instanciación de la Interfaz
    const circle = new CircleOfFifths(appBus, 'circle-container');
    const modifierEditor = new ModifierEditor(appBus);
    const progressionManager = new ProgressionManager(appBus);
    const interactiveTonnetz = new InteractiveTonnetz(appBus);
    const keyboard = new Keyboard(appBus, 'keyboard');
    const circularSequencer = new CircularSequencer(appBus);  

    // Inicializamos UI con una progresión por defecto
    progressionManager.loadProgression('popClassic2');

    // Estado global de la aplicación (Director de Estado)
    const appState = {
        currentKey: 'C',
        currentMode: 'ionian',
        currentProgression: 'popClassic2',
        activeView: 'editor'
    };

    // Función global para actualizar el contexto armónico entre todos los módulos
    function updateContext(newKey, newMode) {
        appState.currentKey = newKey;
        appState.currentMode = newMode;
        
        // 1. Propagar al Círculo de Quintas
        const targetArray = newMode === 'aeolian' ? circle.nodes.min : circle.nodes.maj;
        if (targetArray) {
            const rootIndex = targetArray.findIndex(n => {
                // Limpiamos la nota del array (ej. 'Am' -> 'A') para comparar con newKey
                const cleanNode = n.replace('m', '').replace('dim', '');
                return cleanNode.startsWith(newKey) || cleanNode.split('/').some(v => v.startsWith(newKey));
            });

            if (rootIndex !== -1) {
                circle.highlightKeyGroup(rootIndex, newMode);
            }
        }

        // 2. Propagar y transponer el ProgressionManager diatónicamente
        progressionManager.refresh(newKey, newMode);
    }

    // Registrar el clic en un nodo del Círculo para cambiar el contexto global
    appBus.on('keyChanged', (data) => {
        const mode = data.type === 'min' ? 'aeolian' : 'ionian';
        const cleanNote = data.note.split('/')[0]; // Limpiar notas dobles como F#/Gb -> F#
        updateContext(cleanNote, mode);
    });

    // Escuchar cambios de la progresión para sincronizar el Círculo de Quintas
    appBus.on('progressionUpdated', (data) => {
        // console.log("Sincronizando Progresión con Círculo de Quintas...");
        
        // PROTECCIÓN: Si el usuario está tocando el círculo, NO permitimos que la 
        // progresión sobrescriba los grados que se acaban de resaltar.
        if (circle.isInteracting) return;

        // Resaltar exactamente los acordes que componen la progresión activa en el círculo
        circle.highlightProgressionChords(data.mappedChords);
    });

    // Escuchar cambios de vista en el Tonnetz para escalar/minimizar el círculo
    appBus.on('viewChanged', (view) => {
        appState.activeView = view;
        if (view === 'tonnetz') {
            circle.minimize();
        } else {
            circle.restore();
        }
    });

    // Puente de Sincronización Armónica y Propagación de Estado
    appBus.on('chordDetected', (chordData) => {
        //console.log("Acorde Detectado en AppBus:", chordData);
        // 1. Actualizar el Círculo de Quintas con la tónica y el modo correcto
        circle.highlightKeyGroup(chordData.rootIndex, chordData.mode);
        
        // 2. Actualizar la vista de Progresiones
        progressionManager.updateProgressionStatus(chordData);
    });

    appBus.on('chordCleared', () => {
        // Limpiar iluminaciones y restablecer estado de progresión
    });

    // 3. Suscripciones Globales de prueba
    appBus.on('noteOn', (data) => console.log(`MIDI In: ${data.midi}`));
    appBus.on('modifiersUpdated', (mods) => console.log(`Extensiones Activas:`, mods));
});
function showSuccess(text) { showAlert(text, 'success'); }
