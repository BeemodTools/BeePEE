// Talking to a window that may be gone. The item editor is a window of its
// own, so it stays open after the main window's closed, and a save from it
// then reaches handlers holding the destroyed main window: Electron throws
// "Object has been destroyed" at the window's first use.
const { BrowserWindow } = require("electron")

/** Whether a window is still there */
function isAlive(win) {
    return Boolean(
        win && !win.isDestroyed?.() && !win.webContents?.isDestroyed?.(),
    )
}

/** Send to a window's page, unless the window's gone */
function sendTo(win, channel, ...args) {
    if (isAlive(win)) win.webContents.send(channel, ...args)
}

/**
 * The window a dialog belongs to: this one while it's there, else the
 * focused one (the item editor that asked), else none
 */
function dialogParent(win) {
    if (isAlive(win)) return win
    const focused = BrowserWindow?.getFocusedWindow?.()
    return isAlive(focused) ? focused : undefined
}

module.exports = { isAlive, sendTo, dialogParent }
