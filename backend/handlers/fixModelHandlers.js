// The export toast's Fix: makes the editor models that are too detailed
// lighter (see utils/slimModel.js)
const path = require("path")
const { packages } = require("../packageManager")
const { logger } = require("../utils/logger")
const {
    MAX_VERTICES,
    heavyModels,
    packageEditorModels,
} = require("../utils/editorModel")
const { slimModel, CantSlim } = require("../utils/slimModel")

/** What undoes each item's fix: item ID -> functions */
const undos = new Map()

const findItem = (itemId) => {
    const item = packages.flatMap((p) => p.items).find((i) => i.id === itemId)
    if (!item) throw new Error("Item not found")
    return item
}

/** The models of an item that are too detailed for it to be done with */
const heavyModelsOf = (item) =>
    heavyModels(packageEditorModels(item.packagePath).models, item)

/** A package's file of an editor model */
function editorModelPath(packagePath, relative) {
    const root = path.resolve(packagePath, "resources", "models")
    const file = path.resolve(root, "props_map_editor", relative)
    if (!file.startsWith(root + path.sep)) {
        throw new Error(`${relative} isn't in the package`)
    }
    return file
}

/**
 * Remember how light a model got, for every item that uses it: it's not too
 * detailed anymore, though it's still over the cap
 */
function rememberLightest(model, vertices) {
    for (const item of packages.flatMap((p) => p.items)) {
        if (!model.folders.includes(item.itemFolder)) continue
        const key = model.path.toLowerCase()
        const lightestModels = { ...item.getMetadata()?.lightestModels }
        if (vertices > MAX_VERTICES) lightestModels[key] = vertices
        else if (key in lightestModels) delete lightestModels[key]
        else continue
        item.updateMetadata({ lightestModels })
    }
}

/**
 * Make a model lighter, trying twice: the decompiler sometimes fails for no
 * reason
 */
async function slimTwice(file, tools) {
    try {
        return await slimModel(file, tools)
    } catch (error) {
        if (error instanceof CantSlim) throw error
        console.log(`Trying again: ${error.message}`)
        return slimModel(file, tools)
    }
}

/**
 * Make an item's editor models lighter
 * @returns {Promise<{vertices: number, changed: boolean, animated: boolean}>}
 *   vertices: the most one of them has now; changed: it can be undone;
 *   animated: one is of a kind that can't be made lighter
 */
async function fixItem(item) {
    const { getStudioMDLPath } = require("../utils/mdlConverter")
    const { getCrowbarPath } = require("../utils/vmf2obj")
    const tools = {
        studiomdlPath: getStudioMDLPath(),
        crowbarPath: getCrowbarPath(),
    }
    const result = { vertices: 0, changed: false, animated: false }
    const restores = []
    undos.set(item.id, restores)
    for (const model of heavyModelsOf(item)) {
        let vertices = model.vertices
        try {
            const slim = await slimTwice(
                editorModelPath(item.packagePath, model.path),
                tools,
            )
            vertices = slim.after
            if (slim.restore) {
                restores.push(slim.restore)
                result.changed = true
                global.titleManager?.setUnsavedChanges(true)
            }
            console.log(
                `${model.path}: ${slim.before.toLocaleString("en-US")} vertices to ${slim.after.toLocaleString("en-US")}`,
            )
        } catch (error) {
            if (!(error instanceof CantSlim)) {
                // All of the item's models, or none
                for (const restore of restores.splice(0)) restore()
                throw error
            }
            console.log(`${model.path} can't be made lighter: ${error.message}`)
            result.animated = true
        }
        rememberLightest(model, vertices)
        result.vertices = Math.max(result.vertices, vertices)
    }
    return result
}

function register(ipcMain) {
    ipcMain.handle("fix-item-model", async (event, { itemId }) => {
        try {
            const item = findItem(itemId)
            const result = await logger.section(
                `Making the editor model of "${item.name}" lighter`,
                () => fixItem(item),
            )
            return { success: true, ...result }
        } catch (error) {
            // Logged as the failed step
            return { success: false, error: error.message }
        }
    })

    ipcMain.handle("undo-fix-item-model", async (event, { itemId }) => {
        try {
            const item = findItem(itemId)
            for (const restore of undos.get(itemId) ?? []) restore()
            undos.delete(itemId)
            global.titleManager?.setUnsavedChanges(true)
            console.log(`Put the editor model of "${item.name}" back`)
            return { success: true }
        } catch (error) {
            console.error(
                `Failed to put the editor model of item ${itemId} back:`,
                error,
            )
            return { success: false, error: error.message }
        }
    })

    // The same export again, with the fixed models
    ipcMain.handle("export-again", () => require("../menu").exportAgain())
}

module.exports = { register }
