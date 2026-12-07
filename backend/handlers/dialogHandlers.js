/**
 * Dialog and preview handlers - icons, models
 */

const { dialog } = require("electron")
const fs = require("fs")
const path = require("path")
const { packages } = require("../packageManager")
const {
    sendItemUpdateToEditor,
    createModelPreviewWindow,
} = require("../items/itemEditor")
const { Instance } = require("../items/Instance")
const { behindSurfaceParts } = require("../utils/behindSurface")
const { convertVmfToObj } = require("../utils/vmf2obj")
const { instanceModel, findItem } = require("./iconHandlers")
const { Item } = require("../models/items")
const { createIconPreviewWindow, loadOriginalItemJSON } = require("./shared")
const { logger } = require("../utils/logger")
const { sendTo, dialogParent } = require("../utils/windowSafe")

/**
 * The OBJs in a models folder that Make Model writes for another one: its
 * editor model, props at their lowest detail, studiomdl's input
 */
const MADE_FROM_OBJ = /_(sourcecoords|combined|lowdetail|editor)\.obj$/i

/**
 * Convert a file path to a beep:// URL for secure protocol
 */
function toBeepUrl(p) {
    if (!p) return null

    try {
        // Remove any existing protocol prefixes
        let cleanPath = p
            .replace(/^file:\/\/\//, "")
            .replace(/^file:\/\//, "")
            .replace(/^beep:\/\//, "")

        // Handle Windows drive letters
        if (process.platform === "win32") {
            if (cleanPath.match(/^[a-z]\//)) {
                cleanPath =
                    cleanPath.charAt(0).toUpperCase() + ":" + cleanPath.slice(1)
            } else if (cleanPath.match(/^[a-z]:\//)) {
                cleanPath =
                    cleanPath.charAt(0).toUpperCase() + cleanPath.slice(1)
            }
        }

        // Normalize path and convert backslashes to forward slashes
        const normalized = path.normalize(cleanPath).replace(/\\/g, "/")

        return `beep://${normalized}`
    } catch (error) {
        console.error(`Failed to make a beep:// URL for ${p}:`, error)
        return null
    }
}

/**
 * Open an instance's model with what it has behind the item's surface
 * outlined (the Instances tab's warning, clicked): a saved instance's
 * (instanceKey), or a VMF the item doesn't have saved yet (vmfPath). What's
 * behind is turned as the converter turns the model (x, z, -y). With no model
 * to show (an instance of only logic entities), it's shown on its own.
 */
async function showBehindSurface({ itemId, instanceKey, vmfPath, title }) {
    const item = findItem(itemId)
    const frame = item.instanceFrame()
    if (!frame) {
        throw new Error("This item's instances are meant to be outside the map")
    }

    let vmf = vmfPath
    let model = null
    let modelError = null
    try {
        if (vmf) {
            // Made now, in the item's staging folder
            const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase()
            const folder = path.join(
                item.packagePath,
                ".bpee",
                safeId,
                "behind",
            )
            fs.rmSync(folder, { recursive: true, force: true })
            model = await convertVmfToObj(vmf, {
                outputDir: folder,
                textureStyle: "cartoon",
            })
        } else {
            const instance = item.instances?.[instanceKey]
            if (!instance?.Name) throw new Error("Instance not found")
            vmf = Instance.getCleanPath(item.packagePath, instance.Name)
            // The icon maker's (kept until the VMF changes)
            model = await instanceModel(item, instanceKey)
        }
    } catch (error) {
        if (!vmf || !fs.existsSync(vmf)) throw error
        console.warn(
            `No model of ${path.basename(vmf)} to show: ${error.message}`,
        )
        modelError = error.message
    }

    const parts = behindSurfaceParts(vmf, frame)
    const turn = ([x, y, z]) => [x, z, -y]
    createModelPreviewWindow({
        key: `behind-surface:${vmf}`,
        objPath: model?.objPath ?? null,
        objUrl: model ? toBeepUrl(model.objPath) : null,
        mtlUrl: model?.mtlPath ? toBeepUrl(model.mtlPath) : null,
        title,
        behindSurface: {
            surface: parts.surface,
            brushes: parts.brushes.map(({ depth, faces }) => ({
                depth,
                faces: faces.map((face) => face.map(turn)),
            })),
            entities: parts.entities.map((entity) => ({
                ...entity,
                origin: turn(entity.origin),
            })),
            modelError,
        },
    })
}

function register(ipcMain, mainWindow) {
    // Show what an instance has behind the item's surface, in 3D
    ipcMain.handle(
        "show-behind-surface",
        async (event, { itemId, instanceKey, vmfPath, title }) => {
            try {
                await showBehindSurface({ itemId, instanceKey, vmfPath, title })
                return { success: true }
            } catch (error) {
                console.error(
                    `Failed to show what an instance of item ${itemId} has behind its surface:`,
                    error,
                )
                return { success: false, error: error.message }
            }
        },
    )

    // Register icon preview handler
    ipcMain.handle(
        "show-icon-preview",
        async (event, { iconPath, itemName }) => {
            try {
                if (!iconPath || !fs.existsSync(iconPath)) {
                    // Like a staged icon replaced since
                    dialog.showErrorBox(
                        "Can't Show the Icon",
                        `The icon's file isn't there anymore:\n${iconPath}`,
                    )
                    throw new Error("Icon file not found")
                }

                createIconPreviewWindow(iconPath, itemName, mainWindow)

                return { success: true }
            } catch (error) {
                console.error(
                    `Failed to show the icon preview of ${iconPath}:`,
                    error,
                )
                throw error
            }
        },
    )

    // List model segments for an item (persistent storage)
    ipcMain.handle("list-model-segments", async (event, { itemId }) => {
        try {
            const item = packages
                .flatMap((p) => p.items)
                .find((i) => i.id === itemId)
            if (!item) {
                return { success: false, error: "Item not found", segments: [] }
            }

            const itemName = item.id
                .replace(/[^a-zA-Z0-9_-]/g, "_")
                .toLowerCase()
            let modelsDir = path.join(
                item.packagePath,
                ".bpee",
                itemName,
                "models",
            )

            // Fall back to old tempmdl location for backward compatibility
            if (!fs.existsSync(modelsDir)) {
                const legacyDir = path.join(
                    item.packagePath,
                    ".bpee",
                    "tempmdl",
                )
                if (fs.existsSync(legacyDir)) {
                    modelsDir = legacyDir
                } else {
                    return { success: true, segments: [], modelsDir: null }
                }
            }

            const files = fs.readdirSync(modelsDir)
            const objFiles = files
                .filter((f) => f.endsWith(".obj") && !MADE_FROM_OBJ.test(f))
                .map((f) => {
                    // Parse segment index from filename: itemName_X.obj
                    const match = f.match(/_(\d+)\.obj$/i)
                    const index = match ? parseInt(match[1], 10) : 0
                    // Its editor model (what the Puzzle Maker shows),
                    // when Make Model made one
                    const editor = f.replace(/\.obj$/i, "_editor.obj")
                    const shown = files.includes(editor) ? editor : f
                    const objPath = path.join(modelsDir, shown)
                    const mtlPath = path.join(
                        modelsDir,
                        shown.replace(".obj", ".mtl"),
                    )
                    return {
                        name: f,
                        path: objPath,
                        mtlPath: fs.existsSync(mtlPath) ? mtlPath : null,
                        index,
                        label: `Segment ${index}`,
                    }
                })
                .sort((a, b) => a.index - b.index)

            return { success: true, segments: objFiles, modelsDir }
        } catch (error) {
            console.error(
                `Failed to list the model segments of item ${itemId}:`,
                error,
            )
            return { success: false, error: error.message, segments: [] }
        }
    })

    // Register model preview handler
    ipcMain.handle(
        "show-model-preview",
        async (event, { objPath, mtlPath, title, segments = null }) => {
            try {
                if (!objPath || !fs.existsSync(objPath)) {
                    throw new Error("OBJ file not found")
                }

                // If objPath is a directory, find the first OBJ file in it
                let actualObjPath = objPath
                let actualMtlPath = mtlPath

                const stats = fs.statSync(objPath)
                if (stats.isDirectory()) {
                    const files = fs.readdirSync(objPath)

                    // First, try to find the combined file
                    let objFile = files.find(
                        (f) =>
                            f.includes("_combined.obj") &&
                            !f.includes("_sourcecoords"),
                    )

                    // If no combined file, fall back to any .obj file
                    if (!objFile) {
                        objFile = files.find(
                            (f) =>
                                f.endsWith(".obj") &&
                                !f.includes("_sourcecoords") &&
                                !f.includes("_lowdetail"),
                        )
                    }

                    if (!objFile) {
                        throw new Error(
                            "No OBJ files found in models directory",
                        )
                    }

                    actualObjPath = path.join(objPath, objFile)
                    actualMtlPath = actualObjPath.replace(".obj", ".mtl")
                }

                // Convert paths to beep:// URLs
                const objUrl = toBeepUrl(actualObjPath)
                const mtlUrl =
                    actualMtlPath && fs.existsSync(actualMtlPath)
                        ? toBeepUrl(actualMtlPath)
                        : null

                // Transform segments to include beep:// URLs
                const segmentsWithUrls = segments
                    ? segments.map((seg) => ({
                          ...seg,
                          objUrl: toBeepUrl(seg.path),
                          mtlUrl: seg.mtlPath ? toBeepUrl(seg.mtlPath) : null,
                      }))
                    : null

                logger.debug(
                    `Opening the model preview of ${actualObjPath} (${mtlUrl ? "with" : "without"} MTL, ${segmentsWithUrls?.length || 0} segments)`,
                )

                // Create the preview window with model data
                createModelPreviewWindow({
                    objPath: actualObjPath,
                    objUrl,
                    mtlUrl,
                    title: title || "Model Preview",
                    segments: segmentsWithUrls,
                })
                return { success: true }
            } catch (error) {
                console.error(
                    `Failed to show the model preview of ${objPath}:`,
                    error,
                )
                throw error
            }
        },
    )

    // Register icon file browse handler (for staging)
    ipcMain.handle("browse-for-icon-file", async (event) => {
        try {
            const result = await dialog.showOpenDialog(
                dialogParent(mainWindow),
                {
                    title: "Select Icon File",
                    properties: ["openFile"],
                    filters: [
                        {
                            name: "Image Files",
                            extensions: ["png", "jpg", "jpeg", "tga", "vtf"],
                        },
                        {
                            name: "All Files",
                            extensions: ["*"],
                        },
                    ],
                },
            )

            if (result.canceled || result.filePaths.length === 0) {
                return { success: false, canceled: true }
            }

            const selectedFilePath = result.filePaths[0]
            const fileName = path.basename(selectedFilePath)
            const fileExt = path.extname(fileName).toLowerCase()

            const validExtensions = [".png", ".jpg", ".jpeg", ".tga", ".vtf"]
            if (!validExtensions.includes(fileExt)) {
                throw new Error(
                    "Selected file must be an image file (PNG, JPG, TGA, or VTF)",
                )
            }

            return {
                success: true,
                filePath: selectedFilePath,
                fileName: fileName,
            }
        } catch (error) {
            console.error("Failed to browse for icon file:", error)
            return { success: false, error: error.message }
        }
    })

    // Register icon browse handler (with immediate save)
    ipcMain.handle("browse-for-icon", async (event, { itemId }) => {
        try {
            const item = packages
                .flatMap((p) => p.items)
                .find((i) => i.id === itemId)
            if (!item) {
                throw new Error("Item not found")
            }

            const result = await dialog.showOpenDialog(
                dialogParent(mainWindow),
                {
                    title: "Select Icon File",
                    properties: ["openFile"],
                    filters: [
                        {
                            name: "Image Files",
                            extensions: ["png", "jpg", "jpeg", "tga", "vtf"],
                        },
                        {
                            name: "All Files",
                            extensions: ["*"],
                        },
                    ],
                },
            )

            if (result.canceled || result.filePaths.length === 0) {
                return { success: false, canceled: true }
            }

            const selectedFilePath = result.filePaths[0]
            const fileName = path.basename(selectedFilePath)
            const fileExt = path.extname(fileName).toLowerCase()

            const validExtensions = [".png", ".jpg", ".jpeg", ".tga", ".vtf"]
            if (!validExtensions.includes(fileExt)) {
                throw new Error(
                    "Selected file must be an image file (PNG, JPG, TGA, or VTF)",
                )
            }

            // Get the current icon path or create a new one
            let targetIconPath
            if (item.icon && fs.existsSync(item.icon)) {
                const currentDir = path.dirname(item.icon)
                const currentBaseName = path.basename(
                    item.icon,
                    path.extname(item.icon),
                )
                targetIconPath = path.join(
                    currentDir,
                    currentBaseName + fileExt,
                )

                if (item.icon !== targetIconPath && fs.existsSync(item.icon)) {
                    fs.unlinkSync(item.icon)
                }
            } else {
                const iconDir = path.join(
                    item.packagePath,
                    "resources",
                    "BEE2",
                    "items",
                    "beepkg",
                )
                if (!fs.existsSync(iconDir)) {
                    fs.mkdirSync(iconDir, { recursive: true })
                }
                const safeItemName = item.name
                    .replace(/[^a-zA-Z0-9_-]/g, "_")
                    .toLowerCase()
                targetIconPath = path.join(iconDir, safeItemName + fileExt)
            }

            fs.copyFileSync(selectedFilePath, targetIconPath)

            // Convert icon to VTF using item ID for unique path
            const { convertImageToVTF } = require("../utils/vtfConverter")
            const vtfPath = path.join(
                item.packagePath,
                `resources/materials/models/props_map_editor/palette/bpee/${item.id}`,
                `${item.id}.vtf`,
            )
            try {
                await convertImageToVTF(selectedFilePath, vtfPath, {
                    format: "DXT5",
                    generateMipmaps: true,
                })
                console.log(
                    `Converted ${fileName} to VTF for the icon of "${item.name}"`,
                )
            } catch (error) {
                console.error(
                    `Failed to convert the icon of "${item.name}" to VTF:`,
                    error,
                )
            }

            // Update the item's icon path in the properties file
            const propertiesPath = path.join(
                item.fullItemPath,
                "properties.json",
            )
            if (fs.existsSync(propertiesPath)) {
                const properties = JSON.parse(
                    fs.readFileSync(propertiesPath, "utf-8"),
                )
                const bee2ItemsPath = path.join(
                    item.packagePath,
                    "resources",
                    "BEE2",
                    "items",
                )
                const relativePath = path.relative(
                    bee2ItemsPath,
                    targetIconPath,
                )

                if (!properties.Properties) properties.Properties = {}
                if (!properties.Properties.Icon) properties.Properties.Icon = {}
                properties.Properties.Icon["0"] = relativePath.replace(
                    /\\/g,
                    "/",
                )

                fs.writeFileSync(
                    propertiesPath,
                    JSON.stringify(properties, null, 2),
                )
            }

            // Update editoritems.json to use item-specific palette path
            const editorItemsPath = path.join(
                item.fullItemPath,
                "editoritems.json",
            )
            if (fs.existsSync(editorItemsPath)) {
                const editorItems = JSON.parse(
                    fs.readFileSync(editorItemsPath, "utf-8"),
                )
                const editor = editorItems.Item?.Editor
                if (editor?.SubType) {
                    const subType = Array.isArray(editor.SubType)
                        ? editor.SubType[0]
                        : editor.SubType

                    if (!subType.Palette) subType.Palette = {}
                    subType.Palette.Image = `palette/bpee/${item.id}/${item.id}`

                    fs.writeFileSync(
                        editorItemsPath,
                        JSON.stringify(editorItems, null, 2),
                    )
                }
            }

            // Reload the item to get updated data
            const updatedItemInstance = new Item({
                packagePath: item.packagePath,
                itemJSON: loadOriginalItemJSON(item.packagePath, item.id),
            })
            const updatedItem = updatedItemInstance.toJSON()

            sendTo(mainWindow, "item-updated", updatedItem)
            sendItemUpdateToEditor(itemId, updatedItem)

            return { success: true, iconPath: targetIconPath }
        } catch (error) {
            console.error(`Failed to set the icon of item ${itemId}:`, error)
            dialog.showErrorBox(
                "Failed to Set Icon",
                `Could not set icon: ${error.message}`,
            )
            return { success: false, error: error.message }
        }
    })
}

module.exports = { register }
