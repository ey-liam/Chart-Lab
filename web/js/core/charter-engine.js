/**
 * Chart-Lab - Motor de Generacion Multi-Instrumento, Ajuste Fino MIDI->Notas y Cascada de Dificultades Pro (CSC/RBN)
 * Autor: Ey-Liam
 */
class CharterEngine {
    static INSTRUMENTS = {
        guitar:     { id: 'guitar',     chartSuffix: 'Single',       midiName: 'PART GUITAR',      label: 'Guitarra Lider (5 Trastes)', lanes: 5, isGhl: false, category: 'fretted' },
        bass:       { id: 'bass',       chartSuffix: 'DoubleBass',   midiName: 'PART BASS',        label: 'Bajo (5 Trastes)',           lanes: 5, isGhl: false, category: 'fretted' },
        rhythm:     { id: 'rhythm',     chartSuffix: 'DoubleRhythm', midiName: 'PART RHYTHM',      label: 'Guitarra Ritmica (5 Trastes)', lanes: 5, isGhl: false, category: 'fretted' },
        coop:       { id: 'coop',       chartSuffix: 'DoubleGuitar', midiName: 'PART GUITAR COOP', label: 'Guitarra Cooperativa',       lanes: 5, isGhl: false, category: 'fretted' },
        ghl_guitar: { id: 'ghl_guitar', chartSuffix: 'GHLGuitar',    midiName: 'PART GUITAR GHL',  label: 'Guitarra GHL (6 Trastes)',   lanes: 6, isGhl: true,  category: 'fretted' },
        ghl_bass:   { id: 'ghl_bass',   chartSuffix: 'GHLBass',      midiName: 'PART BASS GHL',    label: 'Bajo GHL (6 Trastes)',       lanes: 6, isGhl: true,  category: 'fretted' },
        drums:      { id: 'drums',      chartSuffix: 'Drums',        midiName: 'PART DRUMS',       label: 'Bateria / Pro Drums',        lanes: 5, isGhl: false, category: 'drums'   },
        keys:       { id: 'keys',       chartSuffix: 'Keyboard',     midiName: 'PART KEYS',        label: 'Teclados (5 Carriles)',      lanes: 5, isGhl: false, category: 'fretted' },
        vocals:     { id: 'vocals',     chartSuffix: 'Vocals',       midiName: 'PART VOCALS',      label: 'Voz Principal (Melodia)',    lanes: 5, isGhl: false, category: 'vocals'  },
        harm1:      { id: 'harm1',      chartSuffix: 'Harmony1',     midiName: 'HARM1',            label: 'Armonia Vocal 1',            lanes: 5, isGhl: false, category: 'vocals'  },
        harm2:      { id: 'harm2',      chartSuffix: 'Harmony2',     midiName: 'HARM2',            label: 'Armonia Vocal 2',            lanes: 5, isGhl: false, category: 'vocals'  },
        harm3:      { id: 'harm3',      chartSuffix: 'Harmony3',     midiName: 'HARM3',            label: 'Armonia Vocal 3',            lanes: 5, isGhl: false, category: 'vocals'  },
        dance:      { id: 'dance',      chartSuffix: 'Dance',        midiName: 'PART DANCE',       label: 'Pista de Baile (4 Paneles)', lanes: 4, isGhl: false, category: 'dance'   }
    };

    static DEFAULT_TUNING = {
        frets: '5',
        maxChords: '2',
        style: 'balanced',
        hopoThreshold: '65',
        minSustain: '0.5',
        sustainGapMs: '70',
        starPower: '16',
        drumPedal: 'pro_single',
        openNotesMode: 'bass_only',
        density: '100',
        // Controles avanzados de ajuste fino MIDI -> Notas
        quantizeGrid: '16',        // '0' (exacto), '8', '16', '24', '32'
        minVelocity: '1',          // Filtrar notas fantasma suaves (1..100)
        minPitch: '0',             // Rango minimo MIDI (0..127)
        maxPitch: '127',           // Rango maximo MIDI (0..127)
        semitoneStep: '2',         // Semitonos por salto de traste (1=muy abierto, 2=natural, 3=compacto, 4=suave)
        fretBias: '0',             // Desplazamiento de trastes (-2..+2)
        avoidStretch: true,        // Evitar estiramientos incomodos (G+O, G+B+O)
        mergeRepeated: false,      // Unir notas identicas pegadas (<1/16)
        trackOffsetSteps: '0',     // Desfase fino solo para esta pista en pasos de 1/32 (-8..+8)
        drumMaxHands: '2',         // Maximo de pads simultaneos ademas del bombo (1 o 2)
        drumGhostVelocity: '28',   // Filtrar golpes fantasma de bateria debajo de esta velocidad
        diffCurve: 'standard',     // 'gentle' | 'standard' | 'accessible'
        easyNoChords: true         // Easy solo notas individuales (estandar CH/RB)
    };

    static PRESETS = {
        balanced: {
            ...CharterEngine.DEFAULT_TUNING,
            name: 'Balanceado (Estandar CH/YARG)',
            frets: '5', maxChords: '2', style: 'balanced', hopoThreshold: '65',
            minSustain: '0.5', sustainGapMs: '70', starPower: '16', drumPedal: 'pro_single',
            openNotesMode: 'bass_only', density: '100', quantizeGrid: '16', semitoneStep: '2', diffCurve: 'standard'
        },
        pop_melodic: {
            ...CharterEngine.DEFAULT_TUNING,
            name: 'Pop / Melodico (Flujo Vocal y Teclados)',
            frets: '5', maxChords: '2', style: 'melodic', hopoThreshold: '80',
            minSustain: '0.5', sustainGapMs: '70', starPower: '16', drumPedal: 'pro_single',
            openNotesMode: 'bass_only', density: '95', quantizeGrid: '16', semitoneStep: '2', diffCurve: 'standard'
        },
        rock_classic: {
            ...CharterEngine.DEFAULT_TUNING,
            name: 'Rock Clasico (Acordes y Riffs)',
            frets: '5', maxChords: '3', style: 'rhythmic', hopoThreshold: '65',
            minSustain: '0.5', sustainGapMs: '65', starPower: '12', drumPedal: 'pro_single',
            openNotesMode: 'bass_only', density: '100', quantizeGrid: '16', semitoneStep: '2', diffCurve: 'standard'
        },
        metal_shred: {
            ...CharterEngine.DEFAULT_TUNING,
            name: 'Metal / Shred (Taps + Doble Pedal)',
            frets: '5', maxChords: '3', style: 'taps', hopoThreshold: '65',
            minSustain: '0.35', sustainGapMs: '55', starPower: '16', drumPedal: 'pro_double',
            openNotesMode: 'all_fretted', density: '100', quantizeGrid: '32', semitoneStep: '1', diffCurve: 'gentle'
        },
        casual_easy: {
            ...CharterEngine.DEFAULT_TUNING,
            name: 'Casual / Principiante (Menos densidad)',
            frets: '5', maxChords: '2', style: 'balanced', hopoThreshold: '80',
            minSustain: '0.75', sustainGapMs: '80', starPower: '8', drumPedal: 'four_lane',
            openNotesMode: 'disabled', density: '80', quantizeGrid: '8', semitoneStep: '3', diffCurve: 'accessible'
        }
    };

    static normalizeTuning(raw = {}) {
        return { ...this.DEFAULT_TUNING, ...(raw || {}) };
    }

    /**
     * Calcula la importancia metrica de un tick dentro del compas:
     * 4 = inicio de compas (Pulso 1)
     * 3 = mitad de compas (Pulso 3)
     * 2 = pulso fuerte (Pulsos 2 y 4)
     * 1 = corchea (mitad de pulso)
     * 0 = semicorchea / subdivison rapida
     */
    static getBeatImportance(tick, res) {
        const measureTicks = res * 4;
        const tol = Math.max(4, Math.round(res / 32));
        const modM = ((tick % measureTicks) + measureTicks) % measureTicks;
        if (modM <= tol || (measureTicks - modM) <= tol) return 4;
        if (Math.abs(modM - res * 2) <= tol) return 3;
        const modBeat = ((tick % res) + res) % res;
        if (modBeat <= tol || (res - modBeat) <= tol) return 2;
        if (Math.abs(modBeat - res / 2) <= tol) return 1;
        return 0;
    }

