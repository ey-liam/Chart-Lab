/**
 * Chart-Lab - Escritor Binario SMF Tipo 1 (notes.mid) para YARG / Rock Band / Clone Hero
 * Incluye PART VOCALS / HARM1-3 con tubos tonales exactos, slides (+), whistle notes,
 * frases (Nota 105 con margen de seguridad 1/64) y Overdrive (Nota 116).
 * Autor: Ey-Liam
 */
class MidiWriter {
    static encodeVarLen(val) {
        let v = Math.max(0, Math.round(val));
        const bytes = [v & 0x7f];
        v >>= 7;
        while (v > 0) {
            bytes.unshift((v & 0x7f) | 0x80);
            v >>= 7;
        }
        return bytes;
    }

    static strBytes(str) {
        const enc = new TextEncoder();
        return Array.from(enc.encode(str || ''));
    }

    static u16(v) {
        return [(v >> 8) & 0xff, v & 0xff];
    }

    static u32(v) {
        return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
    }

    static buildTrackChunk(events) {
        // Ordenar por tick y prioridad (Note Off antes que Note On en mismo tick, Meta antes de Note On)
        events.sort((a, b) => a.tick - b.tick || a.order - b.order);

        const body = [];
        let lastTick = 0;

        events.forEach(ev => {
            const safeTick = Math.max(lastTick, Math.round(ev.tick));
            const delta = safeTick - lastTick;
            lastTick = safeTick;
            body.push(...this.encodeVarLen(delta));
            body.push(...ev.bytes);
        });

        // End of Track (FF 2F 00)
        body.push(0x00, 0xff, 0x2f, 0x00);

        return [
            ...this.strBytes('MTrk'),
            ...this.u32(body.length),
            ...body
        ];
    }

    static metaEvent(tick, metaType, payloadBytes, order = 1) {
        return {
            tick,
            order,
            bytes: [0xff, metaType, ...this.encodeVarLen(payloadBytes.length), ...payloadBytes]
        };
    }

    static notePair(events, tick, durationTicks, pitch, velocity = 96, channel = 0) {
        const p = Math.max(0, Math.min(127, Math.round(pitch)));
        const dur = Math.max(15, Math.round(durationTicks));
        events.push({ tick, order: 5, bytes: [0x90 | (channel & 0x0f), p, velocity] });
        events.push({ tick: tick + dur, order: 0, bytes: [0x80 | (channel & 0x0f), p, 0] });
    }

