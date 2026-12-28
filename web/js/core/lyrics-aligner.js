/**
 * Chart-Lab - Motor Vocal Pro: Silabificacion Fonetica, Slides (+), Whistle Notes, Vibrato, LRC y Frases RBN
 * Autor: Ey-Liam
 */
class LyricsAligner {
    static _nextNoteId = 1;

    static makeId() {
        return this._nextNoteId++;
    }

    /**
     * Silabificacion heuristica bilingue (Espanol / Ingles) respetando modificadores RBN (#, ^, +, =, %)
     */
    static syllabifyWord(word) {
        if (!word) return [];
        const trimmed = word.trim();
        if (!trimmed) return [];
        if (trimmed === '+') return ['+'];

        if (trimmed.includes('-')) {
            const trailingDash = trimmed.endsWith('-');
            const splitParts = trimmed.split('-').filter(Boolean);
            return splitParts.map((part, idx, arr) =>
                (idx < arr.length - 1 || trailingDash) ? `${part}-` : part
            );
        }

        // Extraer modificadores al final (#, ^, %, +)
        let suffix = '';
        let clean = trimmed;
        while (clean.length > 1 && ['%', '#', '^', '+'].includes(clean.slice(-1))) {
            suffix = clean.slice(-1) + suffix;
            clean = clean.slice(0, -1);
        }

        if (clean.length <= 3) return [clean + suffix];

        const parts = clean.match(/[^aeiouáéíóúü]*[aeiouáéíóúü]+(?:[^aeiouáéíóúü]*(?=[aeiouáéíóúü]|$)|[^aeiouáéíóúü]+$)/gi);
        if (!parts || parts.length <= 1) return [clean + suffix];

        // En RBN, si una palabra multi-silaba es talkie (#/^), cada silaba lleva el modificador
        const isTalkie = suffix.includes('#') || suffix.includes('^');
        const talkieSym = suffix.includes('^') ? '^' : (suffix.includes('#') ? '#' : '');
        const trailingRest = suffix.replace(/[#\^]/g, '');

        return parts.map((p, i) => {
            const isLast = (i === parts.length - 1);
            if (isTalkie) {
                return isLast ? `${p}${talkieSym}${trailingRest}` : `${p}-${talkieSym}`;
            }
            return isLast ? `${p}${suffix}` : `${p}-`;
        });
    }

    static tokenizeTextToLines(rawText, mode = 'syllables') {
        const lines = (rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        return lines.map(line => {
            // Eliminar timestamps LRC si el usuario pego un archivo .lrc sin usar el boton LRC
            const stripped = line.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
            if (!stripped) return [];
            const words = stripped.split(/\s+/).filter(Boolean);
            if (mode === 'words') return words;
            if (mode === 'manual') {
                const tokens = [];
                words.forEach(w => {
                    if (w === '+') {
                        tokens.push('+');
                    } else if (w.includes('-')) {
                        const sp = w.split('-').filter(Boolean);
                        sp.forEach((s, idx) => tokens.push(idx < sp.length - 1 ? `${s}-` : s));
                    } else {
                        tokens.push(w);
                    }
                });
                return tokens;
            }
            const syllables = [];
            words.forEach(w => {
                this.syllabifyWord(w).forEach(s => syllables.push(s));
            });
            return syllables;
        }).filter(arr => arr.length > 0);
    }

    static previewSyllableBreakdown(rawText, mode = 'syllables') {
        const lines = this.tokenizeTextToLines(rawText, mode);
        return lines.map(tokens => tokens.join(' ')).join('\n');
    }

    /**
     * Formatea la silaba exacta para exportacion RBN / YARG / Clone Hero
     */
    static formatSyllableToken(note) {
        if (note.isSlide) return '+';

        let base = (note.syllable || 'la').trim();
        if (!base) base = 'la';

        // Limpiar sufijos previos para reconstruirlos en el orden RBN correcto (- antes de #/^, % al final)
        let hasHyphen = base.endsWith('-') || base.includes('-#') || base.includes('-^');
        let hasEquals = base.endsWith('=');
        base = base.replace(/[#\^%]+$/g, '').replace(/-$/, '').replace(/=$/, '');

        let out = base;
        if (hasEquals) out += '=';
        else if (hasHyphen) out += '-';

        if (note.isLenientTalkie) out += '^';
        else if (note.isTalkie) out += '#';

        if (note.hasRangeDivider) out += '%';
        return out;
    }

    /**
     * Extrae notas vocales editables desde una pista MIDI analizando pitch bends,
     * vibrato, melismas (slides) y registro agudo (whistle notes).
     */
    static extractVocalNotesFromTrack(parsedMidi, track, options = {}) {
        if (!parsedMidi || !track || !track.notes || !track.notes.length) return [];

        const res = parsedMidi.resolution || 480;
        const detectBends = options.detectBends !== false;
        const detectWhistles = options.detectWhistles !== false;
        const vibratoMode = options.vibratoMode || 'preserve_slides'; // 'preserve_slides' | 'smooth_rbn'
        const slideGapTicks = Math.max(8, Math.round(res / 16)); // ~1/64 de compas

        // Hacer monofonica la pista vocal (quedarse con la nota mas aguda si hay solapamiento)
        const sortedRaw = [...track.notes].sort((a, b) => a.tick - b.tick || b.pitch - a.pitch);
        const monoNotes = [];
        sortedRaw.forEach(n => {
            if (monoNotes.length > 0) {
                const prev = monoNotes[monoNotes.length - 1];
                if (n.tick === prev.tick) return; // descartar armonias simultaneas en linea principal
                if (prev.tick + prev.durationTicks > n.tick - slideGapTicks) {
                    prev.durationTicks = Math.max(Math.round(res / 16), n.tick - prev.tick - slideGapTicks);
                }
            }
            monoNotes.push({ ...n });
        });

        const bends = track.pitchBends || [];
        let bendIdx = 0;
        const vocalNotes = [];

        monoNotes.forEach((n, idx) => {
            const noteStart = n.tick;
            const noteEnd = n.tick + n.durationTicks;

            // Recoger pitch bends que caen dentro de esta nota
            while (bendIdx < bends.length && bends[bendIdx].tick < noteStart) bendIdx++;
            const noteBends = [];
            let bi = bendIdx;
            while (bi < bends.length && bends[bi].tick <= noteEnd) {
                noteBends.push(bends[bi]);
                bi++;
            }

            // Analizar si hay oscilacion de vibrato o slide sostenido por pitch bend
            let signFlips = 0;
            let lastSign = 0;
            let maxBendSemi = 0;
            let endBendSemi = 0;
            noteBends.forEach(b => {
                const s = b.semitones || 0;
                if (Math.abs(s) > Math.abs(maxBendSemi)) maxBendSemi = s;
                endBendSemi = s;
                const sign = s > 0.2 ? 1 : (s < -0.2 ? -1 : 0);
                if (sign !== 0 && lastSign !== 0 && sign !== lastSign) signFlips++;
                if (sign !== 0) lastSign = sign;
            });

            const hasVibrato = signFlips >= 3 && n.durationTicks >= res * 0.75;
            const hasSlideBend = detectBends && !hasVibrato && Math.abs(maxBendSemi) >= 0.85 && n.durationTicks >= res * 0.5;
            const isWhistle = detectWhistles && n.pitch >= 82;

            // Si tiene slide claro por pitch bend, dividir en 2 tubos conectados (+)
            if (hasSlideBend && noteBends.length >= 2) {
                const peakBend = noteBends.reduce((best, cur) =>
                    Math.abs(cur.semitones) > Math.abs(best.semitones) ? cur : best, noteBends[0]);
                const splitTick = Math.max(
                    noteStart + Math.round(res / 8),
                    Math.min(noteEnd - Math.round(res / 8), peakBend.tick)
                );
                const firstDur = Math.max(Math.round(res / 16), splitTick - noteStart - slideGapTicks);
                const secondDur = Math.max(Math.round(res / 16), noteEnd - splitTick);
                const targetPitch = Math.max(36, Math.min(96, n.pitch + Math.round(peakBend.semitones)));

                if (targetPitch !== n.pitch && firstDur > 0 && secondDur > 0) {
                    vocalNotes.push({
                        id: this.makeId(),
                        tick: noteStart,
                        durationTicks: firstDur,
                        pitch: n.pitch,
                        syllable: '',
                        isSlide: false,
                        isWhistle,
                        isVibrato: false,
                        isTalkie: false,
                        isLenientTalkie: false,
                        hasRangeDivider: false,
                        phraseIdx: 0,
                        isOverdrive: false
                    });
                    vocalNotes.push({
                        id: this.makeId(),
                        tick: splitTick,
                        durationTicks: secondDur,
                        pitch: targetPitch,
                        syllable: '+',
                        isSlide: true,
                        isWhistle: detectWhistles && targetPitch >= 82,
                        isVibrato: false,
                        isTalkie: false,
                        isLenientTalkie: false,
                        hasRangeDivider: false,
                        phraseIdx: 0,
                        isOverdrive: false
                    });
                    return;
                }
            }

            // Detectar si el salto desde la nota anterior es un melisma rapido o subida whistle
            const prevV = vocalNotes[vocalNotes.length - 1];
            const gapFromPrev = prevV ? (noteStart - (prevV.tick + prevV.durationTicks)) : Infinity;
            const pitchJump = prevV ? (n.pitch - prevV.pitch) : 0;
            const autoWhistleSlide = detectWhistles && isWhistle && prevV && gapFromPrev <= res * 0.5 && pitchJump >= 5;

            vocalNotes.push({
                id: this.makeId(),
                tick: noteStart,
                durationTicks: n.durationTicks,
                pitch: n.pitch,
                syllable: autoWhistleSlide ? '+' : '',
                isSlide: !!autoWhistleSlide,
                isWhistle,
                isVibrato: hasVibrato,
                isTalkie: false,
                isLenientTalkie: false,
                hasRangeDivider: false,
                phraseIdx: 0,
                isOverdrive: false
            });
        });

        let result = vocalNotes;
        if (vibratoMode === 'smooth_rbn') {
            result = this.smoothMicroVibrato(result, res);
        }

        // Aplicar letras embebidas del MIDI si existen cerca de las notas
        if (parsedMidi.embeddedLyrics && parsedMidi.embeddedLyrics.length > 0) {
            const tol = Math.round(res / 4);
            result.forEach(vn => {
                const match = parsedMidi.embeddedLyrics.find(l => Math.abs(l.tick - vn.tick) <= tol);
                if (match && match.text) {
                    this.applyRawTokenToNote(vn, match.text);
                }
            });
        }

        this.recomputePhrasesAndDividers(result, parsedMidi);
        return result;
    }

    static applyRawTokenToNote(note, rawToken) {
        const t = (rawToken || '').trim();
        if (t === '+') {
            note.isSlide = true;
            note.syllable = '+';
            return;
        }
        note.isSlide = false;
        note.isTalkie = t.includes('#');
        note.isLenientTalkie = t.includes('^');
        note.hasRangeDivider = t.includes('%');
        note.syllable = t.replace(/[#\^%]/g, '');
    }

    /**
     * Asigna frases automaticas (pausas >= 1.5 tiempos o cada ~2 compases),
     * inserta divisores de rango (%) antes de whistle notes y asigna Overdrive vocal.
     */
    static recomputePhrasesAndDividers(vocalNotes, parsedMidi, maxPhraseNotes = 14) {
        if (!vocalNotes || vocalNotes.length === 0) return [];
        const res = parsedMidi ? parsedMidi.resolution : 480;
        const silenceBreakTicks = Math.round(res * 1.5);
        const maxPhraseSpanTicks = res * 8; // ~2 compases de 4/4

        let currentPhrase = 0;
        let phraseStartTick = vocalNotes[0].tick;
        let countInPhrase = 0;

        for (let i = 0; i < vocalNotes.length; i++) {
            const vn = vocalNotes[i];
            const prev = i > 0 ? vocalNotes[i - 1] : null;
            const gap = prev ? (vn.tick - (prev.tick + prev.durationTicks)) : 0;

            if (i > 0 && !vn.isSlide && (
                gap >= silenceBreakTicks ||
                countInPhrase >= maxPhraseNotes ||
                (vn.tick - phraseStartTick) >= maxPhraseSpanTicks
            )) {
                currentPhrase++;
                phraseStartTick = vn.tick;
                countInPhrase = 0;
            }
            vn.phraseIdx = currentPhrase;
            countInPhrase++;
        }

        // Marcar divisor de rango (%) en la ultima nota de la frase anterior a una frase con whistle notes
        const phraseHasWhistle = new Map();
        vocalNotes.forEach(vn => {
            if (vn.isWhistle || vn.pitch >= 82) phraseHasWhistle.set(vn.phraseIdx, true);
        });

        for (let i = 0; i < vocalNotes.length - 1; i++) {
            const cur = vocalNotes[i];
            const nxt = vocalNotes[i + 1];
            if (cur.phraseIdx !== nxt.phraseIdx) {
                const curW = !!phraseHasWhistle.get(cur.phraseIdx);
                const nxtW = !!phraseHasWhistle.get(nxt.phraseIdx);
                if (curW !== nxtW) {
                    cur.hasRangeDivider = true;
                }
            }
        }

        // Asignar Overdrive vocal cada 4 frases automaticamente si ninguna tiene OD manual
        const anyManualOd = vocalNotes.some(vn => vn.isOverdrive);
        if (!anyManualOd) {
            vocalNotes.forEach(vn => {
                vn.isOverdrive = (vn.phraseIdx > 0 && vn.phraseIdx % 4 === 0);
            });
        }

        return vocalNotes;
    }

    /**
     * Alterna el modo Slide (+) en una nota y ajusta automaticamente el hueco RBN
     * con la nota anterior para que el juego dibuje la linea diagonal de deslizamiento.
     */
    static toggleSlide(vocalNotes, idx, res = 480, gapDivisor = 16) {
        if (!vocalNotes || idx <= 0 || idx >= vocalNotes.length) return;
        const note = vocalNotes[idx];
        const prev = vocalNotes[idx - 1];
        note.isSlide = !note.isSlide;
        if (note.isSlide) {
            note.syllable = '+';
            note.phraseIdx = prev.phraseIdx;
            const gap = Math.max(8, Math.round(res / gapDivisor));
            const maxPrevEnd = note.tick - gap;
            if (prev.tick + prev.durationTicks > maxPrevEnd) {
                prev.durationTicks = Math.max(Math.round(res / 16), maxPrevEnd - prev.tick);
            }
        } else {
            note.syllable = 'la';
        }
    }

    /**
     * Divide una nota vocal en 2 tubos conectados con Slide (+) hacia otro tono (melisma / bend / scoop)
     */
    static splitNoteWithSlide(vocalNotes, idx, semitoneDelta = 2, res = 480, gapDivisor = 16) {
        if (!vocalNotes || idx < 0 || idx >= vocalNotes.length) return -1;
        const note = vocalNotes[idx];
        const gap = Math.max(8, Math.round(res / gapDivisor));
        const totalDur = Math.max(Math.round(res / 4), note.durationTicks);
        const firstDur = Math.max(Math.round(res / 16), Math.round(totalDur * 0.45) - gap);
        const secondStart = note.tick + firstDur + gap;
        const secondDur = Math.max(Math.round(res / 16), (note.tick + totalDur) - secondStart);
        const newPitch = Math.max(36, Math.min(96, note.pitch + semitoneDelta));

        note.durationTicks = firstDur;
        const slideNote = {
            id: this.makeId(),
            tick: secondStart,
            durationTicks: secondDur,
            pitch: newPitch,
            syllable: '+',
            isSlide: true,
            isWhistle: newPitch >= 82,
            isVibrato: false,
            isTalkie: false,
            isLenientTalkie: false,
            hasRangeDivider: false,
            phraseIdx: note.phraseIdx,
            isOverdrive: note.isOverdrive
        };
        vocalNotes.splice(idx + 1, 0, slideNote);
        return idx + 1;
    }

    /**
     * Genera un efecto de Whistle Note (nota silbido): tubo de arranque + slide ascendente
     * hacia el registro agudo con marcador de whistle y divisor de rango % en la frase previa.
     */
    static applyWhistleEffect(vocalNotes, idx, res = 480, semitoneJump = 12) {
        if (!vocalNotes || idx < 0 || idx >= vocalNotes.length) return -1;
        const note = vocalNotes[idx];
        const gap = Math.max(12, Math.round(res / 12)); // Deslizamiento suave y audible
        const totalDur = Math.max(Math.round(res * 0.75), note.durationTicks);
        const leadDur = Math.max(Math.round(res / 8), Math.round(totalDur * 0.30));
        const whistleStart = note.tick + leadDur + gap;
        const whistleDur = Math.max(Math.round(res / 3), (note.tick + totalDur) - whistleStart);

        const targetPitch = Math.min(96, Math.max(84, note.pitch + semitoneJump));
        note.durationTicks = leadDur;

        const whistleNote = {
            id: this.makeId(),
            tick: whistleStart,
            durationTicks: whistleDur,
            pitch: targetPitch,
            syllable: '+',
            isSlide: true,
            isWhistle: true,
            isVibrato: false,
            isTalkie: false,
            isLenientTalkie: false,
            hasRangeDivider: false,
            phraseIdx: note.phraseIdx,
            isOverdrive: note.isOverdrive
        };
        vocalNotes.splice(idx + 1, 0, whistleNote);

        // Colocar divisor de rango % en la frase anterior si existe
        for (let k = idx - 1; k >= 0; k--) {
            if (vocalNotes[k].phraseIdx !== note.phraseIdx) {
                vocalNotes[k].hasRangeDivider = true;
                break;
            }
        }
        return idx + 1;
    }

    /**
     * Aplica un efecto de Vibrato / Trino exacto dividiendo un sustain en micro-tubos alternantes (+)
     */
    static applyVibratoEffect(vocalNotes, idx, res = 480, cycles = 2, depthSemitones = 1) {
        if (!vocalNotes || idx < 0 || idx >= vocalNotes.length) return idx;
        const note = vocalNotes[idx];
        const segments = Math.max(3, cycles * 2 + 1);
        const totalDur = Math.max(Math.round(res * 0.75), note.durationTicks);
        const gap = Math.max(6, Math.round(res / 32));
        const stepSpan = Math.floor(totalDur / segments);
        const segDur = Math.max(Math.round(res / 24), stepSpan - gap);

        const basePitch = note.pitch;
        const created = [];

        for (let s = 0; s < segments; s++) {
            const offset = s === 0 ? 0 : (s % 2 === 1 ? depthSemitones : 0);
            const t = note.tick + s * stepSpan;
            if (s === 0) {
                note.durationTicks = segDur;
                note.isVibrato = true;
            } else {
                created.push({
                    id: this.makeId(),
                    tick: t,
                    durationTicks: segDur,
                    pitch: Math.max(36, Math.min(96, basePitch + offset)),
                    syllable: '+',
                    isSlide: true,
                    isWhistle: note.isWhistle,
                    isVibrato: true,
                    isTalkie: false,
                    isLenientTalkie: false,
                    hasRangeDivider: false,
                    phraseIdx: note.phraseIdx,
                    isOverdrive: note.isOverdrive
                });
            }
        }

        vocalNotes.splice(idx + 1, 0, ...created);
        return idx;
    }

    /**
     * Suaviza micro-vibrato excesivo en MIDIs grabados a mano (colapsa notas ultra-cortas <= 1/16 que oscilan +-1 semitono)
     */
    static smoothMicroVibrato(vocalNotes, res = 480) {
        if (!vocalNotes || vocalNotes.length < 3) return vocalNotes;
        const shortThresh = Math.round(res / 4);
        const cleaned = [];

        for (let i = 0; i < vocalNotes.length; i++) {
            const cur = { ...vocalNotes[i] };
            const prev = cleaned[cleaned.length - 1];
            if (
                prev &&
                cur.durationTicks <= shortThresh &&
                prev.durationTicks <= shortThresh * 2 &&
                Math.abs(cur.pitch - prev.pitch) <= 1 &&
                (cur.tick - (prev.tick + prev.durationTicks)) <= Math.round(res / 8)
            ) {
                prev.durationTicks = (cur.tick + cur.durationTicks) - prev.tick;
                prev.isVibrato = true;
            } else {
                cleaned.push(cur);
            }
        }
        return cleaned;
    }

    /**
     * Alinea texto (o silabas) sobre vocalNotes respetando los slides (+) existentes
     * para que las silabas caigan en las notas principales y los slides/vibratos conserven '+'.
     */
    static alignLyricsToVocalNotes(vocalNotes, rawText, mode = 'syllables', parsedMidi = null, respectExistingSlides = true) {
        if (!vocalNotes || vocalNotes.length === 0) return vocalNotes;
        const tokenizedLines = this.tokenizeTextToLines(rawText, mode);
        if (tokenizedLines.length === 0) return vocalNotes;

        let cursor = 0;
        let phraseCounter = 0;

        for (let l = 0; l < tokenizedLines.length && cursor < vocalNotes.length; l++) {
            const tokens = tokenizedLines[l];
            for (let t = 0; t < tokens.length && cursor < vocalNotes.length; t++) {
                const tok = tokens[t];

                // Si el texto NO pide '+' explicitamente, saltar notas ya marcadas como slide continuo
                if (respectExistingSlides && tok !== '+') {
                    while (cursor < vocalNotes.length && vocalNotes[cursor].isSlide) {
                        vocalNotes[cursor].phraseIdx = Math.max(0, phraseCounter);
                        cursor++;
                    }
                    if (cursor >= vocalNotes.length) break;
                }

                const vn = vocalNotes[cursor];
                this.applyRawTokenToNote(vn, tok);
                vn.phraseIdx = phraseCounter;
                cursor++;

                // Mantener los slides inmediatos pegados a esta misma frase
                if (respectExistingSlides && tok !== '+') {
                    while (cursor < vocalNotes.length && vocalNotes[cursor].isSlide) {
                        vocalNotes[cursor].phraseIdx = phraseCounter;
                        cursor++;
                    }
                }
            }
            phraseCounter++;
        }

        // Asignar Overdrive vocal cada 4 frases si ninguna esta marcada
        const anyOd = vocalNotes.some(vn => vn.isOverdrive);
        if (!anyOd) {
            vocalNotes.forEach(vn => {
                vn.isOverdrive = (vn.phraseIdx > 0 && vn.phraseIdx % 4 === 0);
            });
        }

        return vocalNotes;
    }

    /**
     * Parsea letras sincronizadas en formato LRC ([mm:ss.xx] Linea)
     * y las alinea por tiempo exacto a las notas vocales existentes (o crea tubos vocales si no hay pista MIDI).
     */
    static parseLrcAndAlign(lrcText, parsedMidi, existingVocalNotes = [], mode = 'syllables') {
        const lines = (lrcText || '').split(/\r?\n/);
        const timedLines = [];
        const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

        lines.forEach(line => {
            const matches = [...line.matchAll(regex)];
            if (matches.length === 0) return;
            const cleanText = line.replace(regex, '').trim();
            if (!cleanText) return;

            matches.forEach(m => {
                const min = parseInt(m[1], 10);
                const sec = parseInt(m[2], 10);
                const fracStr = (m[3] || '0').padEnd(3, '0').slice(0, 3);
                const timeSec = min * 60 + sec + parseInt(fracStr, 10) / 1000;
                timedLines.push({ timeSec, text: cleanText });
            });
        });

        if (timedLines.length === 0) return null;
        timedLines.sort((a, b) => a.timeSec - b.timeSec);

        const res = parsedMidi ? parsedMidi.resolution : 480;
        const secToTick = parsedMidi ? parsedMidi.secondsToTick : (s => Math.round(s * 2 * res));

        // Si ya tenemos notas vocales MIDI, alinear cada linea LRC a las notas que caen en su rango temporal
        if (existingVocalNotes && existingVocalNotes.length > 0) {
            const notesCopy = existingVocalNotes.map(n => ({ ...n }));
            timedLines.forEach((tl, lineIdx) => {
                const startTick = Math.max(0, secToTick(tl.timeSec) - Math.round(res / 4));
                const nextLine = timedLines[lineIdx + 1];
                const endTick = nextLine ? Math.max(startTick + res, secToTick(nextLine.timeSec) - Math.round(res / 8)) : Infinity;

                const tokens = this.tokenizeTextToLines(tl.text, mode)[0] || [];
                const notesInWindow = notesCopy.filter(n => !n.isSlide && n.tick >= startTick && n.tick < endTick);

                tokens.forEach((tok, idx) => {
                    if (idx < notesInWindow.length) {
                        this.applyRawTokenToNote(notesInWindow[idx], tok);
                        notesInWindow[idx].phraseIdx = lineIdx;
                    }
                });
            });
            return { vocalNotes: notesCopy, plainLyrics: timedLines.map(t => t.text).join('\n'), lineCount: timedLines.length };
        }

        // Si no hay notas MIDI vocales, sintetizar notas vocales directamente desde los timestamps LRC
        const synthesized = [];
        timedLines.forEach((tl, lineIdx) => {
            const tokens = this.tokenizeTextToLines(tl.text, mode)[0] || [];
            if (!tokens.length) return;
            const startSec = tl.timeSec;
            const nextSec = timedLines[lineIdx + 1] ? Math.min(startSec + 4.5, timedLines[lineIdx + 1].timeSec - 0.15) : startSec + 3.0;
            const spanSec = Math.max(0.4, nextSec - startSec);
            const stepSec = spanSec / tokens.length;

            tokens.forEach((tok, tIdx) => {
                const nStartTick = secToTick(startSec + tIdx * stepSec);
                const nEndTick = secToTick(startSec + (tIdx + 0.85) * stepSec);
                const vn = {
                    id: this.makeId(),
                    tick: Math.max(0, nStartTick),
                    durationTicks: Math.max(Math.round(res / 8), nEndTick - nStartTick),
                    pitch: 64,
                    syllable: '',
                    isSlide: false,
                    isWhistle: false,
                    isVibrato: false,
                    isTalkie: false,
                    isLenientTalkie: false,
                    hasRangeDivider: false,
                    phraseIdx: lineIdx,
                    isOverdrive: lineIdx > 0 && lineIdx % 4 === 0
                };
                this.applyRawTokenToNote(vn, tok);
                synthesized.push(vn);
            });
        });

        return { vocalNotes: synthesized, plainLyrics: timedLines.map(t => t.text).join('\n'), lineCount: timedLines.length };
    }

    /**
     * Compila vocalNotes en eventos listos para notes.chart ([Events]) y notes.mid (PART VOCALS)
     */
    static buildExportEvents(vocalNotes, parsedMidi, options = {}) {
        const events = [];
        const phrases = [];
        if (!vocalNotes || vocalNotes.length === 0) return { events, phrases };

        const res = parsedMidi ? parsedMidi.resolution : 480;
        const tickToSec = parsedMidi ? parsedMidi.tickToSeconds : (t => t / (res * 2));
        const phrasePad = Math.max(15, Math.round(res / 16)); // Margen 1/64 para que la frase no toque los tubos (regla C3/RBN)

        const sorted = [...vocalNotes].sort((a, b) => a.tick - b.tick);

        // Agrupar por phraseIdx
        const groups = [];
        sorted.forEach(vn => {
            let g = groups[groups.length - 1];
            if (!g || g.phraseIdx !== vn.phraseIdx) {
                g = { phraseIdx: vn.phraseIdx, notes: [], isOverdrive: false };
                groups.push(g);
            }
            g.notes.push(vn);
            if (vn.isOverdrive) g.isOverdrive = true;
        });

        groups.forEach((g, gIdx) => {
            if (!g.notes.length) return;
            const first = g.notes[0];
            const last = g.notes[g.notes.length - 1];
            const prevGroup = gIdx > 0 ? groups[gIdx - 1] : null;
            const prevEnd = prevGroup ? (prevGroup.notes[prevGroup.notes.length - 1].tick + prevGroup.notes[prevGroup.notes.length - 1].durationTicks) : 0;

            const startTick = prevGroup
                ? Math.max(prevEnd + Math.round(phrasePad / 2), Math.max(0, first.tick - phrasePad))
                : Math.max(0, first.tick - phrasePad);
            const endTick = Math.max(startTick + res, last.tick + last.durationTicks + phrasePad);

            phrases.push({
                phraseIdx: g.phraseIdx,
                startTick,
                endTick,
                isOverdrive: g.isOverdrive
            });

            events.push({
                tick: startTick,
                timeSec: tickToSec(startTick),
                type: 'phrase_start',
                text: 'phrase_start'
            });

            g.notes.forEach(vn => {
                const token = this.formatSyllableToken(vn);
                events.push({
                    tick: vn.tick,
                    timeSec: tickToSec(vn.tick),
                    type: 'lyric',
                    text: token,
                    pitch: vn.pitch,
                    durationTicks: vn.durationTicks,
                    isSlide: vn.isSlide,
                    isWhistle: vn.isWhistle,
                    isVibrato: vn.isVibrato
                });
            });

            events.push({
                tick: endTick,
                timeSec: tickToSec(endTick),
                type: 'phrase_end',
                text: 'phrase_end'
            });
        });

        const typePriority = { phrase_end: 0, phrase_start: 1, lyric: 2 };
        events.sort((a, b) => a.tick - b.tick || (typePriority[a.type] ?? 2) - (typePriority[b.type] ?? 2));
        return { events, phrases };
    }

    /**
     * Compatibilidad directa con llamadas legacy
     */
    static alignLyricsToTrack(parsedMidi, vocalTrackNotes, rawText, mode = 'syllables') {
        const fakeTrack = { notes: vocalTrackNotes, pitchBends: [] };
        const vocalNotes = this.extractVocalNotesFromTrack(parsedMidi, fakeTrack, { detectBends: false });
        this.alignLyricsToVocalNotes(vocalNotes, rawText, mode, parsedMidi, false);
        const { events, phrases } = this.buildExportEvents(vocalNotes, parsedMidi);
        const syllableByNoteIdx = vocalNotes.map(vn => ({
            tick: vn.tick,
            timeSec: parsedMidi.tickToSeconds(vn.tick),
            text: this.formatSyllableToken(vn)
        }));
        return { events, phrases, vocalNotes, syllableByNoteIdx };
    }

    static autoGenerateSections(parsedMidi) {
        if (!parsedMidi) return [{ tick: 0, name: 'Intro' }];

        // Si el MIDI ya trae marcadores reales, usarlos primero
        if (parsedMidi.markers && parsedMidi.markers.length >= 2) {
            return parsedMidi.markers.map(m => ({ tick: m.tick, name: m.name }));
        }

        const res = parsedMidi.resolution;
        const measureTicks = res * 4;
        const totalMeasures = Math.max(1, Math.ceil((parsedMidi.maxTick || measureTicks) / measureTicks));

        const sections = [{ tick: 0, name: 'Intro' }];
        const standardNames = [
            'Verse 1', 'Pre-Chorus 1', 'Chorus 1',
            'Verse 2', 'Pre-Chorus 2', 'Chorus 2',
            'Bridge', 'Guitar Solo', 'Chorus 3', 'Outro'
        ];

        const stepMeasures = Math.max(4, Math.floor(totalMeasures / (standardNames.length + 1)));
        let nameIdx = 0;

        for (let m = stepMeasures; m < totalMeasures - 2 && nameIdx < standardNames.length; m += stepMeasures) {
            sections.push({
                tick: m * measureTicks,
                name: standardNames[nameIdx++]
            });
        }

        return sections;
    }
}

window.LyricsAligner = LyricsAligner;
