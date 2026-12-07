/**
 * Item Importer: pick another .bpee and copy selected items/signages
 * into the currently loaded package.
 *
 * Flow: the Edit menu calls startImportFlow, which shows the file picker
 * over the MAIN window, extracts the chosen .bpee into a temp staging dir,
 * builds a manifest (items + signages with names/icons/collision flags) and
 * only then opens the importer window; the window fetches the manifest via
 * import-items-manifest. import-items-execute copies the selected entries'
 * files into the current package (an item's folders and instances, the
 * files those and its conditions use, BeePEE's own data for it), adds them
 * to info.json with the config groups and brush templates they use, reloads
 * the package in memory and refreshes the UI. Entries whose ID already
 * exists are skipped.
 */

const fs = require("fs")
const path = require("path")
const os = require("os")
const { dialog } = require("electron")
const { logger } = require("../utils/logger")
const { Instance } = require("../items/Instance")
const { findPortal2Resources } = require("../data")
const { toObject } = require("../utils/keyvalues")
const { forgetIndexes } = require("../utils/mdlDependencies")
const {
    configTexts,
    contentFiles,
    filesUsed,
    namesIn,
} = require("../utils/packageFiles")
const { sendTo, dialogParent } = require("../utils/windowSafe")

/** "1 item", "3 items" */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`

/** A key of an object, whatever its case ("ConfigGroup", "configgroup") */
function keyOf(object, key) {
    return Object.keys(object ?? {}).find(
        (k) => k.toLowerCase() === key.toLowerCase(),
    )
}

/** A key's value, whatever the key's case */
const valueOf = (object, key) =>
    object && typeof object === "object"
        ? object[keyOf(object, key)]
        : undefined

/** An object's ID, lowercase */
const idOf = (object) => String(valueOf(object, "ID") ?? "").toLowerCase()

/**
 * The IDs of the config groups an item's conditions read with GetItemConfig
 * (Set Color blocks' colors, ...), lowercase
 */
function configGroupsRead(itemDirs) {
    const ids = new Set()
    const visit = (node) => {
        if (Array.isArray(node)) return node.forEach(visit)
        if (!node || typeof node !== "object") return
        for (const [key, value] of Object.entries(node)) {
            if (/itemconfig/i.test(key)) {
                for (const block of [value].flat()) {
                    if (idOf(block)) ids.add(idOf(block))
                }
            }
            visit(value)
        }
    }
    for (const dir of itemDirs) {
        const cfg = path.join(dir, "vbsp_config.cfg")
        const json = path.join(dir, "vbsp_config.json")
        try {
            if (fs.existsSync(cfg))
                visit(toObject(fs.readFileSync(cfg, "utf8")))
            else if (fs.existsSync(json)) visit(readJson(json))
        } catch (error) {
            console.warn(
                `Couldn't read the conditions in ${dir}: ${error.message}`,
            )
        }
    }
    return ids
}

// One import session at a time
let staging = null // { dir, info, sourceName, manifest }

function readJson(p) {
    try {
        return JSON.parse(fs.readFileSync(p, "utf-8"))
    } catch {
        return null
    }
}

function toArray(v) {
    if (!v) return []
    return Array.isArray(v) ? v : [v]
}

function fileToDataUrl(p) {
    try {
        if (!p || !fs.existsSync(p)) return null
        return `data:image/png;base64,${fs.readFileSync(p).toString("base64")}`
    } catch {
        return null
    }
}

// First style folder of an item entry ("BEE2_CLEAN": "folder" or {folder})
function entryFolders(entry) {
    const folders = new Set()
    const styles = entry?.Version?.Styles || {}
    for (const v of Object.values(styles)) {
        if (typeof v === "string") folders.add(v)
        else if (v && typeof v === "object" && v.folder) folders.add(v.folder)
    }
    return [...folders]
}

