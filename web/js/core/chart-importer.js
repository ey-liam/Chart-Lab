/**
 * Chart-Lab - Importador Universal de Charts Existentes (.chart, notes.mid, song.ini, .zip y carpetas Songs/)
 * Permite abrir proyectos ya creados por el usuario o la comunidad, preservar todas sus notas,
 * vocales tonales, tiempos, metadatos, portada y stems, ajustarlos y re-exportarlos.
 * Autor: Ey-Liam
 */
class ChartImporter {
    static CHART_SECTION_TO_INST = {
        Single:       'guitar',
        DoubleBass:   'bass',
        DoubleRhythm: 'rhythm',
        DoubleGuitar: 'coop',
        GHLGuitar:    'ghl_guitar',
        GHLBass:      'ghl_bass',
        Drums:        'drums',
        Keyboard:     'keys',
        Dance:        'dance'
    };

    static MIDI_TRACK_TO_INST = {
        'PART GUITAR':      'guitar',
        'T1 GEMS':          'guitar',
        'PART BASS':        'bass',
        'PART RHYTHM':      'rhythm',
        'PART GUITAR COOP': 'coop',
        'PART GUITAR GHL':  'ghl_guitar',
        'PART BASS GHL':    'ghl_bass',
        'PART DRUMS':       'drums',
        'PART KEYS':        'keys'
    };