    /**
     * Analiza todas las pistas del MIDI usando GM Program Change, palabras clave, rango tonal,
     * polifonia, pitch bends y letras incrustadas para sugerir la mejor asignacion global.
     */
    static analyzeAndSuggestTracks(parsedMidi) {
        if (!parsedMidi || !parsedMidi.tracks) return { suggestions: {}, details: {} };

        const candidates = [];
        const details = {};

        parsedMidi.tracks.forEach(trk => {
            const name = (trk.name || '').toLowerCase();
            const gm = trk.gmProgram;
            const scores = {};
            const reasons = {};

            const addScore = (inst, pts, reason) => {
                scores[inst] = (scores[inst] || 0) + pts;
                if (!reasons[inst]) reasons[inst] = [];
                if (reason && !reasons[inst].includes(reason)) reasons[inst].push(reason);
            };

            // 1. Bateria / Percusion
            if (trk.isPercussion || name.includes('drum') || name.includes('perc') || name.includes('bater') || name.includes('kit')) {
                addScore('drums', trk.isPercussion ? 98 : 88, trk.isPercussion ? 'Canal MIDI 10 (Percusion)' : 'Nombre de bateria');
            }

            // 2. Bajo
            if (name.includes('bass') || name.includes('bajo')) {
                addScore('bass', 92, 'Nombre de bajo');
            }
            if (gm !== null && gm >= 32 && gm <= 39) {
                addScore('bass', 90, `GM #${gm} (${trk.gmName})`);
            }
            if (!trk.isPercussion && trk.maxPitch <= 56 && trk.avgPitch <= 46 && !name.includes('piano') && !name.includes('string')) {
                addScore('bass', 45, 'Registro grave');
            }

            // 3. Voz / Vocales y Armonias
            const isVocalName = /\b(vox|vocal|vocals|voice|voz|cant|sing|lead vox|melod|choir|coro|lyric|harm)\b/.test(name) ||
                                name.includes('voice') || name.includes('vocal') || name.includes('vox');
            if (isVocalName) {
                const isExplicitHarm = name.includes('harm') || name.includes('back') || name.includes('coro') || name.includes('bgv');
                addScore(isExplicitHarm ? 'harm1' : 'vocals', 96, 'Nombre vocal');
                if (!isExplicitHarm) addScore('harm1', 64, 'Alternativa armonia vocal');
            }
            if (gm !== null && (gm === 52 || gm === 53 || gm === 54 || gm === 85 || gm === 91)) {
                addScore('vocals', 84, `GM #${gm} (${trk.gmName})`);
                addScore('harm1', 62, `GM #${gm} (${trk.gmName})`);
            }
            if (trk.hasEmbeddedLyrics) {
                addScore('vocals', 80, 'Contiene letras MIDI');
            }
            if (!trk.isPercussion && trk.polyphonyRatio <= 0.12 && trk.minPitch >= 48 && trk.maxPitch <= 92 && (trk.pitchBends || []).length > 25) {
                addScore('vocals', 32, 'Monofonica con pitch bends');
            }

            // 4. Guitarra Lider / Ritmica / Coop
            const isGuitarName = name.includes('guit') || name.includes('gtr') || name.includes('dist') || name.includes('overdrive') || name.includes('clean');
            if (isGuitarName) {
                if (name.includes('rhythm') || name.includes('ritm') || name.includes('acoust') || name.includes('chord')) {
                    addScore('rhythm', 92, 'Nombre guitarra ritmica/acustica');
                    addScore('guitar', 76, 'Nombre de guitarra');
                } else {
                    addScore('guitar', 94, 'Nombre de guitarra');
                    addScore('rhythm', 72, 'Alternativa ritmica');
                }
            }
            if (gm !== null && gm >= 24 && gm <= 31) {
                const isLeadGtr = gm >= 29;
                addScore(isLeadGtr ? 'guitar' : 'rhythm', 88, `GM #${gm} (${trk.gmName})`);
                addScore(isLeadGtr ? 'rhythm' : 'guitar', 74, `GM #${gm} (${trk.gmName})`);
            }

            // 5. Teclados / Piano / Synth / Organ / Strings
            const isKeyName = name.includes('key') || name.includes('piano') || name.includes('synth') ||
                              name.includes('organ') || name.includes('rhodes') || name.includes('pad') ||
                              name.includes('ep ') || name.includes('clav') || name.includes('teclad');
            if (isKeyName) {
                addScore('keys', 90, 'Nombre teclado/piano');
                if (trk.maxPitch <= 55 && name.includes('piano')) {
                    addScore('keys', 20, 'Mano izquierda de piano (combinable)');
                }
            }
            if (gm !== null && ((gm >= 0 && gm <= 23) || (gm >= 80 && gm <= 95))) {
                addScore('keys', 82, `GM #${gm} (${trk.gmName})`);
                if (gm >= 80 && gm <= 87) {
                    addScore('guitar', 52, 'Synth Lead adaptable a Guitarra');
                }
            }
            if (name.includes('string') || name.includes('violin') || name.includes('cello') || (gm !== null && gm >= 40 && gm <= 51)) {
                addScore('keys', 58, 'Cuerdas adaptables a Teclados');
                addScore('rhythm', 48, 'Cuerdas adaptables a Ritmica');
            }
            if (name.includes('flute') || name.includes('oboe') || name.includes('sax') || name.includes('brass') || (gm !== null && gm >= 56 && gm <= 79)) {
                addScore('coop', 46, 'Viento/Melodia secundaria');
                addScore('rhythm', 42, 'Melodia secundaria');
                addScore('keys', 40, 'Viento adaptable a Teclados');
            }

            const densityBonus = Math.min(18, Math.log10(Math.max(10, trk.notes.length)) * 6);
            Object.keys(scores).forEach(k => {
                scores[k] = Math.round(scores[k] + densityBonus);
                candidates.push({
                    trackId: trk.id,
                    inst: k,
                    score: scores[k],
                    reason: (reasons[k] || ['Analisis musical']).slice(0, 2).join(' + ')
                });
            });

            const ranked = Object.entries(scores)
                .map(([inst, score]) => ({
                    inst,
                    confidence: Math.min(99, Math.max(25, Math.round(score * 0.85))),
                    reason: (reasons[inst] || ['Heuristica tonal']).slice(0, 2).join(' + ')
                }))
                .sort((a, b) => b.confidence - a.confidence);

            details[trk.id] = {
                topSuggestions: ranked.slice(0, 3),
                bestInst: ranked[0] ? ranked[0].inst : 'none',
                confidence: ranked[0] ? ranked[0].confidence : 0,
                reason: ranked[0] ? ranked[0].reason : 'Pista secundaria / acompanamiento'
            };
        });

        candidates.sort((a, b) => b.score - a.score);
        const suggestions = {};
        const assignedTracks = new Set();
        const usedInstruments = new Set();

        candidates.forEach(c => {
            if (assignedTracks.has(c.trackId)) return;
            if (c.score < 50) return;

            if (!usedInstruments.has(c.inst)) {
                suggestions[c.trackId] = c.inst;
                assignedTracks.add(c.trackId);
                usedInstruments.add(c.inst);
            } else if (c.inst === 'vocals' && !usedInstruments.has('harm1')) {
                suggestions[c.trackId] = 'harm1';
                assignedTracks.add(c.trackId);
                usedInstruments.add('harm1');
            } else if (c.inst === 'keys') {
                const trk = parsedMidi.tracks[c.trackId];
                if (trk && (trk.name.toLowerCase().includes('piano') || trk.name.toLowerCase().includes('key'))) {
                    suggestions[c.trackId] = 'keys';
                    assignedTracks.add(c.trackId);
                }
            }
        });

        if (!usedInstruments.has('guitar')) {
            const melodicFallback = parsedMidi.tracks
                .filter(t => !t.isPercussion && !assignedTracks.has(t.id) && t.notes.length >= 20)
                .sort((a, b) => b.notes.length - a.notes.length)[0];
            if (melodicFallback) {
                suggestions[melodicFallback.id] = 'guitar';
                assignedTracks.add(melodicFallback.id);
                usedInstruments.add('guitar');
            }
        }

        parsedMidi.tracks.forEach(t => {
            if (!suggestions[t.id]) suggestions[t.id] = 'none';
            if (details[t.id]) {
                details[t.id].recommendedInst = suggestions[t.id];
            }
        });

        return { suggestions, details };
    }

