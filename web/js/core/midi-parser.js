/**
 * Chart-Lab - Decodificador Binario de Archivos MIDI (SMF 0/1) y Motor de Tiempos
 * Autor: Ey-Liam
 */
class MidiParser {
    static GM_INSTRUMENTS = [
        'Acoustic Grand Piano', 'Bright Acoustic Piano', 'Electric Grand Piano', 'Honky-tonk Piano',
        'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavi',
        'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone',
        'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
        'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ',
        'Reed Organ', 'Accordion', 'Harmonica', 'Tango Accordion',
        'Acoustic Guitar (nylon)', 'Acoustic Guitar (steel)', 'Electric Guitar (jazz)', 'Electric Guitar (clean)',
        'Electric Guitar (muted)', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
        'Acoustic Bass', 'Electric Bass (finger)', 'Electric Bass (pick)', 'Fretless Bass',
        'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2',
        'Violin', 'Viola', 'Cello', 'Contrabass',
        'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
        'String Ensemble 1', 'String Ensemble 2', 'SynthStrings 1', 'SynthStrings 2',
        'Choir Aahs', 'Voice Oohs', 'Synth Voice', 'Orchestra Hit',
        'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet',
        'French Horn', 'Brass Section', 'SynthBrass 1', 'SynthBrass 2',
        'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax',
        'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
        'Piccolo', 'Flute', 'Recorder', 'Pan Flute',
        'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
        'Lead 1 (square)', 'Lead 2 (sawtooth)', 'Lead 3 (calliope)', 'Lead 4 (chiff)',
        'Lead 5 (charang)', 'Lead 6 (voice)', 'Lead 7 (fifths)', 'Lead 8 (bass + lead)',
        'Pad 1 (new age)', 'Pad 2 (warm)', 'Pad 3 (polysynth)', 'Pad 4 (choir)',
        'Pad 5 (bowed)', 'Pad 6 (metallic)', 'Pad 7 (halo)', 'Pad 8 (sweep)',
        'FX 1 (rain)', 'FX 2 (soundtrack)', 'FX 3 (crystal)', 'FX 4 (atmosphere)',
        'FX 5 (brightness)', 'FX 6 (goblins)', 'FX 7 (echoes)', 'FX 8 (sci-fi)',
        'Sitar', 'Banjo', 'Shamisen', 'Koto',
        'Kalimba', 'Bag pipe', 'Fiddle', 'Shanai',
        'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock',
        'Taiko Drum', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
        'Guitar Fret Noise', 'Breath Noise', 'Seashore', 'Bird Tweet',
        'Telephone Ring', 'Helicopter', 'Applause', 'Gunshot'
    ];

    static sanitizeText(str) {
        if (!str) return '';
        return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
    }

    static getGmInstrumentName(program, isPercussion = false) {
        if (isPercussion) return 'Percusion / Bateria (GM Ch.10)';
        if (program === null || program === undefined || program < 0 || program > 127) return 'Sin programa GM';
        return this.GM_INSTRUMENTS[program] || `GM #${program}`;
    }

