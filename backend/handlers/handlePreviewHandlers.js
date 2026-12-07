// The Info tab's rotation handle preview: the Puzzle Maker's handle, from
// Portal 2's files, around the item's editor model when it has one
const fs = require("fs")
const path = require("path")
const { packages } = require("../packageManager")
const { findPortal2Resources } = require("../data")
const { loadHandleModel } = require("../utils/handleModels")
const { imageDataUrl } = require("../utils/imageDataUrl")

/** OBJs Make Model writes for another one (not models themselves) */
const MADE_FROM_OBJ = /_(sourcecoords|combined|lowdetail|editor)\.obj$/i

/**
 * The item's first editor model (what the Puzzle Maker shows): its OBJ,
 * MTL, and the textures the MTL names as data URLs. Null without one.
 */
function itemModel(item) {
    const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase()
    const dir = path.join(item.packagePath, ".bpee", safeId, "models")
    if (!fs.existsSync(dir)) return null
    const files = fs.readdirSync(dir)
    const objs = files
        .filter((f) => /\.obj$/i.test(f) && !MADE_FROM_OBJ.test(f))
        .map((f) => ({ f, index: Number(f.match(/_(\d+)\.obj$/i)?.[1] ?? 0) }))
        .sort((a, b) => a.index - b.index)
    if (!objs.length) return null
    const first = objs[0].f
    const editor = first.replace(/\.obj$/i, "_editor.obj")
    const shown = files.includes(editor) ? editor : first

    const obj = fs.readFileSync(path.join(dir, shown), "utf8")
    const mtlPath = path.join(dir, shown.replace(/\.obj$/i, ".mtl"))
    const mtl = fs.existsSync(mtlPath) ? fs.readFileSync(mtlPath, "utf8") : null
    const textures = {}
    for (const match of (mtl ?? "").matchAll(/^\s*map_K[ad]\s+(.+?)\s*$/gm)) {
        const name = match[1]
        if (textures[name]) continue
        const file = path.resolve(dir, name)
        // Only the item's own files
        if (!file.startsWith(path.resolve(dir) + path.sep)) continue
        try {
            if (fs.existsSync(file)) textures[name] = imageDataUrl(file)
        } catch (error) {
            console.warn(`Couldn't read the texture ${name}:`, error.message)
        }
    }
    return { obj, mtl, textures }
}

function register(ipcMain) {
    // withModel: false when the page has the item's model already
    ipcMain.handle(
        "get-handle-preview",
        async (event, { itemId, handle, withModel = true }) => {
            try {
                const item = packages
                    .flatMap((p) => p.items)
                    .find((i) => i.id === itemId)
                let model = null
                try {
                    model = item && withModel ? itemModel(item) : null
                } catch (error) {
                    console.warn(
                        `Couldn't load the editor model of "${item?.name}" for the handle preview:`,
                        error.message,
                    )
                }

                let handleModel = null
                let error = null
                if (handle && handle !== "HANDLE_NONE") {
                    const portal2 = await findPortal2Resources()
                    if (!portal2?.root) {
                        error =
                            "Portal 2 wasn't found, so its handles can't be shown"
                    } else {
                        try {
                            handleModel = loadHandleModel(handle, portal2.root)
                        } catch (loadError) {
                            error = loadError.message
                        }
                    }
                }
                return { success: true, handle: handleModel, model, error }
            } catch (error) {
                console.error("Failed to load the handle preview:", error)
                return { success: false, error: error.message }
            }
        },
    )
}

module.exports = { register, itemModel }
