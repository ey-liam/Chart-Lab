/**
 * Chart-Lab - Extractor Inteligente de Metadatos (Nombre, MIDI, ID3v2 MP3 y Busqueda Online)
 * Autor: Ey-Liam
 */
class MetadataResolver {
    /**
     * Infiere Artista, Titulo, Ano y Genero a partir del nombre del archivo y cabeceras MIDI
     */
    static inferFromFileAndMidi(filename, parsedMidi) {
        const result = {
            name: '',
            artist: '',
            album: '',
            year: new Date().getFullYear().toString(),
            genre: '',
            vocalGender: 'female'
        };

        const base = (filename || '')
            .replace(/\.[^.]+$/, '')
            .replace(/_/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        // Detectar ano en parentesis o corchetes ej. (2023)
        const yearMatch = base.match(/[\(\[]((?:19|20)\d{2})[\)\]]/);
        if (yearMatch) {
            result.year = yearMatch[1];
        }

        const cleaned = base.replace(/[\(\[](?:19|20)\d{2}[\)\]]/g, '').trim();
        const dashSplit = cleaned.split(/\s+-\s+/);
        if (dashSplit.length >= 2) {
            result.artist = this.titleCaseSmart(dashSplit[0].trim());
            result.name = this.titleCaseSmart(dashSplit.slice(1).join(' - ').trim());
        } else if (cleaned) {
            result.name = this.titleCaseSmart(cleaned);
        }

        // Inspeccionar cabeceras MIDI si existen
        if (parsedMidi && parsedMidi.metaInfo) {
            const { sequenceTitle, copyright, headerTexts } = parsedMidi.metaInfo;
            if (!result.name && sequenceTitle && sequenceTitle.length > 2) {
                result.name = sequenceTitle;
            }
            const cpYear = (copyright || '').match(/(19|20)\d{2}/);
            if (cpYear && !yearMatch) result.year = cpYear[0];

            // Heuristica de genero basada en BPM y combinacion de instrumentos
            const mainBpm = parsedMidi.tempos && parsedMidi.tempos[0] ? parsedMidi.tempos[0].bpm : 120;
            const namesJoined = (parsedMidi.tracks || []).map(t => (t.name + ' ' + t.gmName).toLowerCase()).join(' ');
            const hasOrchestral = namesJoined.includes('piano') || namesJoined.includes('strings') || namesJoined.includes('flute') || namesJoined.includes('oboe');
            if ((namesJoined.includes('distortion') && mainBpm >= 145 && !hasOrchestral) || mainBpm >= 175) result.genre = 'Metal';
            else if (hasOrchestral && mainBpm < 130) result.genre = 'Pop';
            else if (namesJoined.includes('overdriven') || namesJoined.includes('distortion') || namesJoined.includes('rock')) result.genre = 'Rock';
            else if (namesJoined.includes('synth') && mainBpm >= 110 && mainBpm <= 140) result.genre = 'Pop';
            else result.genre = 'Rock';

            // Heuristica simple de registro vocal
            const vocalTrk = (parsedMidi.tracks || []).find(t =>
                t.name.toLowerCase().includes('voc') || t.name.toLowerCase().includes('voice') || t.gmProgram === 52 || t.gmProgram === 53
            );
            if (vocalTrk) {
                result.vocalGender = vocalTrk.avgPitch >= 63 ? 'female' : 'male';
            }

            if (headerTexts && headerTexts.length && !result.album) {
                const albumHint = headerTexts.find(t => t.toLowerCase().startsWith('album:'));
                if (albumHint) result.album = albumHint.replace(/^album:/i, '').trim();
            }
        }

        return result;
    }

    static titleCaseSmart(str) {
        if (!str) return '';
        if (str !== str.toLowerCase() && str !== str.toUpperCase()) return str;
        return str.replace(/\b\w/g, c => c.toUpperCase());
    }

    /**
     * Lector ID3v2 nativo (sin dependencias) para extraer metadatos y portada de archivos MP3 offline
     */
    static async extractId3FromAudioFile(file) {
        if (!file || !file.name.toLowerCase().endsWith('.mp3')) return null;
        try {
            const sliceSize = Math.min(file.size, 1024 * 1024 * 2); // Hasta 2 MB iniciales
            const buf = await file.slice(0, sliceSize).arrayBuffer();
            const view = new DataView(buf);
            if (view.byteLength < 10) return null;

            const id3 = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2));
            if (id3 !== 'ID3') return null;

            const version = view.getUint8(3);
            if (version < 3 || version > 4) return null;

            const tagSize =
                ((view.getUint8(6) & 0x7f) << 21) |
                ((view.getUint8(7) & 0x7f) << 14) |
                ((view.getUint8(8) & 0x7f) << 7) |
                (view.getUint8(9) & 0x7f);

            const end = Math.min(view.byteLength, 10 + tagSize);
            let pos = 10;
            const info = {};

            const decodeTextFrame = (start, len) => {
                if (len <= 1) return '';
                const enc = view.getUint8(start);
                const bytes = new Uint8Array(buf, start + 1, len - 1);
                let text = '';
                try {
                    if (enc === 1 || enc === 2) {
                        text = new TextDecoder('utf-16').decode(bytes);
                    } else if (enc === 3) {
                        text = new TextDecoder('utf-8').decode(bytes);
                    } else {
                        text = new TextDecoder('iso-8859-1').decode(bytes);
                    }
                } catch (e) {
                    text = String.fromCharCode(...bytes);
                }
                return text.replace(/\x00/g, '').trim();
            };

            while (pos + 10 < end) {
                const frameId = String.fromCharCode(
                    view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2), view.getUint8(pos + 3)
                );
                if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

                let frameSize;
                if (version === 4) {
                    frameSize =
                        ((view.getUint8(pos + 4) & 0x7f) << 21) |
                        ((view.getUint8(pos + 5) & 0x7f) << 14) |
                        ((view.getUint8(pos + 6) & 0x7f) << 7) |
                        (view.getUint8(pos + 7) & 0x7f);
                } else {
                    frameSize = view.getUint32(pos + 4);
                }

                pos += 10;
                if (frameSize <= 0 || pos + frameSize > end) break;

                if (frameId === 'TIT2') info.name = decodeTextFrame(pos, frameSize);
                else if (frameId === 'TPE1') info.artist = decodeTextFrame(pos, frameSize);
                else if (frameId === 'TALB') info.album = decodeTextFrame(pos, frameSize);
                else if (frameId === 'TYER' || frameId === 'TDRC') {
                    const y = decodeTextFrame(pos, frameSize).match(/\d{4}/);
                    if (y) info.year = y[0];
                } else if (frameId === 'TCON') {
                    info.genre = decodeTextFrame(pos, frameSize).replace(/^\(\d+\)/, '').trim();
                } else if (frameId === 'TRCK') {
                    const trk = parseInt(decodeTextFrame(pos, frameSize).split('/')[0], 10);
                    if (!isNaN(trk)) info.albumTrack = trk;
                } else if (frameId === 'APIC') {
                    const enc = view.getUint8(pos);
                    let p = pos + 1;
                    let mime = '';
                    while (p < pos + frameSize && view.getUint8(p) !== 0) {
                        mime += String.fromCharCode(view.getUint8(p++));
                    }
                    p++; // null
                    p++; // picture type
                    // Saltar descripcion
                    if (enc === 1 || enc === 2) {
                        while (p + 1 < pos + frameSize && !(view.getUint8(p) === 0 && view.getUint8(p + 1) === 0)) p += 2;
                        p += 2;
                    } else {
                        while (p < pos + frameSize && view.getUint8(p) !== 0) p++;
                        p++;
                    }
                    if (p < pos + frameSize) {
                        const imgBytes = new Uint8Array(buf, p, (pos + frameSize) - p);
                        const blob = new Blob([imgBytes], { type: mime || 'image/jpeg' });
                        info.coverUrl = URL.createObjectURL(blob);
                    }
                }

                pos += frameSize;
            }

            return Object.keys(info).length > 0 ? info : null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Busqueda opcional en catalogo musical (iTunes Search API) para autocompletar
     * titulo, artista, album, ano, genero, pista y portada en alta resolucion (600x600).
     */
    static async searchOnlineCatalog(query) {
        const cleanQuery = (query || '').trim();
        if (!cleanQuery) return [];
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQuery)}&entity=song&limit=6`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        return (data.results || []).map(item => ({
            name: item.trackName || '',
            artist: item.artistName || '',
            album: item.collectionName || '',
            year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
            genre: item.primaryGenreName || '',
            albumTrack: item.trackNumber || 1,
            durationMs: item.trackTimeMillis || 0,
            artworkUrl: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : ''
        }));
    }
}

window.MetadataResolver = MetadataResolver;