    static attachTimeHelpers(midiObj) {
        const res = midiObj.resolution || 480;

        midiObj.rebuildTempoMap = () => {
            if (!midiObj.tempos || midiObj.tempos.length === 0) {
                midiObj.tempos = [{ tick: 0, usPerQuarter: 500000, bpm: 120, timeSec: 0 }];
            }
            midiObj.tempos.sort((a, b) => a.tick - b.tick);

            // Deduplicar ticks exactos manteniendo el ultimo cambio
            const dedup = [];
            midiObj.tempos.forEach(te => {
                const safeBpm = Math.max(20, Math.min(400, parseFloat(te.bpm) || 120));
                const usPerQuarter = Math.round(60000000 / safeBpm);
                const item = {
                    tick: Math.max(0, Math.round(te.tick || 0)),
                    bpm: Math.round(safeBpm * 1000) / 1000,
                    usPerQuarter,
                    timeSec: 0
                };
                if (dedup.length > 0 && dedup[dedup.length - 1].tick === item.tick) {
                    dedup[dedup.length - 1] = item;
                } else {
                    dedup.push(item);
                }
            });

            if (dedup[0].tick !== 0) {
                dedup.unshift({ tick: 0, bpm: dedup[0].bpm, usPerQuarter: dedup[0].usPerQuarter, timeSec: 0 });
            }

            dedup[0].timeSec = 0;
            for (let i = 1; i < dedup.length; i++) {
                const prev = dedup[i - 1];
                const deltaTicks = dedup[i].tick - prev.tick;
                dedup[i].timeSec = prev.timeSec + (deltaTicks / res) * (prev.usPerQuarter / 1000000);
            }
            midiObj.tempos = dedup;

            if (!midiObj.timeSignatures || midiObj.timeSignatures.length === 0) {
                midiObj.timeSignatures = [{ tick: 0, numerator: 4, denominator: 4 }];
            }
            midiObj.timeSignatures.sort((a, b) => a.tick - b.tick);
            if (midiObj.timeSignatures[0].tick !== 0) {
                midiObj.timeSignatures.unshift({ tick: 0, numerator: 4, denominator: 4 });
            }
        };

        midiObj.tickToSeconds = (targetTick) => {
            const tempos = midiObj.tempos;
            let active = tempos[0];
            for (let i = 1; i < tempos.length; i++) {
                if (tempos[i].tick <= targetTick) active = tempos[i];
                else break;
            }
            const remTicks = Math.max(0, targetTick - active.tick);
            return active.timeSec + (remTicks / res) * (active.usPerQuarter / 1000000);
        };

        midiObj.secondsToTick = (targetSec) => {
            const tempos = midiObj.tempos;
            const safeSec = Math.max(0, targetSec);
            let active = tempos[0];
            for (let i = 1; i < tempos.length; i++) {
                if (tempos[i].timeSec <= safeSec) active = tempos[i];
                else break;
            }
            const remSec = Math.max(0, safeSec - active.timeSec);
            const beats = remSec / (active.usPerQuarter / 1000000);
            return Math.round(active.tick + beats * res);
        };

        midiObj.scaleAllTempos = (factor) => {
            midiObj.tempos.forEach(t => {
                t.bpm = Math.max(25, Math.min(360, Math.round(t.bpm * factor * 1000) / 1000));
            });
            midiObj.rebuildTempoMap();
        };

        midiObj.flattenTempo = (targetBpm) => {
            const bpm = Math.max(25, Math.min(360, parseFloat(targetBpm) || 120));
            midiObj.tempos = [{ tick: 0, bpm, usPerQuarter: Math.round(60000000 / bpm), timeSec: 0 }];
            midiObj.rebuildTempoMap();
        };

        midiObj.shiftAllTicks = (deltaTicks) => {
            const shift = Math.round(deltaTicks);
            if (shift === 0) return 0;

            // Verificar que ninguna nota baje de tick 0
            let minTick = Infinity;
            midiObj.tracks.forEach(trk => {
                if (trk.notes.length > 0 && trk.notes[0].tick < minTick) {
                    minTick = trk.notes[0].tick;
                }
            });
            const actualShift = (minTick !== Infinity && minTick + shift < 0) ? -minTick : shift;
            if (actualShift === 0) return 0;

            midiObj.tracks.forEach(trk => {
                trk.notes.forEach(n => { n.tick = Math.max(0, n.tick + actualShift); });
                (trk.pitchBends || []).forEach(pb => { pb.tick = Math.max(0, pb.tick + actualShift); });
                (trk.modulations || []).forEach(mc => { mc.tick = Math.max(0, mc.tick + actualShift); });
            });

            (midiObj.embeddedLyrics || []).forEach(l => { l.tick = Math.max(0, l.tick + actualShift); });
            (midiObj.markers || []).forEach(m => { m.tick = Math.max(0, m.tick + actualShift); });

            midiObj.tempos.forEach((t, idx) => {
                if (idx > 0) t.tick = Math.max(1, t.tick + actualShift);
            });
            midiObj.timeSignatures.forEach((ts, idx) => {
                if (idx > 0) ts.tick = Math.max(1, ts.tick + actualShift);
            });

            midiObj.maxTick = Math.max(res * 4, (midiObj.maxTick || 0) + actualShift);
            midiObj.leadInTicks = (midiObj.leadInTicks || 0) + actualShift;
            midiObj.rebuildTempoMap();
            return actualShift;
        };

        midiObj.getFirstNoteTick = () => {
            let minT = Infinity;
            midiObj.tracks.forEach(t => {
                if (t.notes.length && t.notes[0].tick < minT) minT = t.notes[0].tick;
            });
            return minT === Infinity ? 0 : minT;
        };

        midiObj.getDurationSeconds = () => {
            return midiObj.tickToSeconds(midiObj.maxTick || res * 16);
        };

        midiObj.rebuildTempoMap();
        return midiObj;
    }

