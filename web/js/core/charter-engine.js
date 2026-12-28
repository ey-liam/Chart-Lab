/**
 * Chart-Lab - Motor de Generacion Multi-Instrumento, Sugeridor Inteligente y Calculo de Dificultades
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

    static PRESETS = {
        balanced: {
            name: 'Balanceado (Estandar CH/YARG)',
            frets: '5', maxChords: '2', style: 'balanced', hopoThreshold: '65',
            minSustain: '0.5', starPower: '16', drumPedal: 'pro_single', openNotesMode: 'bass_only', density: '100'
        },
        pop_melodic: {
            name: 'Pop / Melodico (Flujo Vocal y Teclados)',
            frets: '5', maxChords: '2', style: 'melodic', hopoThreshold: '80',
            minSustain: '0.5', starPower: '16', drumPedal: 'pro_single', openNotesMode: 'bass_only', density: '95'
        },
        rock_classic: {
            name: 'Rock Clasico (Acordes y Riffs)',
            frets: '5', maxChords: '3', style: 'rhythmic', hopoThreshold: '65',
            minSustain: '0.5', starPower: '12', drumPedal: 'pro_single', openNotesMode: 'bass_only', density: '100'
        },
        metal_shred: {
            name: 'Metal / Shred (Taps + Doble Pedal)',
            frets: '5', maxChords: '3', style: 'taps', hopoThreshold: '65',
            minSustain: '0.35', starPower: '16', drumPedal: 'pro_double', openNotesMode: 'all_fretted', density: '100'
        },
        casual_easy: {
            name: 'Casual / Principiante (Menos densidad)',
            frets: '5', maxChords: '2', style: 'balanced', hopoThreshold: '80',
            minSustain: '0.75', starPower: '8', drumPedal: 'four_lane', openNotesMode: 'disabled', density: '75'
        }
    };

    /**
     * Analiza todas las pistas del MIDI usando GM Program Change, palabras clave, rango tonal,
     * polifonia, pitch bends y letras incrustadas para sugerir la mejor asignacion global.
     */
    static analyzeAndSuggestTracks(parsedMidi) {
        if (!parsedMidi || !parsedMidi.tracks) return { suggestions: {}, details: {} };

        const candidates = []; // { trackId, inst, score, reason }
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
                const isLeadGtr = gm >= 29; // Overdriven / Distortion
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

            // Bonus por cantidad saludable de notas para distinguir pista principal de relleno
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

            // Top 3 sugerencias por pista para mostrar en la interfaz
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
                reason: ranked[0] ? ranked[0].reason : 'Pista secundaria / acompañamiento'
            };
        });

        // Asignacion global greedy ordenada por mayor puntuacion primero
        candidates.sort((a, b) => b.score - a.score);
        const suggestions = {};
        const assignedTracks = new Set();
        const usedInstruments = new Set();

        // Paso 1: Asignaciones de alta confianza unicas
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
                // Permitir combinar mano izquierda + mano derecha de piano en keys
                const trk = parsedMidi.tracks[c.trackId];
                if (trk && (trk.name.toLowerCase().includes('piano') || trk.name.toLowerCase().includes('key'))) {
                    suggestions[c.trackId] = 'keys';
                    assignedTracks.add(c.trackId);
                }
            }
        });

        // Paso 2: Si no se asigno guitarra lider pero hay pistas disponibles, promover la pista melodica mas rica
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

        // Marcar el resto como 'none'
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
     * Combina notas si varias pistas MIDI apuntan al mismo instrumento y genera las dificultades activas
     */
    static generateAllDifficulties(parsedMidi, trackAssignments, tuning, enabledDiffs = ['Expert', 'Hard', 'Medium', 'Easy']) {
        const generated = {};
        const diffs = Array.isArray(enabledDiffs) && enabledDiffs.length > 0
            ? enabledDiffs
            : ['Expert', 'Hard', 'Medium', 'Easy'];

        // Agrupar notas de todas las pistas MIDI asignadas a cada instrumento
        const mergedByInstrument = {};
        Object.entries(trackAssignments).forEach(([trackIdStr, instKey]) => {
            if (!instKey || instKey === 'none' || !this.INSTRUMENTS[instKey]) return;
            const track = parsedMidi.tracks[parseInt(trackIdStr, 10)];
            if (!track || !track.notes.length) return;

            if (!mergedByInstrument[instKey]) mergedByInstrument[instKey] = [];
            track.notes.forEach(n => mergedByInstrument[instKey].push(n));
        });

        Object.entries(mergedByInstrument).forEach(([instKey, mergedNotes]) => {
            mergedNotes.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
            generated[instKey] = {};

            diffs.forEach(diff => {
                if (instKey === 'drums') {
                    generated[instKey][diff] = this.buildDrumsTrack(parsedMidi, mergedNotes, diff, tuning);
                } else if (instKey === 'dance') {
                    generated[instKey][diff] = this.buildFrettedTrack(parsedMidi, mergedNotes, diff, { ...tuning, frets: 4, maxChords: 2 }, instKey);
                } else {
                    generated[instKey][diff] = this.buildFrettedTrack(parsedMidi, mergedNotes, diff, tuning, instKey);
                }
            });
        });

        return generated;
    }

    static buildFrettedTrack(parsedMidi, rawNotes, difficulty, tuning, instKey) {
        const res = parsedMidi.resolution;
        const isGhl = instKey === 'ghl_guitar' || instKey === 'ghl_bass';

        // Reglas por dificultad basadas en estandares de la comunidad (CSC)
        const diffRules = {
            Expert: { maxFrets: isGhl ? 6 : parseInt(tuning.frets || 5, 10), maxChord: parseInt(tuning.maxChords || 3, 10), quantDiv: 16, densityMult: 1.0 },
            Hard:   { maxFrets: isGhl ? 6 : Math.min(5, parseInt(tuning.frets || 5, 10)), maxChord: Math.min(2, parseInt(tuning.maxChords || 2, 10)), quantDiv: 8, densityMult: 0.85 },
            Medium: { maxFrets: isGhl ? 4 : 4, maxChord: Math.min(2, parseInt(tuning.maxChords || 2, 10)), quantDiv: 4, densityMult: 0.65 },
            Easy:   { maxFrets: isGhl ? 3 : 3, maxChord: 1, quantDiv: 2, densityMult: 0.45 }
        }[difficulty];

        const gridTicks = Math.max(1, Math.round(res / diffRules.quantDiv));
        const userDensity = (parseInt(tuning.density || 100, 10) / 100) * diffRules.densityMult;

        // Agrupar notas por tick cuantizado
        const chordMap = new Map();
        rawNotes.forEach(n => {
            const qTick = Math.round(n.tick / gridTicks) * gridTicks;
            if (!chordMap.has(qTick)) chordMap.set(qTick, []);
            chordMap.get(qTick).push(n);
        });

        const sortedTicks = Array.from(chordMap.keys()).sort((a, b) => a - b);
        const hopoThreshold = Math.round(((parseInt(tuning.hopoThreshold || 65, 10)) / 192) * res);
        const minSustainTicks = Math.round(parseFloat(tuning.minSustain || 0.5) * res);
        const spEveryMeasures = parseInt(tuning.starPower || 16, 10);
        const allowOpen = (tuning.openNotesMode === 'all_fretted') ||
                          (tuning.openNotesMode === 'bass_only' && (instKey === 'bass' || instKey === 'ghl_bass'));

        const chartNotes = [];
        const starPowerPhrases = [];
        let prevLeadPitch = -1;
        let prevLeadFret = 0;
        let prevTick = -999999;

        for (let i = 0; i < sortedTicks.length; i++) {
            const tick = sortedTicks[i];

            if (userDensity < 0.99 && (tick % (res * 4) !== 0)) {
                const hash = ((i * 2654435761) >>> 0) % 100;
                if (hash > userDensity * 100) continue;
            }

            const nextTick = (i + 1 < sortedTicks.length) ? sortedTicks[i + 1] : tick + res * 4;
            const chordNotes = chordMap.get(tick).sort((a, b) => a.pitch - b.pitch);

            // Ventana deslizante de contorno melodico (+-8 eventos)
            let winMin = 127, winMax = 0;
            for (let w = Math.max(0, i - 8); w <= Math.min(sortedTicks.length - 1, i + 8); w++) {
                chordMap.get(sortedTicks[w]).forEach(wn => {
                    if (wn.pitch < winMin) winMin = wn.pitch;
                    if (wn.pitch > winMax) winMax = wn.pitch;
                });
            }
            const span = Math.max(4, winMax - winMin);

            const count = Math.min(diffRules.maxChord, diffRules.maxFrets, chordNotes.length);
            const usedFrets = new Set();

            // Recorte de 70ms antes de la siguiente nota
            const tickTimeSec = parsedMidi.tickToSeconds(tick);
            const nextTimeSec = parsedMidi.tickToSeconds(nextTick);
            const maxEndSec = Math.max(tickTimeSec, nextTimeSec - 0.07);
            const maxSustainTicks = Math.max(0, parsedMidi.secondsToTick(maxEndSec) - tick);

            for (let c = 0; c < count; c++) {
                const raw = chordNotes[c];
                let fret;

                if (allowOpen && difficulty === 'Expert' && count === 1 && raw.pitch === winMin && (i % 5 === 0)) {
                    fret = 7; // Nota abierta
                } else {
                    let norm = (raw.pitch - winMin) / span;
                    if (tuning.style === 'rhythmic') norm = Math.pow(norm, 1.15);
                    fret = Math.round(norm * (diffRules.maxFrets - 1));

                    // Conservar direccion de movimiento melodico
                    if (c === 0 && prevLeadPitch !== -1 && prevLeadFret !== 7) {
                        if (raw.pitch > prevLeadPitch && fret <= prevLeadFret) {
                            fret = Math.min(diffRules.maxFrets - 1, prevLeadFret + 1);
                        } else if (raw.pitch < prevLeadPitch && fret >= prevLeadFret) {
                            fret = Math.max(0, prevLeadFret - 1);
                        } else if (raw.pitch === prevLeadPitch && tuning.style === 'melodic') {
                            fret = Math.min(diffRules.maxFrets - 1, prevLeadFret);
                        }
                    }

                    fret = Math.max(0, Math.min(diffRules.maxFrets - 1, fret));
                    while (usedFrets.has(fret)) {
                        fret = (fret + 1) % diffRules.maxFrets;
                    }
                }

                // Evitar acorde Verde(0) + Naranja(4) en Medium y Hard
                if ((difficulty === 'Medium' || difficulty === 'Hard') && fret === 4 && usedFrets.has(0)) {
                    fret = 3;
                }

                usedFrets.add(fret);

                let sustainTicks = raw.durationTicks >= minSustainTicks ? Math.min(raw.durationTicks, maxSustainTicks) : 0;
                const sustainSec = Math.max(0, parsedMidi.tickToSeconds(tick + sustainTicks) - tickTimeSec);

                const deltaFromPrev = tick - prevTick;
                const isHopo = (count === 1 && deltaFromPrev <= hopoThreshold && fret !== prevLeadFret);
                const isTap = (tuning.style === 'taps' && difficulty === 'Expert' && count === 1 && deltaFromPrev <= hopoThreshold / 2);

                chartNotes.push({
                    tick,
                    fret,
                    sustainTicks,
                    timeSec: tickTimeSec,
                    sustainSec,
                    isHopo,
                    isTap,
                    cymbalFlag: null
                });

                if (c === 0) {
                    prevLeadPitch = raw.pitch;
                    prevLeadFret = fret;
                }
            }

            if (spEveryMeasures > 0) {
                const measureIdx = Math.floor(tick / (res * 4));
                const firstSpMeasure = Math.max(4, Math.floor(spEveryMeasures / 2));
                if (measureIdx >= firstSpMeasure && ((measureIdx - firstSpMeasure) % spEveryMeasures === 0)) {
                    const spStartTick = measureIdx * res * 4;
                    if (!starPowerPhrases.some(sp => Math.abs(sp.tick - spStartTick) < res * 2)) {
                        starPowerPhrases.push({ tick: spStartTick, lengthTicks: res * 4 });
                    }
                }
            }

            prevTick = tick;
        }

        return { notes: chartNotes, starPower: starPowerPhrases };
    }

    static buildDrumsTrack(parsedMidi, rawNotes, difficulty, tuning) {
        const res = parsedMidi.resolution;
        const mode = tuning.drumPedal || 'pro_single';
        const isPro = mode === 'pro_single' || mode === 'pro_double';
        const allowDoubleKick = (mode === 'pro_double' && difficulty === 'Expert');

        const quantDiv = { Expert: 16, Hard: 8, Medium: 4, Easy: 2 }[difficulty];
        const gridTicks = Math.max(1, Math.round(res / quantDiv));
        const seen = new Set();
        const chartNotes = [];
        const starPowerPhrases = [];

        rawNotes.forEach(n => {
            const tick = Math.round(n.tick / gridTicks) * gridTicks;
            if (difficulty === 'Easy' && (tick % res !== 0)) return;

            let lane = 1;
            let cymbalFlag = null;

            if (n.pitch === 35 || n.pitch === 36) {
                if (difficulty === 'Easy') return;
                lane = (allowDoubleKick && n.pitch === 35) ? 32 : 0;
            } else if (n.pitch === 38 || n.pitch === 40 || n.pitch === 37) {
                lane = 1; // Snare
            } else if (n.pitch === 42 || n.pitch === 44 || n.pitch === 46) {
                lane = 2; // Hi-Hat
                if (isPro) cymbalFlag = 66;
            } else if (n.pitch === 48 || n.pitch === 50) {
                lane = 2; // High Tom
            } else if (n.pitch === 51 || n.pitch === 53 || n.pitch === 59) {
                lane = 3; // Ride
                if (isPro) cymbalFlag = 67;
            } else if (n.pitch === 45 || n.pitch === 47) {
                lane = 3; // Mid Tom
            } else if (n.pitch === 49 || n.pitch === 52 || n.pitch === 55 || n.pitch === 57) {
                lane = mode === 'five_lane' ? 5 : 4; // Crash
                if (isPro && mode !== 'five_lane') cymbalFlag = 68;
            } else {
                lane = 4; // Floor Tom
            }

            const key = `${tick}:${lane}`;
            if (!seen.has(key)) {
                seen.add(key);
                chartNotes.push({
                    tick,
                    fret: lane === 32 ? 0 : lane,
                    rawChartFret: lane,
                    sustainTicks: 0,
                    timeSec: parsedMidi.tickToSeconds(tick),
                    sustainSec: 0,
                    isHopo: false,
                    isTap: false,
                    cymbalFlag
                });
            }
        });

        const spEveryMeasures = parseInt(tuning.starPower || 16, 10);
        if (spEveryMeasures > 0 && chartNotes.length > 0) {
            const maxTick = chartNotes[chartNotes.length - 1].tick;
            for (let m = spEveryMeasures; m * res * 4 < maxTick; m += spEveryMeasures) {
                starPowerPhrases.push({ tick: m * res * 4, lengthTicks: res * 4 });
            }
        }

        return { notes: chartNotes, starPower: starPowerPhrases };
    }

    static computeTrackStats(trackData) {
        if (!trackData || !trackData.notes || trackData.notes.length === 0) {
            return { totalNotes: 0, avgNps: 0, peakNps: 0, chordsCount: 0, spCount: 0, suggestedTier: 0 };
        }

        const notes = trackData.notes;
        const byTick = new Map();
        notes.forEach(n => {
            byTick.set(n.tick, (byTick.get(n.tick) || 0) + 1);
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
            while (notes[right].timeSec - notes[left].timeSec > 1.0) {
                left++;
            }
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
            spCount: (trackData.starPower || []).length,
            suggestedTier
        };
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
     * Genera automaticamente dificultades inferiores (Hard, Medium, Easy) a partir de un chart Expert importado
     * respetando estandares CSC (sin naranja en Medium, sin azul/naranja en Easy, reduccion de acordes y densidad).
     */
    static generateMissingLowerDifficulties(parsedMidi, generatedCharts, overwriteExisting = false) {
        if (!parsedMidi || !generatedCharts) return 0;
        const res = parsedMidi.resolution || 480;
        let createdCount = 0;

        Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
            const expert = diffsObj.Expert;
            if (!expert || !expert.notes || expert.notes.length === 0) return;

            const isDrums = instKey === 'drums';
            const isGhl = instKey === 'ghl_guitar' || instKey === 'ghl_bass';

            const configs = [
                { diff: 'Hard',   maxFret: isGhl ? 5 : 4, maxChord: 2, minStep: Math.round(res / 4), allowOpen: false, allowDoubleKick: false },
                { diff: 'Medium', maxFret: 3,             maxChord: 2, minStep: Math.round(res / 2), allowOpen: false, allowDoubleKick: false },
                { diff: 'Easy',   maxFret: 2,             maxChord: 1, minStep: res,                 allowOpen: false, allowDoubleKick: false }
            ];

            configs.forEach(cfg => {
                if (!overwriteExisting && diffsObj[cfg.diff] && diffsObj[cfg.diff].notes && diffsObj[cfg.diff].notes.length > 0) {
                    return;
                }

                // Agrupar notas de Expert por tick
                const byTick = new Map();
                expert.notes.forEach(n => {
                    if (!byTick.has(n.tick)) byTick.set(n.tick, []);
                    byTick.get(n.tick).push(n);
                });

                const sortedTicks = Array.from(byTick.keys()).sort((a, b) => a - b);
                const reduced = [];
                let lastEmittedTick = -999999;

                sortedTicks.forEach(tick => {
                    // Respetar separacion minima por dificultad salvo notas en tiempo fuerte
                    if (tick - lastEmittedTick < cfg.minStep && (tick % res !== 0)) return;

                    let chord = byTick.get(tick).slice().sort((a, b) => a.fret - b.fret);

                    if (isDrums) {
                        if (cfg.diff === 'Easy') {
                            chord = chord.filter(n => n.fret !== 0 && n.rawChartFret !== 32);
                        }
                        if (!cfg.allowDoubleKick) {
                            chord = chord.filter(n => n.rawChartFret !== 32);
                        }
                        if (chord.length === 0) return;
                        const maxHits = cfg.diff === 'Easy' ? 1 : 2;
                        chord.slice(0, maxHits).forEach(n => {
                            reduced.push({ ...n, cymbalFlag: cfg.diff === 'Easy' ? null : n.cymbalFlag });
                        });
                    } else {
                        const used = new Set();
                        let emittedInChord = 0;
                        for (const n of chord) {
                            if (emittedInChord >= cfg.maxChord) break;
                            let f = n.fret;
                            if (f === 7 && !cfg.allowOpen) f = 0;
                            if (f > cfg.maxFret && f !== 7) {
                                f = Math.round((f / 4) * cfg.maxFret);
                            }
                            f = Math.max(0, Math.min(cfg.maxFret, f));
                            while (used.has(f) && used.size <= cfg.maxFret) {
                                f = (f + 1) % (cfg.maxFret + 1);
                            }
                            if (used.has(f)) continue;
                            // Evitar estiramiento Verde+Naranja en Hard
                            if (cfg.diff === 'Hard' && f === 4 && used.has(0)) f = 3;
                            used.add(f);
                            reduced.push({
                                ...n,
                                fret: f,
                                rawChartFret: f,
                                isTap: false
                            });
                            emittedInChord++;
                        }
                    }

                    lastEmittedTick = tick;
                });

                diffsObj[cfg.diff] = {
                    notes: reduced,
                    starPower: (expert.starPower || []).map(sp => ({ ...sp }))
                };
                createdCount++;
            });
        });

        return createdCount;
    }

    /**
     * Desplaza todas las notas y Star Power de un chart importado y recalcula timestamps
     */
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

    /**
     * Aplica recorte limpio de 70ms a sustains y regenera Star Power en charts importados
     */
    static polishImportedCharts(parsedMidi, generatedCharts, starPowerEveryMeasures = 16) {
        if (!parsedMidi || !generatedCharts) return 0;
        const res = parsedMidi.resolution || 480;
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
                            const maxEndTick = Math.max(n.tick, parsedMidi.secondsToTick(Math.max(curSec, nextSec - 0.07)));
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
                    const maxT = notes[notes.length - 1].tick;
                    for (let m = starPowerEveryMeasures; m * res * 4 < maxT; m += starPowerEveryMeasures) {
                        const t = m * res * 4;
                        td.starPower.push({
                            tick: t,
                            lengthTicks: res * 4,
                            timeSec: parsedMidi.tickToSeconds(t),
                            endSec: parsedMidi.tickToSeconds(t + res * 4)
                        });
                    }
                }
            });
        });

        return polished;
    }
}

window.CharterEngine = CharterEngine;