// Item display info from its (source) folder
function itemDisplayInfo(sourceDir, folder, entry) {
    const itemDir = path.join(sourceDir, "items", folder.toLowerCase())
    let name = entry.ID
    let iconAbs = null
    const ed = readJson(path.join(itemDir, "editoritems.json"))
    let sub = ed?.Item?.Editor?.SubType
    if (Array.isArray(sub)) sub = sub[0]
    if (sub?.Name) name = sub.Name
    const props = readJson(path.join(itemDir, "properties.json"))
    const iconRel =
        props?.Properties?.Icon?.["0"] ||
        (typeof props?.Properties?.Icon === "string"
            ? props.Properties.Icon
            : null) ||
        (sub?.Palette?.Image
            ? String(sub.Palette.Image).replace(/^palette\//i, "")
            : null)
    if (iconRel) {
        iconAbs = path.join(sourceDir, "resources", "BEE2", "items", iconRel)
    }
    return { name, iconRel, iconAbs }
}

// Signage icon path resolution (same rules as Package.load)
function signageIconAbs(baseDir, icon) {
    if (!icon) return null
    const pathPart = icon.includes(":") ? icon.split(":")[1] : icon
    return path.join(baseDir, "resources", "BEE2", pathPart)
}

/**
 * Whether a file is inside a folder: names from the package imported from
 * ("../../x.vmf") can't lead out of it, or out of the one they go into
 */
function isInside(file, dir) {
    const relative = path.relative(path.resolve(dir), path.resolve(file))
    return (
        relative !== "" &&
        !relative.startsWith("..") &&
        !path.isAbsolute(relative)
    )
}

function ensureDirFor(filePath) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
}

// Copy a file unless the destination already exists (never clobber the
// current package's own assets)
function copyFileSafe(src, dest) {
    if (!fs.existsSync(src) || fs.existsSync(dest)) return false
    ensureDirFor(dest)
    fs.copyFileSync(src, dest)
    return true
}

function copyDirSafe(src, dest) {
    if (!fs.existsSync(src)) return false
    fs.cpSync(src, dest, { recursive: true, force: false, errorOnExist: false })
    return true
}

// All files under dir (relative paths, forward slashes)
function walkFiles(dir, base = dir, out = []) {
    if (!fs.existsSync(dir)) return out
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, e.name)
        if (e.isDirectory()) walkFiles(abs, base, out)
        else out.push(path.relative(base, abs).split(path.sep).join("/"))
    }
    return out
}

function cleanupStaging() {
    if (staging?.dir) {
        try {
            fs.rmSync(staging.dir, { recursive: true, force: true })
        } catch (err) {
            console.warn(
                `Failed to remove the import staging directory ${staging.dir}:`,
                err,
            )
        }
    }
    staging = null
}

// Menu entry point: file picker over the main window first, then extract
// and open the importer window with the manifest ready.
async function startImportFlow(mainWindow) {
    const {
        getCurrentPackageDir,
        extractPackage,
        processVdfFiles,
    } = require("../packageManager")
    try {
        const targetDir = getCurrentPackageDir()
        if (!targetDir) return

        const result = await dialog.showOpenDialog(dialogParent(mainWindow), {
            title: "Import from Package",
            properties: ["openFile"],
            filters: [{ name: "BeePEE Package", extensions: ["bpee"] }],
        })
        if (result.canceled || !result.filePaths?.length) return
        const sourcePath = result.filePaths[0]

        const title = `Reading ${sourcePath} to import from it`
        const prepared = await logger.section(title, async () => {
            cleanupStaging()
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpee-import-"))
            await extractPackage(sourcePath, dir)
            processVdfFiles(dir)

            const info = readJson(path.join(dir, "info.json"))
            if (!info) {
                fs.rmSync(dir, { recursive: true, force: true })
                dialog.showErrorBox(
                    "Import Failed",
                    "That file doesn't look like a BeePEE package (no info.json).",
                )
                return {
                    success: false,
                    error: "It has no info.json, so it isn't a BeePEE package",
                }
            }
            const sourceName =
                info.Name || info.ID || path.basename(sourcePath, ".bpee")

            const targetInfo = readJson(path.join(targetDir, "info.json")) || {}
            const existingItemIds = new Set(
                toArray(targetInfo.Item).map((i) => i.ID),
            )
            const existingSignageIds = new Set(
                toArray(targetInfo.Signage).map((s) => s.ID),
            )

            const items = toArray(info.Item)
                .filter((e) => e && e.ID)
                .map((entry) => {
                    const folders = entryFolders(entry)
                    const display = folders.length
                        ? itemDisplayInfo(dir, folders[0], entry)
                        : { name: entry.ID, iconAbs: null }
                    return {
                        id: entry.ID,
                        name: display.name,
                        icon: fileToDataUrl(display.iconAbs),
                        exists: existingItemIds.has(entry.ID),
                    }
                })

            const signages = toArray(info.Signage)
                .filter((s) => s && typeof s === "object" && s.ID)
                .map((sig) => {
                    // Prefer the Clean icon, else the first style with one
                    let icon = null
                    const styles = sig.Styles || {}
                    const cfgs = [
                        styles.BEE2_CLEAN,
                        ...Object.values(styles),
                    ].filter((v) => v && typeof v === "object")
                    for (const cfg of cfgs) {
                        icon = fileToDataUrl(signageIconAbs(dir, cfg.icon))
                        if (icon) break
                    }
                    return {
                        id: sig.ID,
                        name: sig.Name || sig.ID,
                        icon,
                        exists: existingSignageIds.has(sig.ID),
                    }
                })

            staging = {
                dir,
                info,
                sourceName,
                manifest: { success: true, sourceName, items, signages },
            }
            console.log(
                `Found ${plural(items.length, "item")} and ${plural(signages.length, "signage")} in "${sourceName}"`,
            )
            return { success: true }
        })
        if (!prepared.success) return

        // Everything's ready - now show the window
        require("../items/itemEditor").createImportItemsWindow(mainWindow)
    } catch (error) {
        console.error("Failed to start import:", error)
        cleanupStaging()
        dialog.showErrorBox("Import Failed", error.message)
    }
}