    static autoDetectInstrument(track, assignedSet) {
        const fakeMidi = { tracks: [track] };
        const res = this.analyzeAndSuggestTracks(fakeMidi);
        const pick = res.suggestions[track.id];
        if (pick && pick !== 'none' && !assignedSet.has(pick)) return pick;
        return 'none';
    }

    /**
     * Genera TODOS los instrumentos asignados construyendo primero un Expert fiel al MIDI
     * (usando el ajuste especifico de cada instrumento si existe) y luego derivando
     * Hard, Medium y Easy en cascada musicalmente coherente (estandares CSC / RBN).
     */
    static generateAllDifficulties(parsedMidi, trackAssignments, baseTuning, enabledDiffs = ['Expert', 'Hard', 'Medium', 'Easy'], perInstrumentTunings = {}) {
        const generated = {};
        const diffs = Array.isArray(enabledDiffs) && enabledDiffs.length > 0
            ? enabledDiffs
            : ['Expert', 'Hard', 'Medium', 'Easy'];

        const mergedByInstrument = {};
        Object.entries(trackAssignments).forEach(([trackIdStr, instKey]) => {
            if (!instKey || instKey === 'none' || !this.INSTRUMENTS[instKey]) return;
            const track = parsedMidi.tracks[parseInt(trackIdStr, 10)];
            if (!track || !track.notes.length) return;

            if (!mergedByInstrument[instKey]) mergedByInstrument[instKey] = [];
            track.notes.forEach(n => mergedByInstrument[instKey].push(n));
        });

        Object.entries(mergedByInstrument).forEach(([instKey, mergedNotes]) => {
            const instTuning = this.normalizeTuning({
                ...(baseTuning || {}),
                ...((perInstrumentTunings && perInstrumentTunings[instKey]) ? perInstrumentTunings[instKey] : {})
            });

            const filteredNotes = this.preprocessMidiNotes(parsedMidi, mergedNotes, instTuning, instKey === 'drums');
            generated[instKey] = {};

            // 1. Construir Expert primero con maxima fidelidad al contorno MIDI
            let expertChart;
            if (instKey === 'drums') {
                expertChart = this.buildDrumsExpert(parsedMidi, filteredNotes, instTuning);
            } else if (instKey === 'dance') {
                expertChart = this.buildFrettedExpert(parsedMidi, filteredNotes, { ...instTuning, frets: '4', maxChords: '2' }, instKey);
            } else {
                expertChart = this.buildFrettedExpert(parsedMidi, filteredNotes, instTuning, instKey);
            }

            if (diffs.includes('Expert')) {
                generated[instKey].Expert = expertChart;
            }

            // 2. Derivar Hard -> Medium -> Easy en cascada coherente desde Expert
            const cascade = this.buildCascadeFromExpert(parsedMidi, expertChart, instKey, instTuning);
            ['Hard', 'Medium', 'Easy'].forEach(d => {
                if (diffs.includes(d)) {
                    generated[instKey][d] = cascade[d];
                }
            });
        });

        return generated;
    }

    /**
     * Preprocesamiento fino del MIDI antes de convertir a notas:
     * - Filtro de velocidad minima (elimina notas fantasma suaves)
     * - Filtro de rango tonal (minPitch..maxPitch)
     * - Desfase fino por pista (en pasos de 1/32 de pulso)
     * - Cuantizacion musical configurable (Exacto, 1/8, 1/16, 1/24 tresillos, 1/32)
     * - Fusion opcional de notas repetidas pegadas (Legato)
     */
    static preprocessMidiNotes(parsedMidi, rawNotes, tuning, isDrums = false) {
        const res = parsedMidi.resolution || 480;
        const minVel = Math.max(0, parseInt(isDrums ? (tuning.drumGhostVelocity || 0) : (tuning.minVelocity || 0), 10));
        const minPitch = isDrums ? 0 : Math.max(0, parseInt(tuning.minPitch || 0, 10));
        const maxPitch = isDrums ? 127 : Math.min(127, parseInt(tuning.maxPitch || 127, 10));
        const offsetSteps = parseInt(tuning.trackOffsetSteps || 0, 10);
        const offsetTicks = Math.round(offsetSteps * (res / 8)); // pasos de semicorchea/fusa musical (res/8 = 1/32 de compas = 1/8 de pulso)
        const quantDiv = parseInt(tuning.quantizeGrid || 16, 10);
        const gridTicks = quantDiv > 0 ? Math.max(1, Math.round(res / (quantDiv / 4))) : 0; // quantDiv 16 => 1/16 de compas = res/4

        const out = [];
        for (let i = 0; i < rawNotes.length; i++) {
            const n = rawNotes[i];
            const vel = n.velocity !== undefined ? n.velocity : 100;
            if (vel < minVel) continue;
            if (!isDrums && (n.pitch < minPitch || n.pitch > maxPitch)) continue;

            let tick = Math.max(0, n.tick + offsetTicks);
            if (gridTicks > 0) {
                tick = Math.round(tick / gridTicks) * gridTicks;
            }
            out.push({
                tick,
                durationTicks: Math.max(1, n.durationTicks || Math.round(res / 4)),
                pitch: n.pitch,
                velocity: vel,
                channel: n.channel || 0
            });
        }

        out.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);

        // Fusion opcional de notas repetidas del mismo tono pegadas (< 1/8 de pulso)
        if (!isDrums && tuning.mergeRepeated && out.length > 1) {
            const merged = [];
            const mergeTol = Math.round(res / 6);
            for (const n of out) {
                const prev = merged[merged.length - 1];
                if (prev && prev.pitch === n.pitch && (n.tick - (prev.tick + prev.durationTicks)) <= mergeTol && n.tick > prev.tick) {
                    prev.durationTicks = Math.max(prev.durationTicks, (n.tick + n.durationTicks) - prev.tick);
                } else {
                    merged.push(n);
                }
            }
            return merged;
        }