    static parseArrayBuffer(buffer) {
        const view = new DataView(buffer);
        let pos = 0;

        const readString = (len) => {
            const bytes = new Uint8Array(Math.min(len, Math.max(0, view.byteLength - pos)));
            for (let i = 0; i < bytes.length; i++) {
                bytes[i] = view.getUint8(pos++);
            }
            try {
                return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
            } catch (e) {
                let s = '';
                for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
                return s;
            }
        };

        const readVarLen = () => {
            let value = 0;
            while (pos < view.byteLength) {
                const b = view.getUint8(pos++);
                value = (value << 7) | (b & 0x7f);
                if ((b & 0x80) === 0) break;
            }
            return value;
        };

        const magic = readString(4);
        if (magic !== 'MThd') {
            throw new Error('Encabezado MIDI invalido: no se encontro MThd.');
        }

        const hdrLen = view.getUint32(pos);
        pos += 4;
        const formatType = view.getUint16(pos);
        const numTracks = view.getUint16(pos + 2);
        const timeDivision = view.getUint16(pos + 4);
        pos += hdrLen;

        const resolution = (timeDivision & 0x8000) ? 480 : timeDivision;
        const tempoEvents = [];
        const timeSignatures = [];
        const embeddedLyrics = [];
        const markers = [];
        const headerTexts = [];
        let copyright = '';
        let sequenceTitle = '';
        const rawTracks = [];
        let maxTick = 0;

        for (let t = 0; t < numTracks && pos < view.byteLength; t++) {
            const trkMagic = readString(4);
            if (trkMagic !== 'MTrk') break;

            const trkLength = view.getUint32(pos);
            pos += 4;
            const trkEnd = Math.min(view.byteLength, pos + trkLength);

            let tick = 0;
            let runningStatus = 0;
            let trackName = '';
            const activeNotes = new Map();
            const notes = [];
            const pitchBends = [];
            const modulations = [];
            const channelCounts = new Array(16).fill(0);
            const channelPrograms = new Map();
            const trackLyrics = [];

            while (pos < trkEnd) {
                const delta = readVarLen();
                tick += delta;
                if (tick > maxTick) maxTick = tick;

                let status = view.getUint8(pos);
                if (status < 0x80) {
                    status = runningStatus;
                } else {
                    pos++;
                    if (status < 0xf0) runningStatus = status;
                }

                const eventType = status & 0xf0;
                const channel = status & 0x0f;

                if (eventType === 0x90 || eventType === 0x80) {
                    const pitch = view.getUint8(pos++);
                    const velocity = view.getUint8(pos++);
                    const key = `${channel}:${pitch}`;

                    if (eventType === 0x90 && velocity > 0) {
                        if (activeNotes.has(key)) {
                            const prevStart = activeNotes.get(key);
                            notes.push({
                                tick: prevStart.tick,
                                durationTicks: Math.max(1, tick - prevStart.tick),
                                pitch: prevStart.pitch,
                                velocity: prevStart.velocity,
                                channel: prevStart.channel
                            });
                        }
                        activeNotes.set(key, { tick, pitch, velocity, channel });
                        channelCounts[channel]++;
                    } else if (activeNotes.has(key)) {
                        const startObj = activeNotes.get(key);
                        activeNotes.delete(key);
                        notes.push({
                            tick: startObj.tick,
                            durationTicks: Math.max(1, tick - startObj.tick),
                            pitch: startObj.pitch,
                            velocity: startObj.velocity,
                            channel: startObj.channel
                        });
                    }
                } else if (eventType === 0xa0) {
                    pos += 2;
                } else if (eventType === 0xb0) {
                    const cc = view.getUint8(pos++);
                    const val = view.getUint8(pos++);
                    if (cc === 1) {
                        modulations.push({ tick, channel, value: val });
                    }
                } else if (eventType === 0xc0) {
                    const program = view.getUint8(pos++);
                    if (!channelPrograms.has(channel)) {
                        channelPrograms.set(channel, program);
                    }
                } else if (eventType === 0xd0) {
                    pos += 1;
                } else if (eventType === 0xe0) {
                    const lsb = view.getUint8(pos++);
                    const msb = view.getUint8(pos++);
                    const raw14 = (msb << 7) | lsb;
                    const normalized = (raw14 - 8192) / 8192; // -1.0 a +1.0 (por defecto +/- 2 semitonos)
                    pitchBends.push({ tick, channel, normalized, semitones: normalized * 2 });
                } else if (status === 0xff) {
                    const metaType = view.getUint8(pos++);
                    const metaLen = readVarLen();
                    const metaEnd = Math.min(trkEnd, pos + metaLen);

                    if (metaType === 0x02) {
                        const cp = this.sanitizeText(readString(metaLen));
                        if (cp) copyright = cp;
                    } else if (metaType === 0x03) {
                        const txt = this.sanitizeText(readString(metaLen));
                        if (txt) {
                            if (t === 0 && !sequenceTitle) sequenceTitle = txt;
                            if (!trackName) trackName = txt;
                        }
                    } else if (metaType === 0x04) {
                        const instTxt = this.sanitizeText(readString(metaLen));
                        if (instTxt && !trackName) trackName = instTxt;
                    } else if (metaType === 0x05) {
                        const txt = this.sanitizeText(readString(metaLen));
                        if (txt && !txt.startsWith('[') && !txt.startsWith('@')) {
                            embeddedLyrics.push({ tick, text: txt, trackRawIndex: t });
                            trackLyrics.push({ tick, text: txt });
                        }
                    } else if (metaType === 0x01) {
                        const txt = this.sanitizeText(readString(metaLen));
                        if (txt) {
                            if (tick === 0 && headerTexts.length < 8) headerTexts.push(txt);
                            else if (!txt.startsWith('[') && !txt.startsWith('@') && txt.length <= 40) {
                                embeddedLyrics.push({ tick, text: txt, trackRawIndex: t });
                                trackLyrics.push({ tick, text: txt });
                            }
                        }
                    } else if (metaType === 0x06) {
                        const mk = this.sanitizeText(readString(metaLen));
                        if (mk) markers.push({ tick, name: mk });
                    } else if (metaType === 0x51 && metaLen === 3) {
                        const usPerQuarter =
                            (view.getUint8(pos) << 16) |
                            (view.getUint8(pos + 1) << 8) |
                            view.getUint8(pos + 2);
                        const bpm = Math.round((60000000 / usPerQuarter) * 1000) / 1000;
                        tempoEvents.push({ tick, usPerQuarter, bpm });
                    } else if (metaType === 0x58 && metaLen >= 2) {
                        const num = view.getUint8(pos);
                        const den = Math.pow(2, view.getUint8(pos + 1));
                        timeSignatures.push({ tick, numerator: num, denominator: den });
                    }
                    pos = metaEnd;
                } else if (status === 0xf0 || status === 0xf7) {
                    const sysexLen = readVarLen();
                    pos += sysexLen;
                } else {
                    break;
                }
            }

            // Cerrar notas colgadas al final de la pista
            activeNotes.forEach(startObj => {
                notes.push({
                    tick: startObj.tick,
                    durationTicks: Math.max(1, Math.min(resolution * 2, tick - startObj.tick)),
                    pitch: startObj.pitch,
                    velocity: startObj.velocity,
                    channel: startObj.channel
                });
            });

            pos = trkEnd;

            if (notes.length > 0) {
                notes.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
                const dominantChannel = channelCounts.indexOf(Math.max(...channelCounts));
                const gmProgram = channelPrograms.has(dominantChannel)
                    ? channelPrograms.get(dominantChannel)
                    : (channelPrograms.size > 0 ? Array.from(channelPrograms.values())[0] : null);

                rawTracks.push(this.buildTrackSummary(
                    rawTracks.length,
                    trackName || (dominantChannel === 9 ? 'Bateria' : `Pista ${t + 1}`),
                    dominantChannel,
                    gmProgram,
                    notes,
                    pitchBends,
                    modulations,
                    trackLyrics
                ));
            }
        }

        // Separar Formato 0 por canal si es una sola pista con varios canales
        let finalTracks = rawTracks;
        if (rawTracks.length === 1 && formatType === 0) {
            const byChan = new Map();
            rawTracks[0].notes.forEach(n => {
                if (!byChan.has(n.channel)) byChan.set(n.channel, []);
                byChan.get(n.channel).push(n);
            });
            if (byChan.size > 1) {
                finalTracks = [];
                byChan.forEach((chNotes, ch) => {
                    const chBends = (rawTracks[0].pitchBends || []).filter(pb => pb.channel === ch);
                    const chMods = (rawTracks[0].modulations || []).filter(mc => mc.channel === ch);
                    finalTracks.push(this.buildTrackSummary(
                        finalTracks.length,
                        ch === 9 ? 'Percusion Canal 10' : `Canal MIDI ${ch + 1}`,
                        ch,
                        null,
                        chNotes,
                        chBends,
                        chMods,
                        []
                    ));
                });
            }
        }

        if (tempoEvents.length === 0) {
            tempoEvents.push({ tick: 0, usPerQuarter: 500000, bpm: 120 });
        }
        if (timeSignatures.length === 0) {
            timeSignatures.push({ tick: 0, numerator: 4, denominator: 4 });
        }

        embeddedLyrics.sort((a, b) => a.tick - b.tick);
        markers.sort((a, b) => a.tick - b.tick);

        const midiObj = {
            formatType,
            resolution,
            maxTick: Math.max(resolution * 4, maxTick),
            leadInTicks: 0,
            tempos: tempoEvents,
            timeSignatures,
            embeddedLyrics,
            markers,
            metaInfo: {
                sequenceTitle,
                copyright,
                headerTexts
            },
            tracks: finalTracks
        };

        return this.attachTimeHelpers(midiObj);
    }