function register(ipcMain, mainWindow) {
    const { packages, getCurrentPackageDir } = require("../packageManager")

    // The importer window asks for the manifest prepared by startImportFlow
    ipcMain.handle("import-items-manifest", async () => {
        if (!staging?.manifest) {
            return { success: false, error: "No import in progress" }
        }
        return staging.manifest
    })

    // Copy the selected entries into the current package
    ipcMain.handle(
        "import-items-execute",
        async (event, { itemIds = [], signageIds = [] } = {}) => {
            const source = staging ? ` from "${staging.sourceName}"` : ""
            const title = `Importing ${plural(itemIds?.length ?? 0, "item")} and ${plural(signageIds?.length ?? 0, "signage")}${source}`
            return logger.section(title, async () => {
                try {
                    if (!staging) {
                        return {
                            success: false,
                            error: "No import in progress",
                        }
                    }
                    const targetDir = getCurrentPackageDir()
                    if (!targetDir) {
                        return { success: false, error: "No package is loaded" }
                    }
                    const { dir: sourceDir, info: sourceInfo } = staging

                    const infoPath = path.join(targetDir, "info.json")
                    const targetInfo = readJson(infoPath)
                    if (!targetInfo) {
                        return {
                            success: false,
                            error: "Current package has no info.json",
                        }
                    }
                    targetInfo.Item = toArray(targetInfo.Item)
                    targetInfo.Signage = toArray(targetInfo.Signage)
                    const existingItemIds = new Set(
                        targetInfo.Item.map((i) => i.ID),
                    )
                    const existingSignageIds = new Set(
                        targetInfo.Signage.map((s) => s.ID),
                    )

                    const skipped = { items: [], signages: [] }
                    const imported = { items: 0, signages: 0 }

                    // Pre-walk source resources once for id-matching copies
                    const sourceResourceFiles = walkFiles(
                        path.join(sourceDir, "resources"),
                    )

                    // The files the items' instances and conditions use
                    // (autopacked ones): the autopacker's search tells,
                    // with Portal 2's files to tell what's the game's
                    const portal2Root = itemIds.length
                        ? (await findPortal2Resources())?.root
                        : null
                    if (itemIds.length && !portal2Root) {
                        console.warn(
                            "Portal 2 wasn't found, so the files the items' instances use are only imported when they're named after the item",
                        )
                    }
                    const sourceFiles = contentFiles(sourceDir)
                    let usedFilesCopied = 0
                    // Instance files the items name that the source package
                    // doesn't have
                    const missingInstances = []

                    // Config groups (the items' colors, ...)
                    const groupsKey =
                        keyOf(targetInfo, "ConfigGroup") ?? "ConfigGroup"
                    const targetGroups = toArray(targetInfo[groupsKey])
                    const sourceGroups = toArray(
                        sourceInfo[keyOf(sourceInfo, "ConfigGroup")],
                    )
                    let groupsAdded = 0

                    // Brush templates (TemplateBrush results' ID), in the
                    // package's templates folder
                    const templatesKey =
                        keyOf(targetInfo, "BrushTemplate") ?? "BrushTemplate"
                    const targetTemplates = toArray(targetInfo[templatesKey])
                    const sourceTemplates = toArray(
                        sourceInfo[keyOf(sourceInfo, "BrushTemplate")],
                    )
                    let templatesAdded = 0

                    // ---- Items ----
                    for (const itemId of itemIds) {
                        const entry = toArray(sourceInfo.Item).find(
                            (e) => e && e.ID === itemId,
                        )
                        if (!entry) continue
                        if (existingItemIds.has(itemId)) {
                            skipped.items.push(itemId)
                            continue
                        }

                        // Deep-copy the entry; item folders that clash with an
                        // existing (different) item's folder get a new name
                        const newEntry = JSON.parse(JSON.stringify(entry))
                        const folderMap = {}
                        for (const folder of entryFolders(entry)) {
                            const lower = folder.toLowerCase()
                            let dest = lower
                            if (
                                fs.existsSync(
                                    path.join(targetDir, "items", dest),
                                )
                            ) {
                                let i = 2
                                dest = `${lower}_imp`
                                while (
                                    fs.existsSync(
                                        path.join(targetDir, "items", dest),
                                    )
                                ) {
                                    dest = `${lower}_imp${i++}`
                                }
                            }
                            folderMap[folder] = dest
                            copyDirSafe(
                                path.join(sourceDir, "items", lower),
                                path.join(targetDir, "items", dest),
                            )
                        }
                        // Rewrite folder references in the entry
                        const styles = newEntry?.Version?.Styles || {}
                        for (const [k, v] of Object.entries(styles)) {
                            if (typeof v === "string" && folderMap[v]) {
                                styles[k] = folderMap[v]
                            } else if (v && typeof v === "object") {
                                if (v.folder && folderMap[v.folder]) {
                                    const nf = folderMap[v.folder]
                                    if (v.Append) {
                                        v.Append = String(v.Append).replace(
                                            new RegExp(`^${v.folder}/`, "i"),
                                            `${nf}/`,
                                        )
                                    }
                                    v.folder = nf
                                }
                            }
                        }

                        // Item icon (from the source folder's properties.json)
                        const firstFolder = entryFolders(entry)[0]
                        if (firstFolder) {
                            const { iconRel } = itemDisplayInfo(
                                sourceDir,
                                firstFolder,
                                entry,
                            )
                            if (iconRel) {
                                copyFileSafe(
                                    path.join(
                                        sourceDir,
                                        "resources",
                                        "BEE2",
                                        "items",
                                        iconRel,
                                    ),
                                    path.join(
                                        targetDir,
                                        "resources",
                                        "BEE2",
                                        "items",
                                        iconRel,
                                    ),
                                )
                            }
                        }

                        // Its instances: each style's editoritems'
                        const sourceFolders = entryFolders(entry).map(
                            (folder) =>
                                path.join(
                                    sourceDir,
                                    "items",
                                    folder.toLowerCase(),
                                ),
                        )
                        const vmfPaths = []
                        for (const folder of sourceFolders) {
                            const ed = readJson(
                                path.join(folder, "editoritems.json"),
                            )
                            // A file with several Item blocks (the light
                            // strip's: the item, then legacy items) has an
                            // Item array, and each block has instances
                            for (const block of toArray(valueOf(ed, "Item"))) {
                                const instances = valueOf(
                                    valueOf(block, "Exporting"),
                                    "Instances",
                                )
                                for (const inst of Object.values(
                                    instances ?? {},
                                )) {
                                    const name =
                                        typeof inst === "string"
                                            ? inst
                                            : valueOf(inst, "Name")
                                    if (!name) continue
                                    const source = Instance.getCleanPath(
                                        sourceDir,
                                        String(name),
                                    )
                                    const dest = Instance.getCleanPath(
                                        targetDir,
                                        String(name),
                                    )
                                    if (
                                        !isInside(source, sourceDir) ||
                                        !isInside(dest, targetDir)
                                    ) {
                                        continue
                                    }
                                    if (fs.existsSync(source)) {
                                        copyFileSafe(source, dest)
                                        vmfPaths.push(source)
                                    } else if (!fs.existsSync(dest)) {
                                        // Not in either package: from the
                                        // game or another package
                                        missingInstances.push({
                                            item: itemId,
                                            name: String(name),
                                        })
                                    }
                                }
                            }
                        }

                        // The brush templates its conditions name
                        const texts = configTexts(sourceFolders)
                        const names = namesIn(texts)
                        for (const template of sourceTemplates) {
                            const id = idOf(template)
                            if (!id || !names.has(id)) continue
                            if (
                                targetTemplates.some(
                                    (other) => idOf(other) === id,
                                )
                            ) {
                                console.log(
                                    `Kept the package's own brush template ${valueOf(template, "ID")}, which "${itemId}" uses`,
                                )
                                continue
                            }
                            const file = String(valueOf(template, "File") ?? "")
                            const source = path.join(
                                sourceDir,
                                "templates",
                                file,
                            )
                            const dest = path.join(targetDir, "templates", file)
                            if (
                                file &&
                                (!isInside(source, sourceDir) ||
                                    !isInside(dest, targetDir))
                            ) {
                                continue
                            }
                            targetTemplates.push(
                                JSON.parse(JSON.stringify(template)),
                            )
                            templatesAdded++
                            if (!file) continue
                            copyFileSafe(source, dest)
                            if (fs.existsSync(source)) vmfPaths.push(source)
                        }

                        // The files its instances, templates and conditions
                        // use
                        if (portal2Root) {
                            let used = new Set()
                            try {
                                used = await filesUsed(sourceDir, portal2Root, {
                                    vmfPaths: [...new Set(vmfPaths)],
                                    texts,
                                })
                            } catch (error) {
                                console.warn(
                                    `Couldn't tell which files "${itemId}" uses, so only the ones named after it are imported: ${error.message}`,
                                )
                            }
                            for (const file of used) {
                                const rel = sourceFiles.get(file)
                                if (
                                    rel &&
                                    copyFileSafe(
                                        path.join(sourceDir, "resources", rel),
                                        path.join(targetDir, "resources", rel),
                                    )
                                ) {
                                    usedFilesCopied++
                                }
                            }
                        }

                        // What BeePEE keeps for it: its models, the icon
                        // maker's files, ...
                        const safeId = itemId
                            .replace(/[^a-zA-Z0-9_-]/g, "_")
                            .toLowerCase()
                        copyDirSafe(
                            path.join(sourceDir, ".bpee", safeId),
                            path.join(targetDir, ".bpee", safeId),
                        )

                        // Its config groups: its own (its colors), and the
                        // ones its conditions read
                        const groupIds = configGroupsRead(sourceFolders)
                        groupIds.add(itemId.toLowerCase())
                        for (const group of sourceGroups) {
                            const id = idOf(group)
                            if (!groupIds.has(id)) continue
                            if (
                                targetGroups.some((other) => idOf(other) === id)
                            ) {
                                console.log(
                                    `Kept the package's own config group ${valueOf(group, "ID")}, which "${itemId}" uses`,
                                )
                                continue
                            }
                            targetGroups.push(JSON.parse(JSON.stringify(group)))
                            groupsAdded++
                        }

                        // Anything else named after the item (custom models,
                        // materials, palette models, instance folders...)
                        const needle = itemId.toLowerCase()
                        for (const rel of sourceResourceFiles) {
                            if (rel.toLowerCase().includes(needle)) {
                                copyFileSafe(
                                    path.join(sourceDir, "resources", rel),
                                    path.join(targetDir, "resources", rel),
                                )
                            }
                        }

                        targetInfo.Item.push(newEntry)
                        existingItemIds.add(itemId)
                        imported.items++
                    }

                    // ---- Signages ----
                    const sourceBpeeSigns = walkFiles(
                        path.join(sourceDir, ".bpee", "signs"),
                    )
                    for (const sigId of signageIds) {
                        const sig = toArray(sourceInfo.Signage).find(
                            (s) => s && s.ID === sigId,
                        )
                        if (!sig) continue
                        if (existingSignageIds.has(sigId)) {
                            skipped.signages.push(sigId)
                            continue
                        }

                        // Declared style assets (icon + overlay materials)
                        for (const cfg of Object.values(sig.Styles || {})) {
                            if (!cfg || typeof cfg !== "object") continue
                            if (cfg.icon) {
                                const pathPart = cfg.icon.includes(":")
                                    ? cfg.icon.split(":")[1]
                                    : cfg.icon
                                copyFileSafe(
                                    path.join(
                                        sourceDir,
                                        "resources",
                                        "BEE2",
                                        pathPart,
                                    ),
                                    path.join(
                                        targetDir,
                                        "resources",
                                        "BEE2",
                                        pathPart,
                                    ),
                                )
                            }
                            if (cfg.overlay) {
                                for (const suffix of ["", "_selfillummask"]) {
                                    for (const ext of [".vmt", ".vtf"]) {
                                        const rel = path.join(
                                            "materials",
                                            `${cfg.overlay}${suffix}${ext}`,
                                        )
                                        copyFileSafe(
                                            path.join(
                                                sourceDir,
                                                "resources",
                                                rel,
                                            ),
                                            path.join(
                                                targetDir,
                                                "resources",
                                                rel,
                                            ),
                                        )
                                    }
                                }
                            }
                        }

                        // ID-named assets (per-style icon/material variants) and
                        // .bpsign design files
                        const needle = sigId.toLowerCase()
                        for (const rel of sourceResourceFiles) {
                            const base = path.basename(rel).toLowerCase()
                            if (base.startsWith(needle)) {
                                copyFileSafe(
                                    path.join(sourceDir, "resources", rel),
                                    path.join(targetDir, "resources", rel),
                                )
                            }
                        }
                        for (const rel of sourceBpeeSigns) {
                            if (
                                path
                                    .basename(rel)
                                    .toLowerCase()
                                    .startsWith(needle)
                            ) {
                                copyFileSafe(
                                    path.join(sourceDir, ".bpee", "signs", rel),
                                    path.join(targetDir, ".bpee", "signs", rel),
                                )
                            }
                        }

                        targetInfo.Signage.push(JSON.parse(JSON.stringify(sig)))
                        existingSignageIds.add(sigId)
                        imported.signages++
                    }

                    // Empty sections are omitted on export anyway; keep info.json
                    // tidy by not writing empty arrays we created ourselves
                    if (!targetInfo.Item.length) delete targetInfo.Item
                    if (!targetInfo.Signage.length) delete targetInfo.Signage
                    if (groupsAdded > 0) {
                        targetInfo[groupsKey] =
                            targetGroups.length === 1
                                ? targetGroups[0]
                                : targetGroups
                    }
                    if (templatesAdded > 0) {
                        targetInfo[templatesKey] =
                            targetTemplates.length === 1
                                ? targetTemplates[0]
                                : targetTemplates
                    }
                    fs.writeFileSync(
                        infoPath,
                        JSON.stringify(targetInfo, null, 2),
                    )
                    console.log(
                        `Imported ${plural(imported.items, "item")} and ${plural(imported.signages, "signage")} (${skipped.items.length + skipped.signages.length} skipped, already in the package)`,
                    )
                    if (imported.items > 0) {
                        console.log(
                            `With them: ${plural(usedFilesCopied, "file")} their instances, templates and conditions use, ${plural(templatesAdded, "brush template")} and ${plural(groupsAdded, "config group")}`,
                        )
                    }
                    for (const { item, name } of missingInstances) {
                        console.warn(
                            `"${item}" uses the instance ${name}, which isn't in the package it came from, so it wasn't imported`,
                        )
                    }
                    // The package has new files: the next search lists them
                    forgetIndexes()

                    // Reload the package so the new items/signages get real
                    // Item instances and resolved icon paths
                    const pkg = packages.find((p) => p.packageDir === targetDir)
                    if (pkg) {
                        await pkg.load()
                    }

                    sendTo(mainWindow, "package:loaded", {
                        items: packages
                            .flatMap((p) => p.items)
                            .map((i) => i.toJSONWithExistence()),
                        signages: packages.flatMap((p) => p.signages || []),
                    })

                    if (global.titleManager) {
                        global.titleManager.setUnsavedChanges(true)
                    }

                    // Success toast lives in the main window; close the importer
                    // and hand focus back explicitly (otherwise Windows can
                    // minimize the whole app when the child window goes away)
                    sendTo(mainWindow, "import-items:done", {
                        imported,
                        skipped,
                        missingInstances,
                    })
                    try {
                        require("../items/itemEditor").closeImportItemsWindow()
                    } catch {
                        /* window may already be gone */
                    }
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.focus()
                    }

                    cleanupStaging()
                    return { success: true, imported, skipped }
                } catch (error) {
                    console.error("Failed to import items:", error)
                    return { success: false, error: error.message }
                }
            })
        },
    )

    // Dialog dismissed - drop the staging dir
    ipcMain.handle("import-items-cancel", async () => {
        cleanupStaging()
        return { success: true }
    })
}

module.exports = { register, startImportFlow }