    /**
     * Parsea un archivo song.ini a un objeto de metadatos compatible con Chart-Lab
     */
    static parseSongIni(text) {
        const meta = {};
        if (!text) return meta;

        const keyMap = {
            name: 'name',
            artist: 'artist',
            album: 'album',
            genre: 'genre',
            sub_genre: 'subGenre',
            year: 'year',
            charter: 'charter',
            frets: 'charter',
            album_track: 'albumTrack',
            track: 'albumTrack',
            preview_start_time: 'previewStart',
            preview_end_time: 'previewEnd',
            video_start_time: 'videoStartTime',
            video_loop: 'videoLoop',
            delay: 'delayMs',
            icon: 'icon',
            vocal_gender: 'vocalGender',
            playlist: 'playlist',
            loading_phrase: 'loadingPhrase',
            diff_band: 'diffBand',
            diff_guitar: 'diffGuitar',
            diff_bass: 'diffBass',
            diff_rhythm: 'diffRhythm',
            diff_guitar_coop: 'diffGuitarCoop',
            diff_guitarghl: 'diffGuitarGhl',
            diff_bassghl: 'diffBassGhl',
            diff_drums: 'diffDrums',
            diff_drums_real: 'diffDrumsReal',
            diff_keys: 'diffKeys',
            diff_vocals: 'diffVocals',
            diff_vocals_harm: 'diffVocalsHarm',
            diff_dance: 'diffDance',
            pro_drums: 'proDrums',
            five_lane_drums: 'fiveLaneDrums',
            sustain_cutoff_threshold: 'sustainCutoff',
            ghwt_de_compatible: 'ghwtDeReady',
            credit_composed_by: 'creditComposedBy',
            credit_produced_by: 'creditProducedBy',
            link_spotify: 'linkSpotify',
            link_youtube: 'linkYoutube'
        };

        const boolKeys = new Set(['proDrums', 'fiveLaneDrums', 'ghwtDeReady', 'videoLoop']);
        const intKeys = new Set([
            'albumTrack', 'previewStart', 'previewEnd', 'videoStartTime', 'delayMs',
            'diffBand', 'diffGuitar', 'diffBass', 'diffRhythm',
            'diffGuitarCoop', 'diffGuitarGhl', 'diffBassGhl',
            'diffDrums', 'diffDrumsReal', 'diffKeys',
            'diffVocals', 'diffVocalsHarm', 'diffDance'
        ]);

        const lines = text.split(/\r?\n/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('[') || line.startsWith(';') || line.startsWith('#')) continue;
            const eq = line.indexOf('=');
            if (eq === -1) continue;
            const rawKey = line.slice(0, eq).trim().toLowerCase();
            const val = line.slice(eq + 1).trim();
            const mapped = keyMap[rawKey];
            if (!mapped) continue;

            if (boolKeys.has(mapped)) {
                meta[mapped] = (val === '1' || val.toLowerCase() === 'true');
            } else if (mapped === 'sustainCutoff') {
                meta[mapped] = (val === '0');
            } else if (intKeys.has(mapped)) {
                const n = parseInt(val, 10);
                if (!isNaN(n)) meta[mapped] = n;
            } else {
                meta[mapped] = val;
            }
        }
        return meta;
    }

    /**
     * Parsea un archivo notes.chart completo (Song, SyncTrack, Events y todas las dificultades/instrumentos)
     */
    static parseChartFile(text) {
        const clean = (text || '').replace(/^\uFEFF/, '');
        const lines = clean.split(/\r?\n/);

        const songMeta = {};
        const tempos = [];
        const timeSignatures = [];
        const sections = [];
        const rawLyricEvents = [];
        const generatedCharts = {};

        let resolution = 480;
        let maxTick = 0;
        let currentSection = null;
        let inBlock = false;

        // Mapa temporal para reconstruir HOPO/Tap/Cymbal modifiers por tick dentro de una seccion
        let sectionNotes = [];
        let sectionSp = [];
        let sectionModifiers = new Map(); // tick -> { forceHopo, tap, cymbals: Set }

        const flushTrackSection = (secName) => {
            if (!secName) return;
            const match = secName.match(/^(Expert|Hard|Medium|Easy)(Single|DoubleBass|DoubleRhythm|DoubleGuitar|GHLGuitar|GHLBass|Drums|Keyboard|Dance)$/);
            if (!match) return;

            const diff = match[1];
            const suffix = match[2];
            const instKey = this.CHART_SECTION_TO_INST[suffix];
            if (!instKey) return;

            const isDrums = instKey === 'drums';
            const notes = [];

            sectionNotes.forEach(item => {
                const mods = sectionModifiers.get(item.tick);
                let cymbalFlag = null;
                if (isDrums && mods) {
                    if (item.rawFret === 2 && mods.cymbals.has(66)) cymbalFlag = 66;
                    else if (item.rawFret === 3 && mods.cymbals.has(67)) cymbalFlag = 67;
                    else if (item.rawFret === 4 && mods.cymbals.has(68)) cymbalFlag = 68;
                }
                notes.push({
                    tick: item.tick,
                    fret: (isDrums && item.rawFret === 32) ? 0 : item.rawFret,
                    rawChartFret: item.rawFret,
                    sustainTicks: item.sustainTicks,
                    timeSec: 0,
                    sustainSec: 0,
                    isHopo: !!(mods && mods.forceHopo),
                    isTap: !!(mods && mods.tap),
                    cymbalFlag
                });
            });

            notes.sort((a, b) => a.tick - b.tick || a.fret - b.fret);
            if (!generatedCharts[instKey]) generatedCharts[instKey] = {};
            generatedCharts[instKey][diff] = {
                notes,
                starPower: sectionSp.sort((a, b) => a.tick - b.tick)
            };
        };

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            if (line.startsWith('[') && line.endsWith(']')) {
                currentSection = line.slice(1, -1).trim();
                inBlock = false;
                sectionNotes = [];
                sectionSp = [];
                sectionModifiers = new Map();
                continue;
            }
            if (line === '{') {
                inBlock = true;
                continue;
            }
            if (line === '}') {
                if (inBlock && currentSection && !['Song', 'SyncTrack', 'Events'].includes(currentSection)) {
                    flushTrackSection(currentSection);
                }
                inBlock = false;
                continue;
            }
            if (!inBlock || !currentSection) continue;

            if (currentSection === 'Song') {
                const m = line.match(/^(\w+)\s*=\s*(.+)$/);
                if (!m) continue;
                const k = m[1];
                let v = m[2].trim();
                if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);

                if (k === 'Resolution') {
                    resolution = Math.max(96, parseInt(v, 10) || 480);
                } else if (k === 'Name') songMeta.name = v;
                else if (k === 'Artist') songMeta.artist = v;
                else if (k === 'Album') songMeta.album = v;
                else if (k === 'Charter') songMeta.charter = v;
                else if (k === 'Genre') songMeta.genre = v;
                else if (k === 'Year') {
                    const ym = v.match(/\d{4}/);
                    if (ym) songMeta.year = ym[0];
                } else if (k === 'Offset') {
                    const offSec = parseFloat(v);
                    if (!isNaN(offSec) && offSec !== 0) songMeta.delayMs = Math.round(offSec * 1000);
                } else if (k === 'PreviewStart') {
                    const ps = parseFloat(v);
                    if (!isNaN(ps) && ps > 0) songMeta.previewStart = Math.round(ps * 1000);
                }
            } else if (currentSection === 'SyncTrack') {
                const m = line.match(/^(\d+)\s*=\s*(B|TS)\s+(.+)$/);
                if (!m) continue;
                const tick = parseInt(m[1], 10);
                if (tick > maxTick) maxTick = tick;
                const type = m[2];
                const parts = m[3].trim().split(/\s+/);
                if (type === 'B') {
                    const bpm = Math.max(20, Math.min(400, (parseInt(parts[0], 10) || 120000) / 1000));
                    tempos.push({ tick, bpm, usPerQuarter: Math.round(60000000 / bpm) });
                } else if (type === 'TS') {
                    const num = parseInt(parts[0], 10) || 4;
                    const denExp = parts[1] !== undefined ? parseInt(parts[1], 10) : 2;
                    timeSignatures.push({ tick, numerator: num, denominator: Math.pow(2, denExp) });
                }
            } else if (currentSection === 'Events') {
                const m = line.match(/^(\d+)\s*=\s*E\s+"(.*)"$/);
                if (!m) continue;
                const tick = parseInt(m[1], 10);
                if (tick > maxTick) maxTick = tick;
                const val = m[2].trim();
                if (val.startsWith('section ')) {
                    sections.push({ tick, name: val.slice(8).trim() });
                } else if (val === 'phrase_start' || val === 'phrase_end') {
                    rawLyricEvents.push({ tick, type: val, text: val });
                } else if (val.startsWith('lyric ')) {
                    rawLyricEvents.push({ tick, type: 'lyric', text: val.slice(6).trim() });
                }
            } else {
                // Pistas de notas
                const m = line.match(/^(\d+)\s*=\s*(N|S)\s+(\d+)\s+(\d+)$/);
                if (!m) continue;
                const tick = parseInt(m[1], 10);
                const kind = m[2];
                const code = parseInt(m[3], 10);
                const len = parseInt(m[4], 10);
                if (tick + len > maxTick) maxTick = tick + len;

                if (kind === 'S' && code === 2) {
                    sectionSp.push({ tick, lengthTicks: Math.max(resolution / 2, len) });
                } else if (kind === 'N') {
                    const isDrums = currentSection.endsWith('Drums');
                    if (!isDrums && (code === 5 || code === 6)) {
                        if (!sectionModifiers.has(tick)) sectionModifiers.set(tick, { forceHopo: false, tap: false, cymbals: new Set() });
                        if (code === 5) sectionModifiers.get(tick).forceHopo = true;
                        if (code === 6) sectionModifiers.get(tick).tap = true;
                    } else if (isDrums && (code === 66 || code === 67 || code === 68)) {
                        if (!sectionModifiers.has(tick)) sectionModifiers.set(tick, { forceHopo: false, tap: false, cymbals: new Set() });
                        sectionModifiers.get(tick).cymbals.add(code);
                    } else {
                        sectionNotes.push({ tick, rawFret: code, sustainTicks: len });
                    }
                }
            }
        }

        const midiLike = MidiParser.attachTimeHelpers({
            formatType: 1,
            resolution,
            maxTick: Math.max(resolution * 8, maxTick),
            leadInTicks: 0,
            tempos: tempos.length ? tempos : [{ tick: 0, bpm: 120, usPerQuarter: 500000 }],
            timeSignatures: timeSignatures.length ? timeSignatures : [{ tick: 0, numerator: 4, denominator: 4 }],
            embeddedLyrics: rawLyricEvents.filter(e => e.type === 'lyric').map(e => ({ tick: e.tick, text: e.text })),
            markers: sections.map(s => ({ ...s })),
            metaInfo: { sequenceTitle: songMeta.name || '', copyright: '', headerTexts: [] },
            tracks: [],
            sourceMode: 'imported_chart'
        });

        // Calcular tiempos en segundos y crear pistas sintetizables para que suene el MIDI synth si no hay audio
        this.hydrateChartTimestampsAndSynthTracks(midiLike, generatedCharts);

        // Convertir eventos de letra del .chart en vocalNotes editables
        const vocalNotes = this.vocalNotesFromChartLyrics(rawLyricEvents, midiLike);

        return {
            parsedMidi: midiLike,
            generatedCharts,
            vocalNotes,
            sections: sections.length ? sections : LyricsAligner.autoGenerateSections(midiLike),
            metadata: songMeta
        };
    }

    /**
     * Detecta si un archivo .mid es un chart ya creado para Clone Hero / YARG / Rock Band
     */
    static isAuthoredRhythmMidi(parsedMidi) {
        if (!parsedMidi || !parsedMidi.tracks) return false;
        const chartNames = new Set([
            'PART GUITAR', 'PART BASS', 'PART DRUMS', 'PART KEYS', 'PART RHYTHM',
            'PART GUITAR COOP', 'PART VOCALS', 'HARM1', 'T1 GEMS', 'PART GUITAR GHL'
        ]);
        return parsedMidi.tracks.some(t => chartNames.has((t.name || '').toUpperCase().trim()));
    }

    /**
     * Parsea un archivo notes.mid ya creado para YARG / Rock Band / Clone Hero
     * preservando dificultades (60-100), Pro Drums (110-112), Double Kick (95), Star Power (116)
     * y PART VOCALS completo (tubos tonales 36-84, slides +, talkies #/^, frases 105, OD 116).
     */
    static parseAuthoredNotesMid(parsedMidi) {
        const res = parsedMidi.resolution || 480;
        const generatedCharts = {};
        const vocalNotes = [];
        const sections = [];

        // Secciones desde markers o text events [section ...]
        (parsedMidi.markers || []).forEach(m => {
            sections.push({ tick: m.tick, name: m.name });
        });

        const diffRanges = [
            { diff: 'Easy',   base: 60 },
            { diff: 'Medium', base: 72 },
            { diff: 'Hard',   base: 84 },
            { diff: 'Expert', base: 96 }
        ];

        parsedMidi.tracks.forEach(trk => {
            const upName = (trk.name || '').toUpperCase().trim();

            // 1. Pista PART VOCALS
            if (upName === 'PART VOCALS') {
                const phraseNotes = trk.notes.filter(n => n.pitch === 105 || n.pitch === 106);
                const odNotes = trk.notes.filter(n => n.pitch === 116);
                const sungNotes = trk.notes.filter(n => n.pitch >= 36 && n.pitch <= 96);

                const lyricsPool = (parsedMidi.embeddedLyrics || []).slice().sort((a, b) => a.tick - b.tick);
                const tol = Math.max(20, Math.round(res / 8));

                sungNotes.forEach(sn => {
                    // Buscar frase contenedora (Nota 105)
                    let phIdx = phraseNotes.findIndex(p => sn.tick >= p.tick - tol && sn.tick <= p.tick + p.durationTicks + tol);
                    if (phIdx < 0) phIdx = 0;

                    const isOd = odNotes.some(od => sn.tick >= od.tick - tol && sn.tick <= od.tick + od.durationTicks + tol);
                    const lyricMatch = lyricsPool.find(l => Math.abs(l.tick - sn.tick) <= tol);

                    const vn = {
                        id: LyricsAligner.makeId(),
                        tick: sn.tick,
                        durationTicks: Math.max(Math.round(res / 16), sn.durationTicks),
                        pitch: sn.pitch,
                        syllable: '',
                        isSlide: false,
                        isWhistle: sn.pitch >= 82,
                        isVibrato: false,
                        isTalkie: false,
                        isLenientTalkie: false,
                        hasRangeDivider: false,
                        phraseIdx: phIdx,
                        isOverdrive: isOd
                    };
                    if (lyricMatch && lyricMatch.text) {
                        LyricsAligner.applyRawTokenToNote(vn, lyricMatch.text);
                    } else {
                        vn.syllable = 'la';
                    }
                    vocalNotes.push(vn);
                });
                return;
            }

            // 2. Pistas de Instrumentos (PART GUITAR, PART BASS, PART DRUMS, PART KEYS, etc.)
            const instKey = this.MIDI_TRACK_TO_INST[upName];
            if (!instKey) return;

            const isDrums = instKey === 'drums';
            const spNotes = trk.notes.filter(n => n.pitch === 116).map(n => ({
                tick: n.tick,
                lengthTicks: Math.max(res / 2, n.durationTicks),
                timeSec: parsedMidi.tickToSeconds(n.tick),
                endSec: parsedMidi.tickToSeconds(n.tick + n.durationTicks)
            }));

            // Marcadores de Toms en Pro Drums (110=Yellow, 111=Blue, 112=Green)
            const tomMarkers = isDrums ? trk.notes.filter(n => n.pitch >= 110 && n.pitch <= 112) : [];
            const isTomAt = (tick, tomPitch) => tomMarkers.some(tm => tick >= tm.tick - 10 && tick <= tm.tick + tm.durationTicks + 10 && tm.pitch === tomPitch);

            generatedCharts[instKey] = {};
            diffRanges.forEach(({ diff, base }) => {
                const notes = [];
                trk.notes.forEach(n => {
                    if (isDrums && diff === 'Expert' && n.pitch === 95) {
                        notes.push({
                            tick: n.tick,
                            fret: 0,
                            rawChartFret: 32,
                            sustainTicks: 0,
                            timeSec: parsedMidi.tickToSeconds(n.tick),
                            sustainSec: 0,
                            isHopo: false,
                            isTap: false,
                            cymbalFlag: null
                        });
                        return;
                    }
                    if (n.pitch < base || n.pitch > base + 4) return;
                    const fret = n.pitch - base;
                    let cymbalFlag = null;
                    if (isDrums && fret >= 2 && fret <= 4) {
                        // En RB/YARG MIDI, Yellow(2)/Blue(3)/Green(4) son platillos salvo que haya marcador de Tom (110/111/112)
                        const tomPitch = fret === 2 ? 110 : (fret === 3 ? 111 : 112);
                        if (!isTomAt(n.tick, tomPitch)) {
                            cymbalFlag = fret === 2 ? 66 : (fret === 3 ? 67 : 68);
                        }
                    }
                    const susTicks = (!isDrums && n.durationTicks >= Math.round(res * 0.45)) ? n.durationTicks : 0;
                    const tSec = parsedMidi.tickToSeconds(n.tick);
                    notes.push({
                        tick: n.tick,
                        fret,
                        rawChartFret: fret,
                        sustainTicks: susTicks,
                        timeSec: tSec,
                        sustainSec: susTicks > 0 ? Math.max(0, parsedMidi.tickToSeconds(n.tick + susTicks) - tSec) : 0,
                        isHopo: false,
                        isTap: false,
                        cymbalFlag
                    });
                });

                if (notes.length > 0) {
                    notes.sort((a, b) => a.tick - b.tick || a.fret - b.fret);
                    generatedCharts[instKey][diff] = {
                        notes,
                        starPower: spNotes.map(s => ({ ...s }))
                    };
                }
            });
        });

        parsedMidi.sourceMode = 'imported_midi_chart';
        return {
            parsedMidi,
            generatedCharts,
            vocalNotes,
            sections: sections.length ? sections : LyricsAligner.autoGenerateSections(parsedMidi),
            metadata: {}
        };
    }

    /**
     * Reconstruye timestamps en segundos y pistas audibles de respaldo al importar un .chart sin .mid
     */
    static hydrateChartTimestampsAndSynthTracks(midiLike, generatedCharts) {
        const res = midiLike.resolution || 480;
        const synthTracks = [];
        const pentatonic = [52, 55, 57, 60, 62, 64, 67];

        Object.entries(generatedCharts || {}).forEach(([instKey, diffsObj]) => {
            const instDef = CharterEngine.INSTRUMENTS[instKey];
            const bestDiff = diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy;

            Object.values(diffsObj).forEach(td => {
                (td.notes || []).forEach(n => {
                    n.timeSec = midiLike.tickToSeconds(n.tick);
                    n.sustainSec = n.sustainTicks > 0
                        ? Math.max(0, midiLike.tickToSeconds(n.tick + n.sustainTicks) - n.timeSec)
                        : 0;
                });
                (td.starPower || []).forEach(sp => {
                    sp.timeSec = midiLike.tickToSeconds(sp.tick);
                    sp.endSec = midiLike.tickToSeconds(sp.tick + sp.lengthTicks);
                });
            });

            if (bestDiff && bestDiff.notes.length > 0) {
                const isDrums = instKey === 'drums';
                const basePitch = instKey === 'bass' ? 36 : (instKey === 'keys' ? 60 : 52);
                const drumMap = [36, 38, 42, 51, 49];
                const synthNotes = bestDiff.notes.map(n => ({
                    tick: n.tick,
                    durationTicks: Math.max(Math.round(res / 4), n.sustainTicks || Math.round(res / 4)),
                    pitch: isDrums ? (drumMap[n.fret % 5] || 38) : (basePitch + (pentatonic[n.fret % pentatonic.length] - 52)),
                    velocity: 92,
                    channel: isDrums ? 9 : synthTracks.length
                }));
                synthTracks.push(MidiParser.buildTrackSummary(
                    synthTracks.length,
                    instDef ? instDef.label : instKey,
                    isDrums ? 9 : synthTracks.length,
                    isDrums ? 0 : (instKey === 'bass' ? 33 : (instKey === 'keys' ? 0 : 29)),
                    synthNotes,
                    [],
                    [],
                    []
                ));
                synthTracks[synthTracks.length - 1].importedInstKey = instKey;
            }
        });

        midiLike.tracks = synthTracks;
    }

    static vocalNotesFromChartLyrics(rawLyricEvents, midiLike) {
        if (!rawLyricEvents || !rawLyricEvents.length) return [];
        const res = midiLike.resolution || 480;
        const notes = [];
        let phraseIdx = 0;

        const sorted = [...rawLyricEvents].sort((a, b) => a.tick - b.tick);
        sorted.forEach((ev, idx) => {
            if (ev.type === 'phrase_start') {
                if (notes.length > 0) phraseIdx++;
            } else if (ev.type === 'lyric') {
                const nextEv = sorted.slice(idx + 1).find(e => e.type === 'lyric' || e.type === 'phrase_end');
                const dur = nextEv ? Math.min(res * 2, Math.max(Math.round(res / 6), nextEv.tick - ev.tick - Math.round(res / 16))) : Math.round(res * 0.75);
                const vn = {
                    id: LyricsAligner.makeId(),
                    tick: ev.tick,
                    durationTicks: dur,
                    pitch: 64,
                    syllable: '',
                    isSlide: false,
                    isWhistle: false,
                    isVibrato: false,
                    isTalkie: false,
                    isLenientTalkie: false,
                    hasRangeDivider: false,
                    phraseIdx,
                    isOverdrive: false
                };
                LyricsAligner.applyRawTokenToNote(vn, ev.text);
                notes.push(vn);
            }
        });
        return notes;
    }

    /**
     * Desempaqueta un archivo .zip de cancion de Clone Hero / YARG en archivos virtuales listos para cargar
     */
    static async extractZipPackage(zipFile) {
        if (typeof JSZip === 'undefined') {
            throw new Error('JSZip no esta disponible para descomprimir el paquete.');
        }
        const zip = await JSZip.loadAsync(zipFile);
        const extractedFiles = [];

        const entries = Object.values(zip.files).filter(f => !f.dir);
        for (const entry of entries) {
            const baseName = entry.name.split('/').pop();
            if (!baseName || baseName.startsWith('.')) continue;
            const low = baseName.toLowerCase();
            if (/\.(chart|mid|midi|ini|png|jpg|jpeg|webp|mp4|webm|ogv|mkv|mov|ogg|mp3|wav|flac|opus|m4a)$/.test(low)) {
                const blob = await entry.async('blob');
                const file = new File([blob], baseName, { type: blob.type });
                extractedFiles.push(file);
            }
        }
        return extractedFiles;
    }

    /**
     * Clasifica un archivo de audio por nombre en cualquiera de los 15 slots oficiales de Clone Hero / YARG:
     * song, guitar, rhythm, bass, drums, drums_1..4, keys, vocals, vocals_1..2, crowd, preview
     */
    static guessAudioStemSlot(filename) {
        const stem = (filename || '').replace(/\.[^.]+$/, '').toLowerCase().trim();
        if (stem === 'preview' || stem.includes('preview')) return 'preview';
        if (stem === 'crowd' || stem.includes('crowd') || stem.includes('audience')) return 'crowd';
        if (stem === 'drums_1' || stem.includes('drums_1') || stem.includes('kick') || stem.includes('bombo')) return 'drums_1';
        if (stem === 'drums_2' || stem.includes('drums_2') || stem.includes('snare') || stem.includes('caja')) return 'drums_2';
        if (stem === 'drums_3' || stem.includes('drums_3') || stem.includes('toms')) return 'drums_3';
        if (stem === 'drums_4' || stem.includes('drums_4') || stem.includes('cymbal') || stem.includes('overhead')) return 'drums_4';
        if (stem.includes('drum') || stem.includes('bater') || stem.includes('perc')) return 'drums';
        if (stem === 'vocals_1' || stem.includes('vocals_1') || stem.includes('harm1')) return 'vocals_1';
        if (stem === 'vocals_2' || stem.includes('vocals_2') || stem.includes('harm2')) return 'vocals_2';
        if (stem.includes('vocal') || stem.includes('vox') || stem.includes('voice') || stem.includes('voz')) return 'vocals';
        if (stem.includes('rhythm') || stem.includes('ritm') || stem.includes('coop')) return 'rhythm';
        if (stem.includes('guitar') || stem.includes('gtr')) return 'guitar';
        if (stem.includes('bass') || stem.includes('bajo')) return 'bass';
        if (stem.includes('key') || stem.includes('piano') || stem.includes('synth') || stem.includes('organ') || stem.includes('teclad')) return 'keys';
        return 'song';
    }

    /**
     * Asigna slots unicos a un lote de archivos de audio evitando sobrescrituras accidentales
     */
    static assignUniqueAudioStemSlots(audioFiles) {
        const list = Array.from(audioFiles || []);
        const used = new Set();
        const fallbackOrder = ['song', 'rhythm', 'keys', 'guitar', 'bass', 'drums', 'vocals', 'vocals_1', 'vocals_2', 'drums_1', 'drums_2', 'drums_3', 'drums_4', 'crowd'];
        const pairs = [];

        if (list.length === 1) {
            const guess = this.guessAudioStemSlot(list[0].name);
            return [{ slot: guess, file: list[0] }];
        }

        list.forEach(file => {
            let slot = this.guessAudioStemSlot(file.name);
            if (used.has(slot)) {
                const alt = fallbackOrder.find(k => !used.has(k));
                if (alt) slot = alt;
            }
            used.add(slot);
            pairs.push({ slot, file });
        });
        return pairs;
    }
}

window.ChartImporter = ChartImporter;