    static buildTrackSummary(id, name, channel, gmProgram, notes, pitchBends, modulations, trackLyrics) {
        let minPitch = 127;
        let maxPitch = 0;
        let pitchSum = 0;
        const ticksCount = new Map();

        notes.forEach(n => {
            if (n.pitch < minPitch) minPitch = n.pitch;
            if (n.pitch > maxPitch) maxPitch = n.pitch;
            pitchSum += n.pitch;
            const bucket = Math.round(n.tick / 15) * 15;
            ticksCount.set(bucket, (ticksCount.get(bucket) || 0) + 1);
        });

        let chordBuckets = 0;
        ticksCount.forEach(cnt => { if (cnt > 1) chordBuckets++; });
        const polyphonyRatio = ticksCount.size > 0 ? chordBuckets / ticksCount.size : 0;
        const avgPitch = notes.length > 0 ? Math.round(pitchSum / notes.length) : 60;
        const isPercussion = channel === 9;

        return {
            id,
            name: this.sanitizeText(name) || `Pista ${id + 1}`,
            channel,
            isPercussion,
            gmProgram,
            gmName: this.getGmInstrumentName(gmProgram, isPercussion),
            notes,
            pitchBends: pitchBends || [],
            modulations: modulations || [],
            hasEmbeddedLyrics: (trackLyrics || []).length > 0,
            minPitch,
            maxPitch,
            avgPitch,
            polyphonyRatio: Math.round(polyphonyRatio * 100) / 100
        };
    }

