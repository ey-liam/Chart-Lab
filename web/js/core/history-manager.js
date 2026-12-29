/**
 * Chart-Lab - Gestor de Historial Deshacer / Rehacer (Ctrl+Z / Ctrl+Y) y Portapapeles
 * Autor: Ey-Liam
 */
class HistoryManager {
    constructor(maxSteps = 60) {
        this.maxSteps = maxSteps;
        this.undoStack = [];
        this.redoStack = [];
        this.clipboard = null; // { kind: 'vocalNote' | 'vocalPhrase' | 'chartNote', data: ... }
        this.onChange = null;
    }

    clear() {
        this.undoStack = [];
        this.redoStack = [];
        this._notify();
    }

    /**
     * Guarda una instantanea antes de ejecutar un cambio reversible
     */
    push(label, snapshotObj) {
        try {
            const serialized = JSON.stringify(snapshotObj);
            // Evitar apilar dos estados identicos seguidos
            const top = this.undoStack[this.undoStack.length - 1];
            if (top && top.serialized === serialized) return;

            this.undoStack.push({
                label: label || 'Accion',
                serialized,
                timestamp: Date.now()
            });

            if (this.undoStack.length > this.maxSteps) {
                this.undoStack.shift();
            }

            // Cualquier accion nueva limpia el historial de Rehacer
            this.redoStack = [];
            this._notify();
        } catch (err) {
            console.warn('[HistoryManager] Error guardando historial:', err);
        }
    }

    canUndo() {
        return this.undoStack.length > 0;
    }

    canRedo() {
        return this.redoStack.length > 0;
    }

    peekUndoLabel() {
        const top = this.undoStack[this.undoStack.length - 1];
        return top ? top.label : '';
    }

    peekRedoLabel() {
        const top = this.redoStack[this.redoStack.length - 1];
        return top ? top.label : '';
    }

    /**
     * Deshace la ultima accion y guarda el estado actual en redoStack
     */
    undo(currentSnapshotObj) {
        if (!this.canUndo()) return null;
        const entry = this.undoStack.pop();
        try {
            this.redoStack.push({
                label: entry.label,
                serialized: JSON.stringify(currentSnapshotObj),
                timestamp: Date.now()
            });
            this._notify();
            return {
                label: entry.label,
                state: JSON.parse(entry.serialized)
            };
        } catch (err) {
            console.warn('[HistoryManager] Error al deshacer:', err);
            return null;
        }
    }

    /**
     * Rehace la ultima accion deshecha y guarda el estado actual en undoStack
     */
    redo(currentSnapshotObj) {
        if (!this.canRedo()) return null;
        const entry = this.redoStack.pop();
        try {
            this.undoStack.push({
                label: entry.label,
                serialized: JSON.stringify(currentSnapshotObj),
                timestamp: Date.now()
            });
            this._notify();
            return {
                label: entry.label,
                state: JSON.parse(entry.serialized)
            };
        } catch (err) {
            console.warn('[HistoryManager] Error al rehacer:', err);
            return null;
        }
    }

    setClipboard(kind, data) {
        try {
            this.clipboard = {
                kind,
                data: JSON.parse(JSON.stringify(data))
            };
            return true;
        } catch (e) {
            return false;
        }
    }

    getClipboard() {
        if (!this.clipboard) return null;
        try {
            return {
                kind: this.clipboard.kind,
                data: JSON.parse(JSON.stringify(this.clipboard.data))
            };
        } catch (e) {
            return null;
        }
    }

    _notify() {
        if (typeof this.onChange === 'function') {
            this.onChange({
                undoCount: this.undoStack.length,
                redoCount: this.redoStack.length,
                undoLabel: this.peekUndoLabel(),
                redoLabel: this.peekRedoLabel()
            });
        }
    }
}

window.HistoryManager = HistoryManager;