        return out;
    }

    /**
     * Construye la pista Expert para instrumentos de trastes (Guitarra, Bajo, Ritmica, Teclados, GHL, Dance)
     * con seguimiento inteligente de contorno melodico, coherencia de notas repetidas,
     * sensibilidad de semitonos configurable y proteccion ergonomica de acordes.
     */
    static buildFrettedExpert(parsedMidi, notes, tuning, instKey) {
        const res = parsedMidi.resolution || 480;
        const isGhl = instKey === 'ghl_guitar' || instKey === 'ghl_bass';
        const maxFrets = isGhl ? 6 : Math.max(3, Math.min(5, parseInt(tuning.frets || 5, 10)));
        const maxChord = Math.max(1, Math.min(maxFrets, parseInt(tuning.maxChords || 2, 10)));
        const userDensity = Math.max(0.25, Math.min(1.0, parseInt(tuning.density || 100, 10) / 100));
        const semitoneStep = Math.max(1, Math.min(5, parseInt(tuning.semitoneStep || 2, 10)));
        const fretBias = Math.max(-2, Math.min(2, parseInt(tuning.fretBias || 0, 10)));
        const avoidStretch = tuning.avoidStretch !== false;
        const gapSec = Math.max(0.02, Math.min(0.18, (parseInt(tuning.sustainGapMs || 70, 10)) / 1000));
        const hopoThreshold = Math.round(((parseInt(tuning.hopoThreshold || 65, 10)) / 192) * res);
        const minSustainTicks = Math.round(parseFloat(tuning.minSustain || 0.5) * res);
        const spEveryMeasures = parseInt(tuning.starPower || 16, 10);
        const allowOpen = (tuning.openNotesMode === 'all_fretted') ||
                          (tuning.openNotesMode === 'bass_only' && (instKey === 'bass' || instKey === 'ghl_bass'));

        // Agrupar notas simultaneas (tolerancia pequena de micro-arpegio 1/32 de pulso)
        const snapCluster = Math.max(1, Math.round(res / 32));
        const chordMap = new Map();
        notes.forEach(n => {
            const cTick = Math.round(n.tick / snapCluster) * snapCluster;
            if (!chordMap.has(cTick)) chordMap.set(cTick, []);
            chordMap.get(cTick).push(n);
        });

        let sortedTicks = Array.from(chordMap.keys()).sort((a, b) => a - b);

        // Si el usuario bajo densidad manualmente (<100%), filtrar por prioridad metrica (NUNCA aleatorio!)
        if (userDensity < 0.99 && sortedTicks.length > 0) {
            const minTimeGap = (1.0 - userDensity) * 0.28; // hasta 0.21s en 25%
            const kept = [];
            let lastT = -999;
            for (const tick of sortedTicks) {
                const tSec = parsedMidi.tickToSeconds(tick);
                const imp = this.getBeatImportance(tick, res);
                if (imp >= 2 || (tSec - lastT) >= minTimeGap) {
                    kept.push(tick);
                    lastT = tSec;
                }
            }
            sortedTicks = kept;
        }

        // Calcular ancla tonal global (mediana de la pista) para dar estabilidad al registro
        const allPitches = notes.map(n => n.pitch).sort((a, b) => a - b);
        const globalMedianPitch = allPitches.length ? allPitches[Math.floor(allPitches.length * 0.5)] : 60;
        const globalLowPitch = allPitches.length ? allPitches[Math.floor(allPitches.length * 0.08)] : 48;

        const chartNotes = [];
        const starPowerPhrases = [];
        let prevLeadPitch = -1;
        let prevLeadFret = Math.min(maxFrets - 1, Math.max(0, Math.floor(maxFrets / 2) + fretBias));
        let prevTick = -999999;
        let prevWasChord = false;

        for (let i = 0; i < sortedTicks.length; i++) {
            const tick = sortedTicks[i];
            const nextTick = (i + 1 < sortedTicks.length) ? sortedTicks[i + 1] : tick + res * 4;
            const rawChord = chordMap.get(tick).slice().sort((a, b) => a.pitch - b.pitch);

            // Deduplicar mismo pitch dentro del mismo tick (quedarse con el de mayor duracion)
            const dedupChord = [];
            rawChord.forEach(rn => {
                const existing = dedupChord.find(x => x.pitch === rn.pitch);
                if (!existing) dedupChord.push(rn);
                else if (rn.durationTicks > existing.durationTicks) existing.durationTicks = rn.durationTicks;
            });

            // Seleccionar hasta maxChord notas representativas (bajo + cima melodica + intermedia si 3)
            let picked = dedupChord;
            if (dedupChord.length > maxChord) {
                if (maxChord === 1) {
                    // En estilo melodico preferir la nota mas aguda (melodia); en bajo la mas grave
                    picked = [instKey === 'bass' || instKey === 'ghl_bass' ? dedupChord[0] : dedupChord[dedupChord.length - 1]];
                } else if (maxChord === 2) {
                    picked = [dedupChord[0], dedupChord[dedupChord.length - 1]];
                } else {
                    picked = [dedupChord[0], dedupChord[Math.floor(dedupChord.length / 2)], dedupChord[dedupChord.length - 1]];
                }
            }

            // Ventana local de contorno (+-10 eventos) para anclar el rango de la frase
            let winMin = 127, winMax = 0;
            for (let w = Math.max(0, i - 10); w <= Math.min(sortedTicks.length - 1, i + 10); w++) {
                chordMap.get(sortedTicks[w]).forEach(wn => {
                    if (wn.pitch < winMin) winMin = wn.pitch;
                    if (wn.pitch > winMax) winMax = wn.pitch;
                });
            }
            const winSpan = Math.max(semitoneStep * (maxFrets - 1), winMax - winMin);

            const tickTimeSec = parsedMidi.tickToSeconds(tick);
            const nextTimeSec = parsedMidi.tickToSeconds(nextTick);
            const maxEndSec = Math.max(tickTimeSec, nextTimeSec - gapSec);
            const maxSustainTicks = Math.max(0, parsedMidi.secondsToTick(maxEndSec) - tick);

            // Mapear nota lider preservando coherencia melodica y repeticion exacta
            const leadRaw = (picked.length === 1) ? picked[0] : picked[0];
            const isOpenCandidate = allowOpen && picked.length === 1 &&
                leadRaw.pitch <= globalLowPitch + 1 &&
                this.getBeatImportance(tick, res) >= 2 &&
                (prevLeadFret !== 7 || leadRaw.pitch === prevLeadPitch);

            let fretsForTick = [];

            if (isOpenCandidate) {
                fretsForTick = [{ fret: 7, raw: leadRaw }];
            } else {
                // Calcular traste base del lider combinando ancla local + movimiento relativo desde nota anterior
                let baseFret;
                const localNorm = (leadRaw.pitch - winMin) / Math.max(1, winSpan);
                const anchorFret = Math.round(localNorm * (maxFrets - 1)) + fretBias;

                if (prevLeadPitch === -1 || prevLeadFret === 7 || (tickTimeSec - parsedMidi.tickToSeconds(prevTick)) > 1.8) {
                    baseFret = anchorFret;
                } else {
                    const diffSemi = leadRaw.pitch - prevLeadPitch;
                    if (diffSemi === 0) {
                        // REGLA DE ORO: misma nota MIDI repetida => MISMO traste (coherencia musical!)
                        baseFret = prevLeadFret;
                    } else {
                        // Paso proporcional a semitoneStep, respetando siempre la direccion melodica
                        const deltaFrets = Math.sign(diffSemi) * Math.max(1, Math.round(Math.abs(diffSemi) / semitoneStep));
                        let stepped = prevLeadFret + deltaFrets;
                        // Suave atraccion hacia la posicion de la ventana local para evitar quedarse pegado a los bordes
                        if (stepped < 0 || stepped > maxFrets - 1) {
                            stepped = Math.round((Math.max(0, Math.min(maxFrets - 1, stepped)) + Math.max(0, Math.min(maxFrets - 1, anchorFret))) / 2);
                            if (diffSemi > 0 && stepped <= prevLeadFret && prevLeadFret < maxFrets - 1) stepped = prevLeadFret + 1;
                            if (diffSemi < 0 && stepped >= prevLeadFret && prevLeadFret > 0) stepped = prevLeadFret - 1;
                        }
                        baseFret = stepped;
                    }
                }

                baseFret = Math.max(0, Math.min(maxFrets - 1, baseFret));

                if (picked.length === 1) {
                    fretsForTick = [{ fret: baseFret, raw: leadRaw }];
                } else {
                    // Construir acorde ordenado de grave a agudo (sin envolver trastes ni estiramientos imposibles)
                    const chordFrets = [baseFret];
                    for (let c = 1; c < picked.length; c++) {
                        const interval = picked[c].pitch - picked[0].pitch;
                        const desiredGap = Math.max(1, Math.min(maxFrets - 1, Math.round(interval / Math.max(2, semitoneStep + 1))));
                        let cf = chordFrets[c - 1] + Math.max(1, desiredGap - (c - 1));
                        if (cf >= maxFrets) cf = maxFrets - 1;
                        chordFrets.push(cf);
                    }

                    // Garantizar trastes estrictamente crecientes y unicos dentro de [0, maxFrets-1]
                    const unique = this.normalizeChordFrets(chordFrets, maxFrets, avoidStretch);
                    fretsForTick = unique.map((f, idx) => ({ fret: f, raw: picked[Math.min(idx, picked.length - 1)] }));
                }
            }

            const deltaFromPrev = tick - prevTick;
            const isSingleNote = fretsForTick.length === 1;
            const leadFretOut = fretsForTick[0].fret;

            // Regla natural de HOPO en Clone Hero / YARG:
            // Solo en notas individuales rapidas con distinto traste que la anterior (y no tras un acorde en el mismo traste)
            const naturalHopo = isSingleNote &&
                deltaFromPrev > 0 &&
                deltaFromPrev <= hopoThreshold &&
                leadFretOut !== prevLeadFret &&
                !prevWasChord;

            const isTap = (tuning.style === 'taps' && isSingleNote && deltaFromPrev > 0 && deltaFromPrev <= Math.round(hopoThreshold * 0.65) && leadFretOut !== prevLeadFret);

            // Duracion unificada del sustain para todo el acorde
            const longestRawDur = Math.max(...fretsForTick.map(x => x.raw.durationTicks));
            let sustainTicks = longestRawDur >= minSustainTicks ? Math.min(longestRawDur, maxSustainTicks) : 0;
            if (sustainTicks < Math.round(res / 8)) sustainTicks = 0;
            const sustainSec = sustainTicks > 0
                ? Math.max(0, parsedMidi.tickToSeconds(tick + sustainTicks) - tickTimeSec)
                : 0;

            fretsForTick.forEach(({ fret }) => {
                chartNotes.push({
                    tick,
                    fret,
                    rawChartFret: fret,
                    sustainTicks,
                    timeSec: tickTimeSec,
                    sustainSec,
                    isHopo: naturalHopo,
                    isTap,
                    cymbalFlag: null,
                    pitchHint: leadRaw.pitch
                });
            });

            prevLeadPitch = leadRaw.pitch;
            prevLeadFret = leadFretOut;
            prevTick = tick;
            prevWasChord = !isSingleNote;
        }

        // Generar frases de Star Power en compases con notas activas
        this.populateStarPower(parsedMidi, chartNotes, starPowerPhrases, spEveryMeasures);
        return { notes: chartNotes, starPower: starPowerPhrases };
    }

    /**
     * Normaliza trastes de un acorde para que sean estrictamente crecientes, sin duplicados
     * y opcionalmente sin estiramientos imposibles (ej. G+O = [0, 4]).
     */
    static normalizeChordFrets(frets, maxFrets, avoidStretch = true) {
        let sorted = [...new Set(frets.map(f => Math.max(0, Math.min(maxFrets - 1, f))))].sort((a, b) => a - b);

        // Si colapsaron duplicados y habia >=2 notas, expandir limpiamente sin pasar limites
        while (sorted.length < Math.min(frets.length, maxFrets)) {
            const last = sorted[sorted.length - 1];
            const first = sorted[0];
            if (last + 1 < maxFrets) sorted.push(last + 1);
            else if (first - 1 >= 0) sorted.unshift(first - 1);
            else break;
        }

        // Evitar estiramiento extremo Verde (0) + Naranja (4)
        if (avoidStretch && maxFrets >= 5 && sorted.includes(0) && sorted.includes(4)) {
            if (sorted.length === 2) {
                sorted = [0, 3]; // G+B o [1, 4] R+O -> elegir G+B comodo
            } else if (sorted.length === 3) {
                sorted = [0, 2, 3]; // G+Y+B (comodo en 3 dedos)
            }
        }

        return sorted;
    }

    /**
     * Construye pista Expert de Bateria / Pro Drums con limite ergonomico real de 2 manos + bombo
     */
    static buildDrumsExpert(parsedMidi, notes, tuning) {
        const res = parsedMidi.resolution || 480;
        const mode = tuning.drumPedal || 'pro_single';
        const isPro = mode === 'pro_single' || mode === 'pro_double';
        const allowDoubleKick = (mode === 'pro_double');
        const maxHands = Math.max(1, Math.min(2, parseInt(tuning.drumMaxHands || 2, 10)));
        const spEveryMeasures = parseInt(tuning.starPower || 16, 10);

        const byTick = new Map();
        notes.forEach(n => {
            if (!byTick.has(n.tick)) byTick.set(n.tick, []);
            byTick.get(n.tick).push(n);
        });

        const sortedTicks = Array.from(byTick.keys()).sort((a, b) => a - b);
        const chartNotes = [];
        const starPowerPhrases = [];

        sortedTicks.forEach(tick => {
            const rawHits = byTick.get(tick);
            const kicks = [];
            const hands = [];

            rawHits.forEach(n => {
                let lane = 1;
                let cymbalFlag = null;
                let priority = 2; // Mayor = mas importante conservar si hay >2 manos

                if (n.pitch === 35 || n.pitch === 36) {
                    lane = (allowDoubleKick && n.pitch === 35) ? 32 : 0;
                    kicks.push({ lane, cymbalFlag: null, vel: n.velocity || 100 });
                    return;
                } else if (n.pitch === 38 || n.pitch === 40 || n.pitch === 37) {
                    lane = 1; // Snare (prioridad maxima)
                    priority = 5;
                } else if (n.pitch === 49 || n.pitch === 52 || n.pitch === 55 || n.pitch === 57) {
                    lane = mode === 'five_lane' ? 5 : 4; // Crash
                    if (isPro && mode !== 'five_lane') cymbalFlag = 68;
                    priority = 4;
                } else if (n.pitch === 42 || n.pitch === 44 || n.pitch === 46) {
                    lane = 2; // Hi-Hat
                    if (isPro) cymbalFlag = 66;
                    priority = 3;
                } else if (n.pitch === 51 || n.pitch === 53 || n.pitch === 59) {
                    lane = 3; // Ride
                    if (isPro) cymbalFlag = 67;
                    priority = 3;
                } else if (n.pitch === 48 || n.pitch === 50) {
                    lane = 2; // High Tom
                    priority = 2;
                } else if (n.pitch === 45 || n.pitch === 47) {
                    lane = 3; // Mid Tom
                    priority = 2;
                } else {
                    lane = 4; // Floor Tom
                    priority = 2;
                }

                hands.push({ lane, cymbalFlag, priority, vel: n.velocity || 100 });
            });

            const timeSec = parsedMidi.tickToSeconds(tick);

            // Emitir como maximo 1 bombo por tick
            if (kicks.length > 0) {
                const k = kicks[0];
                chartNotes.push({
                    tick, fret: 0, rawChartFret: k.lane, sustainTicks: 0,
                    timeSec, sustainSec: 0, isHopo: false, isTap: false, cymbalFlag: null
                });
            }

            // Limitar golpes de mano a maxHands (estandar humano: 2 baquetas!) priorizando Snare > Crash > Hi-Hat/Ride > Toms
            hands.sort((a, b) => b.priority - a.priority || b.vel - a.vel);
            const usedLanes = new Set();
            let emittedHands = 0;
            for (const h of hands) {
                if (emittedHands >= maxHands) break;
                if (usedLanes.has(h.lane)) continue;
                usedLanes.add(h.lane);
                chartNotes.push({
                    tick, fret: h.lane, rawChartFret: h.lane, sustainTicks: 0,
                    timeSec, sustainSec: 0, isHopo: false, isTap: false, cymbalFlag: h.cymbalFlag
                });
                emittedHands++;
            }
        });

        this.populateStarPower(parsedMidi, chartNotes, starPowerPhrases, spEveryMeasures);
        return { notes: chartNotes, starPower: starPowerPhrases };
    }

    /**
     * Genera Star Power solo en compases que realmente contienen notas jugables
     */
    static populateStarPower(parsedMidi, chartNotes, starPowerOut, spEveryMeasures) {
        if (!spEveryMeasures || spEveryMeasures <= 0 || !chartNotes.length) return;
        const res = parsedMidi.resolution || 480;
        const measureTicks = res * 4;
        const maxTick = chartNotes[chartNotes.length - 1].tick;
        const firstMeasure = Math.max(4, Math.floor(spEveryMeasures / 2));

        for (let m = firstMeasure; m * measureTicks < maxTick; m += spEveryMeasures) {
            const startT = m * measureTicks;
            const endT = startT + measureTicks;
            const countInside = chartNotes.filter(n => n.tick >= startT && n.tick < endT).length;
            if (countInside >= 2) {
                starPowerOut.push({
                    tick: startT,
                    lengthTicks: measureTicks,
                    timeSec: parsedMidi.tickToSeconds(startT),
                    endSec: parsedMidi.tickToSeconds(endT)
                });
            }
        }
    }

    /**
     * CASCADA REAL DE DIFICULTADES (Expert -> Hard -> Medium -> Easy)
     * Reglas de calidad Clone Hero / YARG / Rock Band / CSC:
     * - Prioridad metrica real (Pulso 1 > Pulso 3 > Pulsos 2/4 > Corcheas > Semicorcheas)
     * - Limite temporal minimo por dificultad adaptado a curva ('gentle' | 'standard' | 'accessible')
     * - Remapeo melodico inteligente de trastes (5 -> 5 -> 4 sin Naranja -> 3 sin Azul/Naranja) preservando direccion
     * - Acordes progresivos (Expert <=3 -> Hard <=2 sin G+O -> Medium <=2 comodos -> Easy solo 1 nota)
     * - Recorte limpio de sustains tras eliminar notas intermedias (sin solapamientos!)
     */
    static buildCascadeFromExpert(parsedMidi, expertChart, instKey, tuning = {}) {
        const res = parsedMidi.resolution || 480;
        const t = this.normalizeTuning(tuning);
        const isDrums = instKey === 'drums';
        const isGhl = instKey === 'ghl_guitar' || instKey === 'ghl_bass';
        const curve = t.diffCurve || 'standard';
        const gapSec = Math.max(0.03, (parseInt(t.sustainGapMs || 70, 10)) / 1000);

        // Multiplicador de separacion segun perfil de curva de dificultad
        const curveMult = curve === 'gentle' ? 0.72 : (curve === 'accessible' ? 1.48 : 1.0);

        const specs = {
            Hard: {
                maxFret: isGhl ? 5 : 4,          // 5 trastes (G-R-Y-B-O)
                maxChord: 2,                      // Max 2 notas (sin 3-notas ni G+O)
                chordsOnStrongBeatsOnly: false,
                chordsMinImportance: 2,           // Acordes solo en pulsos 1,2,3,4 (contratiempos = nota sencilla)
                minGapSec: 0.185 * curveMult,     // Filtra rafagas extremas
                minTickStep: Math.round(res / 2), // Hasta corcheas
                dropWeakOffbeats: true,           // En corcheas continuas, omite el 2o contratiempo debil (groove fluido ~80%)
                allowOpen: false,
                allowHopo: true,
                allowTap: false,
                avoidStretch: true,
                drumMaxHands: 2,
                drumAllowDoubleKick: false,
                drumAllowKick: true,
                drumKeepCymbals: true,
                drumDropWeakOffbeatHats: true
            },
            Medium: {
                maxFret: isGhl ? 3 : 3,          // SOLO 4 trastes (G-R-Y-B, SIN Naranja!)
                maxChord: 2,                      // Acordes faciles de 2 notas solo en tiempos 1 y 3
                chordsOnStrongBeatsOnly: true,
                chordsMinImportance: 3,
                minGapSec: 0.28 * curveMult,      // ~3.5 NPS max
                minTickStep: Math.round(res * 0.75),
                skipRepeatedWeakBeats: true,      // En bajos/acomp. de negras repetidas, salta pulsos debiles repetidos
                allowOpen: false,
                allowHopo: true,
                allowTap: false,
                avoidStretch: true,
                drumMaxHands: 1,                  // 1 mano + bombo en tiempos fuertes
                drumAllowDoubleKick: false,
                drumAllowKick: true,
                drumKickStrongOnly: true,
                drumKeepCymbals: true
            },
            Easy: {
                maxFret: 2,                       // SOLO 3 trastes (G-R-Y, SIN Azul ni Naranja!)
                maxChord: t.easyNoChords === false ? 2 : 1,
                chordsOnStrongBeatsOnly: true,
                chordsMinImportance: 4,
                minGapSec: 0.52 * curveMult,      // ~1.9 NPS max (muy accesible)
                minTickStep: Math.round(res * 1.5),// Prioriza blancas (Pulsos 1 y 3)
                preferHalfNotes: true,
                allowOpen: false,
                allowHopo: false,                 // Sin HOPOs forzados en Easy
                allowTap: false,
                avoidStretch: true,
                drumMaxHands: 1,                  // 1 pad por golpe
                drumAllowDoubleKick: false,
                drumAllowKick: curve === 'gentle',
                drumKickStrongOnly: true,
                drumKeepCymbals: false            // Sin platillos Pro en Easy
            }
        };

        // Agrupar Expert por tick
        const expertByTick = new Map();
        (expertChart.notes || []).forEach(n => {
            if (!expertByTick.has(n.tick)) expertByTick.set(n.tick, []);
            expertByTick.get(n.tick).push(n);
        });
        const sortedTicks = Array.from(expertByTick.keys()).sort((a, b) => a - b);

        const result = {};
        let prevLevelTicks = sortedTicks; // Cascada estricta: Expert -> Hard -> Medium -> Easy

        ['Hard', 'Medium', 'Easy'].forEach(diffName => {
            const cfg = specs[diffName];
            const keptEvents = [];

            // Paso 1: Seleccion ritmica en cascada estricta desde el nivel superior
            let lastKeptTick = -999999;
            let lastKeptSec = -999;
            let lastKeptLeadFret = -1;

            for (let i = 0; i < prevLevelTicks.length; i++) {
                const tick = prevLevelTicks[i];
                const tSec = parsedMidi.tickToSeconds(tick);
                const imp = this.getBeatImportance(tick, res);
                const dtSec = tSec - lastKeptSec;
                const dtTicks = tick - lastKeptTick;
                const chord = expertByTick.get(tick);
                const leadFret = chord[0] ? chord[0].fret : 0;

                const isDownbeat = imp >= 3; // Pulso 1 o 3 del compas
                const isOnBeat = imp >= 2;   // Cualquier pulso 1, 2, 3 o 4
                const isMeasureStart = imp >= 4;

                let accept = false;
                if (keptEvents.length === 0 || isMeasureStart) {
                    accept = true;
                } else if (diffName === 'Easy') {
                    // Easy: tiempos fuertes (1 y 3) o notas muy espaciadas (> 1.5 pulsos y >= minGapSec)
                    if (isDownbeat && dtSec >= cfg.minGapSec * 0.72) {
                        accept = true;
                    } else if (isOnBeat && dtSec >= cfg.minGapSec && dtTicks >= res && (leadFret !== lastKeptLeadFret || dtTicks >= res * 2)) {
                        accept = true;
                    } else if (dtSec >= cfg.minGapSec * 1.65 && dtTicks >= res) {
                        accept = true;
                    }
                } else if (diffName === 'Medium') {
                    // Medium: pulsos 1, 2, 3, 4 (omitiendo pulsos 4 repetidos en lineas monotonas) y corcheas solo en huecos amplios
                    if (isDownbeat && dtSec >= cfg.minGapSec * 0.65) {
                        accept = true;
                    } else if (isOnBeat && dtSec >= cfg.minGapSec * 0.85) {
                        const beatInMeasure = Math.round((tick % (res * 4)) / res);
                        if (cfg.skipRepeatedWeakBeats && beatInMeasure === 3 && leadFret === lastKeptLeadFret && dtTicks <= res * 1.1) {
                            accept = false;
                        } else {
                            accept = true;
                        }
                    } else if (imp >= 1 && dtSec >= cfg.minGapSec * 1.25 && dtTicks >= Math.round(res / 2)) {
                        accept = true;
                    } else if (dtSec >= cfg.minGapSec * 1.6) {
                        accept = true;
                    }
                } else {
                    // Hard: conserva todos los tiempos fuertes + pulsos, y en corcheas/semicorcheas continuas suelta contratiempos debiles
                    if (isOnBeat && dtSec >= cfg.minGapSec * 0.68) {
                        accept = true;
                    } else if (dtSec >= cfg.minGapSec && dtTicks >= Math.round(res / 4)) {
                        const beatPos = ((tick % (res * 4)) / res);
                        const isWeakOffbeat = cfg.dropWeakOffbeats && imp < 2 && (Math.abs(beatPos - 1.5) < 0.15 || Math.abs(beatPos - 3.5) < 0.15);
                        accept = !(isWeakOffbeat && dtTicks <= Math.round(res * 0.65));
                    } else if (dtSec >= cfg.minGapSec * 1.35) {
                        accept = true;
                    }
                }

                if (accept) {
                    keptEvents.push({ tick, tSec, imp, chord });
                    lastKeptTick = tick;
                    lastKeptSec = tSec;
                    lastKeptLeadFret = leadFret;
                }
            }

            // Actualizar ticks base para que la dificultad inferior sea SIEMPRE subconjunto coherente de la superior
            prevLevelTicks = keptEvents.map(ev => ev.tick);

            // Paso 2: Remapeo inteligente de trastes / bateria preservando direccion melodica
            const reducedNotes = [];
            let prevExpertLeadFret = -1;
            let prevMappedLeadFret = 0;
            let prevEmittedTick = -999999;
            const hopoThreshold = Math.round(((parseInt(t.hopoThreshold || 65, 10)) / 192) * res);

            for (let e = 0; e < keptEvents.length; e++) {
                const ev = keptEvents[e];
                const nextEv = (e + 1 < keptEvents.length) ? keptEvents[e + 1] : null;
                const chord = ev.chord.slice().sort((a, b) => a.fret - b.fret);

                if (isDrums) {
                    const kicks = chord.filter(n => n.fret === 0 || n.rawChartFret === 32);
                    const hands = chord.filter(n => n.fret !== 0 && n.rawChartFret !== 32);

                    if (cfg.drumAllowKick && kicks.length > 0) {
                        const kickOk = !cfg.drumKickStrongOnly || ev.imp >= 3;
                        if (kickOk) {
                            reducedNotes.push({
                                ...kicks[0],
                                fret: 0,
                                rawChartFret: 0,
                                cymbalFlag: null,
                                sustainTicks: 0,
                                sustainSec: 0
                            });
                        }
                    }

                    // Priorizar Snare (1) y Crash (4) sobre Hi-Hat/Toms
                    hands.sort((a, b) => {
                        const score = x => x.fret === 1 ? 5 : (x.fret === 4 && x.cymbalFlag ? 4 : (x.fret === 2 ? 3 : 2));
                        return score(b) - score(a);
                    });

                    // En Hard si hay bombo en un contratiempo, simplificar a 1 mano para comodidad
                    const maxHandsHere = (diffName === 'Hard' && kicks.length > 0 && ev.imp < 2) ? 1 : cfg.drumMaxHands;

                    hands.slice(0, maxHandsHere).forEach(h => {
                        reducedNotes.push({
                            ...h,
                            cymbalFlag: cfg.drumKeepCymbals ? h.cymbalFlag : null,
                            sustainTicks: 0,
                            sustainSec: 0
                        });
                    });
                } else {
                    // Determinar cuantas notas del acorde conservar segun importancia metrica
                    let allowedChordSize = cfg.maxChord;
                    if (ev.imp < (cfg.chordsMinImportance || 0)) {
                        allowedChordSize = 1;
                    }
                    const picked = chord.slice(0, Math.min(allowedChordSize, chord.length));
                    const lead = picked[0];

                    // Mapear traste lider (5 -> maxFret+1) preservando contorno respecto a la nota anterior
                    let rawLead = (lead.fret === 7 && !cfg.allowOpen) ? 0 : lead.fret;
                    let mappedLead;

                    if (rawLead === 7 && cfg.allowOpen) {
                        mappedLead = 7;
                    } else if (cfg.maxFret >= 4) {
                        mappedLead = Math.min(cfg.maxFret, rawLead);
                    } else {
                        // Compresion melodica inteligente: 5 trastes -> 4 trastes (Medium) o 3 trastes (Easy)
                        const scaled = Math.round((rawLead / 4) * cfg.maxFret);
                        if (prevExpertLeadFret === -1 || prevMappedLeadFret === 7) {
                            mappedLead = scaled;
                        } else if (rawLead === prevExpertLeadFret) {
                            mappedLead = prevMappedLeadFret; // Misma nota en Expert => mismo traste!
                        } else if (rawLead > prevExpertLeadFret) {
                            mappedLead = scaled > prevMappedLeadFret
                                ? scaled
                                : Math.min(cfg.maxFret, prevMappedLeadFret + 1);
                        } else {
                            mappedLead = scaled < prevMappedLeadFret
                                ? scaled
                                : Math.max(0, prevMappedLeadFret - 1);
                        }
                    }

                    mappedLead = Math.max(0, Math.min(cfg.maxFret, mappedLead));

                    let finalFrets = [mappedLead];
                    if (picked.length >= 2 && mappedLead !== 7) {
                        const rawSecond = picked[picked.length - 1].fret === 7 ? 1 : picked[picked.length - 1].fret;
                        const gap = Math.max(1, Math.min(2, rawSecond - rawLead));
                        let secondFret = Math.min(cfg.maxFret, mappedLead + gap);
                        if (secondFret === mappedLead) {
                            secondFret = mappedLead > 0 ? mappedLead - 1 : Math.min(cfg.maxFret, mappedLead + 1);
                        }
                        finalFrets = this.normalizeChordFrets([mappedLead, secondFret], cfg.maxFret + 1, cfg.avoidStretch);
                    }

                    // Recorte seguro del sustain contra la siguiente nota REDUCIDA (sin solapamientos!)
                    const baseSustainTicks = Math.max(...picked.map(x => x.sustainTicks || 0));
                    let sustainTicks = baseSustainTicks;
                    if (sustainTicks > 0 && nextEv) {
                        const maxEndSec = Math.max(ev.tSec, nextEv.tSec - gapSec);
                        const maxAllowed = Math.max(0, parsedMidi.secondsToTick(maxEndSec) - ev.tick);
                        sustainTicks = Math.min(sustainTicks, maxAllowed);
                        if (sustainTicks < Math.round(res / 8)) sustainTicks = 0;
                    }
                    const sustainSec = sustainTicks > 0
                        ? Math.max(0, parsedMidi.tickToSeconds(ev.tick + sustainTicks) - ev.tSec)
                        : 0;

                    const isSingle = finalFrets.length === 1;
                    const dtPrev = ev.tick - prevEmittedTick;
                    const isHopo = cfg.allowHopo && isSingle && lead.isHopo && dtPrev > 0 && dtPrev <= hopoThreshold && finalFrets[0] !== prevMappedLeadFret;

                    finalFrets.forEach(f => {
                        reducedNotes.push({
                            tick: ev.tick,
                            fret: f,
                            rawChartFret: f,
                            sustainTicks,
                            timeSec: ev.tSec,
                            sustainSec,
                            isHopo,
                            isTap: false,
                            cymbalFlag: null
                        });
                    });

                    prevExpertLeadFret = rawLead;
                    prevMappedLeadFret = finalFrets[0];
                    prevEmittedTick = ev.tick;
                }
            }

            result[diffName] = {
                notes: reducedNotes,
                starPower: (expertChart.starPower || []).map(sp => ({ ...sp }))
            };
        });

        return result;
    }

    static computeTrackStats(trackData) {
        if (!trackData || !trackData.notes || trackData.notes.length === 0) {
            return { totalNotes: 0, avgNps: 0, peakNps: 0, chordsCount: 0, spCount: 0, maxFretUsed: 0, suggestedTier: 0 };
        }

        const notes = trackData.notes;
        const byTick = new Map();
        let maxFretUsed = 0;
        notes.forEach(n => {
            byTick.set(n.tick, (byTick.get(n.tick) || 0) + 1);
            if (n.fret !== 7 && n.fret > maxFretUsed) maxFretUsed = n.fret;
        });

        let chordsCount = 0;
        byTick.forEach(cnt => { if (cnt > 1) chordsCount++; });

        const firstSec = notes[0].timeSec;
        const lastSec = notes[notes.length - 1].timeSec;
        const activeSpan = Math.max(1, lastSec - firstSec);
        const avgNps = notes.length / activeSpan;

        let peakNps = 0;
        let left = 0;
        for (let right = 0; right < notes.length; right++) {
            while (notes[right].timeSec - notes[left].timeSec > 1.0) left++;
            const countInSec = right - left + 1;
            if (countInSec > peakNps) peakNps = countInSec;
        }

        const score = avgNps * 0.65 + peakNps * 0.35;
        let suggestedTier = 1;
        if (score >= 11) suggestedTier = 6;
        else if (score >= 8.5) suggestedTier = 5;
        else if (score >= 6.0) suggestedTier = 4;
        else if (score >= 4.0) suggestedTier = 3;
        else if (score >= 2.2) suggestedTier = 2;

        return {
            totalNotes: notes.length,
            avgNps: Math.round(avgNps * 10) / 10,
            peakNps,
            chordsCount,
            maxFretUsed,
            spCount: (trackData.starPower || []).length,
            suggestedTier
        };
    }

    /**
     * Resumen comparativo de las 4 dificultades de un instrumento (para mostrar en el Studio!)
     */
    static computeDifficultyBreakdown(instDiffsObj) {
        const out = {};
        ['Easy', 'Medium', 'Hard', 'Expert'].forEach(d => {
            out[d] = this.computeTrackStats(instDiffsObj ? instDiffsObj[d] : null);
        });
        return out;
    }

    static computeAllSuggestedTiers(generatedCharts) {
        const tiers = {
            diffBand: -1, diffGuitar: -1, diffBass: -1, diffRhythm: -1,
            diffGuitarCoop: -1, diffGuitarGhl: -1, diffBassGhl: -1,
            diffDrums: -1, diffDrumsReal: -1, diffKeys: -1,
            diffVocals: -1, diffVocalsHarm: -1, diffDance: -1
        };

        const map = {
            guitar: 'diffGuitar',
            bass: 'diffBass',
            rhythm: 'diffRhythm',
            coop: 'diffGuitarCoop',
            ghl_guitar: 'diffGuitarGhl',
            ghl_bass: 'diffBassGhl',
            drums: 'diffDrums',
            keys: 'diffKeys',
            vocals: 'diffVocals',
            harm1: 'diffVocalsHarm',
            dance: 'diffDance'
        };

        const activeTiers = [];
        Object.entries(generatedCharts || {}).forEach(([instKey, diffsObj]) => {
            const bestDiff = diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy;
            if (!bestDiff || !bestDiff.notes.length) return;
            const st = this.computeTrackStats(bestDiff);
            const targetKey = map[instKey];
            if (targetKey) {
                tiers[targetKey] = st.suggestedTier;
                activeTiers.push(st.suggestedTier);
            }
            if (instKey === 'drums') {
                tiers.diffDrumsReal = st.suggestedTier;
            }
        });

        if (activeTiers.length > 0) {
            tiers.diffBand = Math.round(activeTiers.reduce((a, b) => a + b, 0) / activeTiers.length);
        }

        return tiers;
    }

    /**
     * Genera automaticamente dificultades inferiores (Hard, Medium, Easy) a partir de Expert
     * tanto para charts importados como generados, usando la misma cascada profesional CSC/RBN.
     */
    static generateMissingLowerDifficulties(parsedMidi, generatedCharts, overwriteExisting = false, tuning = {}) {
        if (!parsedMidi || !generatedCharts) return 0;
        let createdCount = 0;

        Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
            const expert = diffsObj.Expert;
            if (!expert || !expert.notes || expert.notes.length === 0) return;

            const cascade = this.buildCascadeFromExpert(parsedMidi, expert, instKey, tuning);
            ['Hard', 'Medium', 'Easy'].forEach(d => {
                if (!overwriteExisting && diffsObj[d] && diffsObj[d].notes && diffsObj[d].notes.length > 0) return;
                diffsObj[d] = cascade[d];
                createdCount++;
            });
        });

        return createdCount;
    }

    static shiftAndRefreshCharts(parsedMidi, generatedCharts, deltaTicks = 0) {
        if (!parsedMidi || !generatedCharts) return;
        const shift = Math.round(deltaTicks || 0);
        Object.values(generatedCharts).forEach(diffsObj => {
            Object.values(diffsObj).forEach(td => {
                (td.notes || []).forEach(n => {
                    if (shift !== 0) n.tick = Math.max(0, n.tick + shift);
                    n.timeSec = parsedMidi.tickToSeconds(n.tick);
                    n.sustainSec = n.sustainTicks > 0
                        ? Math.max(0, parsedMidi.tickToSeconds(n.tick + n.sustainTicks) - n.timeSec)
                        : 0;
                });
                (td.starPower || []).forEach(sp => {
                    if (shift !== 0) sp.tick = Math.max(0, sp.tick + shift);
                    sp.timeSec = parsedMidi.tickToSeconds(sp.tick);
                    sp.endSec = parsedMidi.tickToSeconds(sp.tick + sp.lengthTicks);
                });
            });
        });
    }

    static polishImportedCharts(parsedMidi, generatedCharts, starPowerEveryMeasures = 16, gapMs = 70) {
        if (!parsedMidi || !generatedCharts) return 0;
        const res = parsedMidi.resolution || 480;
        const gapSec = Math.max(0.02, gapMs / 1000);
        let polished = 0;

        Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
            Object.values(diffsObj).forEach(td => {
                const notes = td.notes || [];
                for (let i = 0; i < notes.length; i++) {
                    const n = notes[i];
                    if (n.sustainTicks > 0) {
                        const next = notes.slice(i + 1).find(x => x.tick > n.tick);
                        if (next) {
                            const curSec = parsedMidi.tickToSeconds(n.tick);
                            const nextSec = parsedMidi.tickToSeconds(next.tick);
                            const maxEndTick = Math.max(n.tick, parsedMidi.secondsToTick(Math.max(curSec, nextSec - gapSec)));
                            if (n.tick + n.sustainTicks > maxEndTick) {
                                n.sustainTicks = Math.max(0, maxEndTick - n.tick);
                                if (n.sustainTicks < Math.round(res / 6)) n.sustainTicks = 0;
                                polished++;
                            }
                        }
                    }
                    n.timeSec = parsedMidi.tickToSeconds(n.tick);
                    n.sustainSec = n.sustainTicks > 0 ? Math.max(0, parsedMidi.tickToSeconds(n.tick + n.sustainTicks) - n.timeSec) : 0;
                }

                if ((!td.starPower || td.starPower.length === 0) && starPowerEveryMeasures > 0 && notes.length > 0) {
                    td.starPower = [];
                    this.populateStarPower(parsedMidi, notes, td.starPower, starPowerEveryMeasures);
                }
            });
        });

        return polished;
    }
}

window.CharterEngine = CharterEngine;
