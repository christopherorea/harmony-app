class MidiManager {
    constructor(bus) {
        this.bus = bus;
        this.init();
    }

    init() {
        if (navigator.requestMIDIAccess) {
            navigator.requestMIDIAccess().then(
                this.onSuccess.bind(this),
                () => this.bus.emit('midiStatus', { connected: false, name: 'MIDI bloqueado' })
            );
        } else {
            this.bus.emit('midiStatus', { connected: false, name: 'Web MIDI no soportado' });
        }
    }

    onSuccess(midiAccess) {
        this.bindInputs(midiAccess);
        midiAccess.onstatechange = () => this.bindInputs(midiAccess);
    }

    bindInputs(midiAccess) {
        const names = [];
        const inputs = midiAccess.inputs.values();
        for (let input = inputs.next(); input && !input.done; input = inputs.next()) {
            if (input.value.state === 'connected') {
                names.push(input.value.name);
            }
            input.value.onmidimessage = this.handleMessage.bind(this);
        }
        this.bus.emit('midiStatus', {
            connected: names.length > 0,
            name: names[0] || 'Sin controlador'
        });
    }

    handleMessage(message) {
        const [comando, notaMidi, velocidad = 0] = message.data;
        const msgType = comando & 0xf0;

        if (msgType === 144 && velocidad > 0) {
            this.bus.emit('noteOn', { midi: notaMidi, velocity: velocidad, sourceIsLive: true });
        } else if (msgType === 128 || (msgType === 144 && velocidad === 0)) {
            this.bus.emit('noteOff', { midi: notaMidi, sourceIsLive: true });
        }
    }
}