    /**
     * Genera un archivo MIDI procedural completo en memoria para probar toda la suite al instante
     */
    static createDemoSong() {
        const res = 480;
        const bpm = 124;
        const totalMeasures = 16;
        const maxTick = totalMeasures * res * 4;

        const guitarNotes = [];
        const bassNotes = [];
        const drumNotes = [];
        const keysNotes = [];
        const vocalNotes = [];
        const vocalBends = [];

        const chordProg = [
            [45, 52, 57, 60], // Am
            [41, 48, 53, 57], // F
            [48, 55, 60, 64], // C
            [43, 50, 55, 59]  // G
        ];
        const riffPattern = [0, 3, 5, 7, 10, 7, 5, 3];

        for (let m = 0; m < totalMeasures; m++) {
            const mTick = m * res * 4;
            const chord = chordProg[m % 4];
            const rootBass = chord[0] - 12;

            // Guitarra: acordes + riff melodico en corcheas
            for (let step = 0; step < 8; step++) {
                const t = mTick + step * (res / 2);
                if (m >= 8 && m < 12) {
                    // Estribillo con acordes
                    if (step % 2 === 0) {
                        guitarNotes.push({ tick: t, durationTicks: res * 0.85, pitch: chord[1] + 12, velocity: 105, channel: 0 });
                        guitarNotes.push({ tick: t, durationTicks: res * 0.85, pitch: chord[2] + 12, velocity: 100, channel: 0 });
                    }
                } else {
                    const p = chord[1] + 12 + riffPattern[step % riffPattern.length];
                    guitarNotes.push({ tick: t, durationTicks: res * 0.42, pitch: p, velocity: 98, channel: 0 });
                }
            }

            // Bajo
            for (let b = 0; b < 4; b++) {
                const t = mTick + b * res;
                bassNotes.push({ tick: t, durationTicks: res * 0.75, pitch: rootBass + (b === 3 ? 2 : 0), velocity: 102, channel: 1 });
            }

            // Teclados (acordes sostenidos)
            chord.forEach(p => {
                keysNotes.push({ tick: mTick, durationTicks: res * 3.5, pitch: p + 12, velocity: 82, channel: 2 });
            });

            // Bateria Pro (Kick 36, Snare 38, Hi-Hat 42, Crash 49)
            for (let s = 0; s < 8; s++) {
                const t = mTick + s * (res / 2);
                if (s === 0 && m % 4 === 0) {
                    drumNotes.push({ tick: t, durationTicks: 120, pitch: 49, velocity: 112, channel: 9 });
                } else {
                    drumNotes.push({ tick: t, durationTicks: 120, pitch: 42, velocity: 85, channel: 9 });
                }
                if (s === 0 || s === 4 || (s === 5 && m % 2 === 1)) {
                    drumNotes.push({ tick: t, durationTicks: 120, pitch: 36, velocity: 110, channel: 9 });
                }
                if (s === 2 || s === 6) {
                    drumNotes.push({ tick: t, durationTicks: 120, pitch: 38, velocity: 108, channel: 9 });
                }
            }

            // Voz con pausas naturales de 1.4 pulsos entre frases, slides, vibrato y Whistle Note (compas 11)
            if (m >= 2 && m < 13) {
                const phraseBase = 69 + (m % 4 === 2 ? 3 : 0);
                if (m === 10) {
                    // Whistle climax con slide ascendente (A4 -> E5 -> D6 Whistle)
                    vocalNotes.push({ tick: mTick, durationTicks: Math.round(res * 0.9), pitch: 76, velocity: 105, channel: 3 });
                    vocalNotes.push({ tick: mTick + Math.round(res * 1.1), durationTicks: Math.round(res * 1.55), pitch: 86, velocity: 112, channel: 3 });
                    vocalBends.push({ tick: mTick + Math.round(res * 1.0), channel: 3, normalized: 0.75, semitones: 1.5 });
                } else {
                    const phrasePattern = (m % 2 === 1)
                        ? [0, 0.45, 0.90, 1.35, 1.80, 2.25] // 6 silabas
                        : [0, 0.50, 1.00, 1.50, 2.00];      // 5 silabas
                    const pitches = [phraseBase, phraseBase + 2, phraseBase + 4, phraseBase + 2, phraseBase, phraseBase - 1];
                    phrasePattern.forEach((off, idx) => {
                        const isLast = (idx === phrasePattern.length - 1);
                        const nt = Math.round(mTick + off * res);
                        const dur = isLast ? Math.round(res * 0.52) : Math.round(res * 0.36);
                        vocalNotes.push({ tick: nt, durationTicks: dur, pitch: pitches[idx % pitches.length], velocity: 98, channel: 3 });
                        if (isLast && m % 2 === 0) {
                            for (let k = 0; k < 4; k++) {
                                vocalBends.push({
                                    tick: nt + Math.round((dur / 4) * k),
                                    channel: 3,
                                    normalized: k % 2 === 0 ? 0.35 : -0.35,
                                    semitones: k % 2 === 0 ? 0.7 : -0.7
                                });
                            }
                        }
                    });
                }
            }
        }

        const tracks = [
            this.buildTrackSummary(0, 'Lead Guitar', 0, 29, guitarNotes, [], [], []),
            this.buildTrackSummary(1, 'Electric Bass', 1, 33, bassNotes, [], [], []),
            this.buildTrackSummary(2, 'Synth Keys', 2, 4, keysNotes, [], [], []),
            this.buildTrackSummary(3, 'Lead Vocals', 3, 53, vocalNotes, vocalBends, [], []),
            this.buildTrackSummary(4, 'Drum Kit', 9, 0, drumNotes, [], [], [])
        ];

        const midiObj = {
            formatType: 1,
            resolution: res,
            maxTick,
            leadInTicks: 0,
            tempos: [{ tick: 0, bpm, usPerQuarter: Math.round(60000000 / bpm) }],
            timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
            embeddedLyrics: [],
            markers: [
                { tick: 0, name: 'Intro' },
                { tick: 2 * res * 4, name: 'Verse 1' },
                { tick: 8 * res * 4, name: 'Chorus 1' },
                { tick: 12 * res * 4, name: 'Outro' }
            ],
            metaInfo: {
                sequenceTitle: 'Neon Horizon (Demo)',
                copyright: 'Chart-Lab Studio Demo',
                headerTexts: []
            },
            tracks,
            demoLyrics:
                'Lu- ces de ne- on\n' +
                'bri- llan en la no- che\n' +
                'si- gue el rit- mo hoy\n' +
                'su- be has- ta el cie- lo\n' +
                'sien- te el pul- so fiel\n' +
                'en ca- da a- cor- de\n' +
                'can- ta sin pa- rar\n' +
                'has- ta el al- ba hoy\n' +
                'ah + oh\n' +
                'vue- la al- to en luz\n' +
                'bril- la sin fi- nal'
        };

        return this.attachTimeHelpers(midiObj);
    }

    static pitchToNoteName(pitch) {
        const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const oct = Math.floor(pitch / 12) - 1;
        return `${names[pitch % 12]}${oct}`;
    }
}

window.MidiParser = MidiParser;