    /**
     * Genera un Uint8Array con un archivo notes.mid completo compatible con YARG y Clone Hero
     */
    static buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, meta = {}) {
        const res = parsedMidi ? parsedMidi.resolution : 480;
        const tracksChunks = [];

        // 1. Track 0: Tempo Track
        const tempoEvs = [];
        tempoEvs.push(this.metaEvent(0, 0x03, this.strBytes(meta.name || 'Chart-Lab Song'), 0));

        const timeSigs = (parsedMidi && parsedMidi.timeSignatures && parsedMidi.timeSignatures.length)
            ? parsedMidi.timeSignatures
            : [{ tick: 0, numerator: 4, denominator: 4 }];
        timeSigs.forEach(ts => {
            const denomExp = Math.max(0, Math.round(Math.log2(ts.denominator || 4)));
            tempoEvs.push(this.metaEvent(ts.tick, 0x58, [ts.numerator || 4, denomExp, 24, 8], 1));
        });

        const tempos = (parsedMidi && parsedMidi.tempos && parsedMidi.tempos.length)
            ? parsedMidi.tempos
            : [{ tick: 0, bpm: 120, usPerQuarter: 500000 }];
        tempos.forEach(t => {
            const us = Math.round(60000000 / (t.bpm || 120));
            tempoEvs.push(this.metaEvent(t.tick, 0x51, [(us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff], 2));
        });
        tracksChunks.push(this.buildTrackChunk(tempoEvs));

        // 2. Track 1: EVENTS (Secciones de practica + music_start/end)
        const eventsTrk = [];
        eventsTrk.push(this.metaEvent(0, 0x03, this.strBytes('EVENTS'), 0));
        eventsTrk.push(this.metaEvent(0, 0x01, this.strBytes('[music_start]'), 1));
        (sections || []).forEach(sec => {
            eventsTrk.push(this.metaEvent(sec.tick, 0x01, this.strBytes(`[section ${sec.name}]`), 2));
        });
        const maxTick = parsedMidi ? parsedMidi.maxTick : res * 32;
        eventsTrk.push(this.metaEvent(maxTick + res * 2, 0x01, this.strBytes('[music_end]'), 2));
        tracksChunks.push(this.buildTrackChunk(eventsTrk));

        // 3. Track 2: BEAT (Compases = 12, Pulsos = 13)
        const beatTrk = [];
        beatTrk.push(this.metaEvent(0, 0x03, this.strBytes('BEAT'), 0));
        const totalBeats = Math.ceil((maxTick + res * 4) / res);
        for (let b = 0; b <= totalBeats; b++) {
            this.notePair(beatTrk, b * res, Math.round(res / 4), b % 4 === 0 ? 12 : 13, 96, 0);
        }
        tracksChunks.push(this.buildTrackChunk(beatTrk));

        // 4. Pistas de Instrumentos (Guitar, Bass, Rhythm, Coop, Keys, Drums)
        const diffBaseFret = { Easy: 60, Medium: 72, Hard: 84, Expert: 96 };
        const supportedMidiInsts = ['guitar', 'bass', 'rhythm', 'coop', 'keys', 'drums'];

        supportedMidiInsts.forEach(instKey => {
            const diffsObj = generatedCharts ? generatedCharts[instKey] : null;
            if (!diffsObj) return;
            const instDef = CharterEngine.INSTRUMENTS[instKey];
            if (!instDef || !instDef.midiName) return;

            const trkEvs = [];
            trkEvs.push(this.metaEvent(0, 0x03, this.strBytes(instDef.midiName), 0));

            const emittedSp = new Set();
            const isDrums = instKey === 'drums';
            const proDrumsEnabled = meta.proDrums !== false;

            ['Easy', 'Medium', 'Hard', 'Expert'].forEach(diff => {
                const trackData = diffsObj[diff];
                if (!trackData || !trackData.notes || !trackData.notes.length) return;
                const base = diffBaseFret[diff];

                // En Pro Drums MIDI, los platillos son por defecto; los toms llevan notas 110/111/112
                trackData.notes.forEach(n => {
                    const dur = Math.max(Math.round(res / 8), n.sustainTicks || Math.round(res / 8));
                    if (isDrums) {
                        const raw = n.rawChartFret !== undefined ? n.rawChartFret : n.fret;
                        if (raw === 32 && diff === 'Expert') {
                            this.notePair(trkEvs, n.tick, Math.round(res / 8), 95, 96, 0); // Expert+ double kick
                        } else {
                            const laneOffset = Math.max(0, Math.min(4, raw));
                            this.notePair(trkEvs, n.tick, Math.round(res / 8), base + laneOffset, 96, 0);
                            // Si NO es platillo en Pro Drums para Yellow(2)/Blue(3)/Green(4), escribir marcador de Tom (110/111/112)
                            if (proDrumsEnabled && diff === 'Expert' && !n.cymbalFlag) {
                                if (laneOffset === 2) this.notePair(trkEvs, n.tick, Math.round(res / 8), 110, 96, 0);
                                else if (laneOffset === 3) this.notePair(trkEvs, n.tick, Math.round(res / 8), 111, 96, 0);
                                else if (laneOffset === 4) this.notePair(trkEvs, n.tick, Math.round(res / 8), 112, 96, 0);
                            }
                        }
                    } else {
                        if (n.fret === 7) {
                            // Open note en MIDI (SysEx Phase Shift / CH + nota base)
                            trkEvs.push({
                                tick: n.tick,
                                order: 3,
                                bytes: [0xf0, 0x08, 0x50, 0x53, 0x00, 0x00, diff === 'Expert' ? 0x03 : 0x02, 0x01, 0x01, 0xf7]
                            });
                            this.notePair(trkEvs, n.tick, dur, base, 96, 0);
                            trkEvs.push({
                                tick: n.tick + dur,
                                order: 0,
                                bytes: [0xf0, 0x08, 0x50, 0x53, 0x00, 0x00, diff === 'Expert' ? 0x03 : 0x02, 0x01, 0x00, 0xf7]
                            });
                        } else {
                            const f = Math.max(0, Math.min(4, n.fret));
                            this.notePair(trkEvs, n.tick, dur, base + f, 96, 0);
                        }
                    }
                });

                // Star Power / Overdrive (Nota 116) una sola vez por pista
                if (diff === 'Expert' || emittedSp.size === 0) {
                    (trackData.starPower || []).forEach(sp => {
                        if (!emittedSp.has(sp.tick)) {
                            emittedSp.add(sp.tick);
                            this.notePair(trkEvs, sp.tick, sp.lengthTicks, 116, 96, 0);
                        }
                    });
                }
            });

            tracksChunks.push(this.buildTrackChunk(trkEvs));
        });

        // 5. Pista PART VOCALS (Tubos tonales exactos + slides '+' + whistle notes + frases 105 + OD 116)
        if (vocalNotes && vocalNotes.length > 0) {
            const vEvs = [];
            vEvs.push(this.metaEvent(0, 0x03, this.strBytes('PART VOCALS'), 0));
            vEvs.push(this.metaEvent(0, 0x01, this.strBytes('[play]'), 1));

            const clampRbSafe = meta.vocalClampSafe !== false;

            const sortedV = [...vocalNotes].sort((a, b) => a.tick - b.tick);
            sortedV.forEach(vn => {
                // Rango RBN/YARG seguro: 36 (C1) a 83 (B4); si el usuario desactiva clamp, permite whistle hasta 96 (C6)
                let p = Math.round(vn.pitch);
                if (clampRbSafe) {
                    while (p > 83) p -= 12;
                    while (p < 36) p += 12;
                } else {
                    p = Math.max(36, Math.min(96, p));
                }

                const token = LyricsAligner.formatSyllableToken(vn);
                vEvs.push(this.metaEvent(vn.tick, 0x05, this.strBytes(token), 3));
                this.notePair(vEvs, vn.tick, Math.max(Math.round(res / 16), vn.durationTicks), p, 96, 0);
            });

            // Frases (Nota 105) y Overdrive Vocal (Nota 116)
            (vocalPhrases || []).forEach(ph => {
                const dur = Math.max(res, ph.endTick - ph.startTick);
                this.notePair(vEvs, ph.startTick, dur, 105, 96, 0);
                if (ph.isOverdrive) {
                    this.notePair(vEvs, ph.startTick, dur, 116, 96, 0);
                }
            });

            tracksChunks.push(this.buildTrackChunk(vEvs));
        }

        // Ensamblar encabezado MThd + todos los tracks
        const header = [
            ...this.strBytes('MThd'),
            ...this.u32(6),
            ...this.u16(1), // Formato 1
            ...this.u16(tracksChunks.length),
            ...this.u16(res)
        ];

        const totalBytes = header.length + tracksChunks.reduce((acc, c) => acc + c.length, 0);
        const out = new Uint8Array(totalBytes);
        let offset = 0;
        out.set(header, offset);
        offset += header.length;
        tracksChunks.forEach(chunk => {
            out.set(chunk, offset);
            offset += chunk.length;
        });

        return out;
    }
}

window.MidiWriter = MidiWriter;
