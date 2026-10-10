const fs = require("fs")
const path = require("path")
const { Instance } = require("../items/Instance")
const { vmfStatsCache } = require("../utils/vmfParser")
const { itemFrame, instanceBehindSurface } = require("../utils/behindSurface")
const {
    GENERATED_HEADER,
    sameEntries,
    stringify,
    toObject,
} = require("../utils/keyvalues")
const {
    RAW_BLOCK,
    readText,
    lineEnd,
    conditionEntries,
    rawBlocks,
    withConditions,
    isEmpty,
    withHeader,
    rawBlockObject,
} = require("../utils/vbspConditions")
const {
    COLOR_WIDGET,
    FIRST_TIMER,
    LAST_TIMER,
    EMPTY_COLOR,
    colorGroupId,
} = require("../utils/itemColors")

/** "1 case", "3 cases" */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`

/** `object`'s value for `key` in any case (VDF keys aren't case-sensitive) */
function getKey(object, key) {
    if (!object || typeof object !== "object") return undefined
    if (key in object) return object[key]
    const lower = key.toLowerCase()
    const found = Object.keys(object).find((k) => k.toLowerCase() === lower)
    return found === undefined ? undefined : object[found]
}

/**
 * editoritems with its first "Item" block as Item. A file can have several:
 * BEE2 exports the others along with the item (see saveEditorItems).
 */
function mainItemBlock(editoritems) {
    const key = Object.keys(editoritems ?? {}).find(
        (k) => k.toLowerCase() === "item",
    )
    if (key === undefined) return editoritems
    const { [key]: block, ...rest } = editoritems
    return { ...rest, Item: Array.isArray(block) ? block[0] : block }
}

/**
 * An editoritems instance's VMF path: from its block's "Name", or BEE2's
 * short form, the path itself ("0" "instances/...vmf")
 */
function instanceName(instance) {
    return typeof instance === "string" ? instance : getKey(instance, "Name")
}

/**
 * Blocks that are results (BEE2 runs them), rather than tests. Not debug:
 * BEE2 has it as a test too (it prints and passes)
 */
const RESULT_BLOCKS = new Set([
    "changeInstance",
    "addOverlay",
    "addGlobalEnt",
    "offsetInstance",
    "mapInstVar",
    "setInstVar",
    "randomSelection",
    "getConfig",
    "random",
    "randomNumber",
    "operation",
    "error",
])

/** Whether a condition (as a JS object) has an Else */
const hasElse = (condition) =>
    Object.keys(condition ?? {}).some((key) => key.toLowerCase() === "else")

/**
 * The lowest instance index nobody has: BEE2 fills a gap in the indices with
 * a blank instance, which Portal 2 can't load (instance 0 above all: the one
 * the Puzzle Maker places)
 */
function freeInstanceIndex(instances) {
    let index = 0
    while (String(index) in (instances ?? {})) index++
    return index
}

/** A block BeePEE can't write, as it writes it */
function unknownBlock(block) {
    return { unknown: { type: block.type, data: block } }
}

/**
 * A test of a config value (in an If block's slot): BEE2's ItemConfig test,
 * whether the value players set in its ItemVar menu (a widget of a config
 * group, Package Config's or another package's) is the test's.
 * BEE2 compares the text; with no value (no such group or widget) it's
 * false. "!=" is "!ItemConfig", its opposite. A timer widget's slot is as a
 * Get Config block's: a set one ("speed[7]", "speed[0]" the infinite one) or
 * a fixup's value's ("speed[$timer_delay]"), under 3 (an infinite timer)
 * slot 3's unless the block takes the widget's infinite one (which BEE2
 * 4.46.1 stops compiling on, see the getConfig block). Null without a group,
 * widget or fixup.
 */
function configTest(test) {
    const group = String(test.group ?? "").trim()
    const widget = String(test.widget ?? "").trim()
    if (!group || !widget) return null
    const itemConfig = (name) => ({
        ItemConfig: { ID: group, Name: name, Value: String(test.value ?? "") },
    })
    const timer = String(test.timer ?? "")
    let written
    if (!timer) written = itemConfig(widget)
    else if (timer === "inf") written = itemConfig(`${widget}[0]`)
    else if (timer !== "match") {
        const value = Math.min(
            LAST_TIMER,
            Math.max(FIRST_TIMER, Math.round(Number(timer)) || FIRST_TIMER),
        )
        written = itemConfig(`${widget}[${value}]`)
    } else {
        const match = String(test.matchVariable ?? "").trim()
        if (!match) return null
        const fixup = match.startsWith("$") ? match : `$${match}`
        written =
            test.infinite === "inf"
                ? itemConfig(`${widget}[${fixup}]`)
                : // Slot 3 under 3, else the fixup's: the fixup is tested
                  // first, so a slot is only read when it's the one
                  {
                      OR: {
                          AND: [
                              {
                                  instVar: `${fixup} < ${FIRST_TIMER}`,
                                  ...itemConfig(`${widget}[${FIRST_TIMER}]`),
                              },
                              {
                                  instVar: `${fixup} >= ${FIRST_TIMER}`,
                                  ...itemConfig(`${widget}[${fixup}]`),
                              },
                          ],
                      },
                  }
    }
    if (test.operator !== "!=") return written
    const [[key, body]] = Object.entries(written)
    return { [`!${key}`]: body }
}

/**
 * [key, value] pairs as a VDF JSON object: a key that repeats has a list of
 * its values, in the order they come
 */
function entriesObject(entries) {
    const object = {}
    for (const [key, value] of entries) {
        object[key] = key in object ? [].concat(object[key], value) : value
    }
    return object
}

/** The blocks in a block's containers (an If's actions, a Random's options...) */
const BLOCK_CONTAINERS = ["thenBlocks", "elseBlocks", "cases", "options"]

/** Blocks, and every block in them */
const everyBlockOf = (blocks = []) =>
    blocks.flatMap((block) =>
        block && typeof block === "object"
            ? [
                  block,
                  ...BLOCK_CONTAINERS.flatMap((key) =>
                      Array.isArray(block[key]) ? everyBlockOf(block[key]) : [],
                  ),
              ]
            : [],
    )

/**
 * The ID of the TransToken with a Show Error block's message, in the
 * package's info.txt: the item's and the block's (BEE2 casefolds it, and
 * stops loading the package on one it has twice)
 */
const errorTokenId = (itemId, blockId) =>
    `BEEPEE_ERROR_${itemId}_${blockId}`.replace(/\W+/g, "_").toUpperCase()

/** Whether there's a file at the path */
function isFile(file) {
    try {
        return fs.statSync(file).isFile()
    } catch {
        return false
    }
}

/**
 * An item's icon: properties' "Icon" (in resources/BEE2/items), or else
 * editoritems' palette image. That's an icon BeePEE saved (in
 * resources/BEE2/items, without its first folder, "palette/"), or the
 * texture Portal 2's editor shows: a VTF in materials/models/props_map_editor.
 */
function iconPathOf(packagePath, properties, subType) {
    const icon = properties?.Icon?.["0"]
    if (icon) return path.join(packagePath, "resources/BEE2/items", icon)

    const image = getKey(getKey(subType, "Palette"), "Image")
    if (typeof image !== "string" || !image.trim()) return null
    const imagePath = image.trim().replace(/\\/g, "/")
    const saved = path.join(
        packagePath,
        "resources/BEE2/items",
        imagePath.split("/").slice(1).join("/"),
    )
    const texture = path.join(
        packagePath,
        "resources/materials/models/props_map_editor",
        `${imagePath.replace(/\.[^./]*$/, "")}.vtf`,
    )
    return !isFile(saved) && isFile(texture) ? texture : saved
}

/** "ITEM_PLACEMENT_HELPER" -> "Placement Helper" */
function nameFromId(id) {
    return String(id ?? "")
        .replace(/^ITEM_/i, "")
        .split("_")
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(" ")
}

/** BEE2's antline indicators, which take inputs without ConnectionCount */
const ANTLINE_ITEMS = new Set([
    "ITEM_INDICATOR_PANEL",
    "ITEM_INDICATOR_PANEL_TIMER",
    "ITEM_INDICATOR_TOGGLE",
])

/**
 * Give an editoritems Item block with inputs the ConnectionCount property
 * ($connectioncount). BEE2's docs have it "Required for all items accepting
 * an input", and BEE2 warns "Items with inputs must have ConnectionCount to
 * work!" without it. Index 1, as the game's items have it (variables start
 * at 2, see saveVariables).
 * @returns {boolean} Whether it was added
 */
function addConnectionCount(item) {
    const inputs = getKey(getKey(item, "Exporting"), "Inputs")
    if (!inputs || typeof inputs !== "object" || !Object.keys(inputs).length) {
        return false
    }
    if (ANTLINE_ITEMS.has(String(getKey(item, "Type") ?? "").toUpperCase())) {
        return false
    }
    const key =
        Object.keys(item).find((k) => k.toLowerCase() === "properties") ??
        "Properties"
    const properties = item[key] ?? {}
    if (typeof properties !== "object" || Array.isArray(properties)) return false
    if (getKey(properties, "ConnectionCount") !== undefined) return false
    item[key] = { ConnectionCount: { DefaultValue: 0, Index: 1 }, ...properties }
    return true
}

/**
 * Keep an editoritems SubType's palette name (the Tooltip Portal 2's palette
 * shows) as its name in capitals, as BEE2's items have it: a blank one gets
 * the name, and one that was the old name follows a rename. Any other is the
 * package's own (like a localized name) and stays.
 * @param {object} subType - Its Name is the new name
 * @param {string} [oldName] - Its name before, when it was renamed
 * @returns {boolean} Whether it changed
 */
function syncPaletteName(subType, oldName = getKey(subType, "Name")) {
    const palette = getKey(subType, "Palette")
    const name = String(getKey(subType, "Name") ?? "").trim().toUpperCase()
    if (!palette || typeof palette !== "object" || Array.isArray(palette)) {
        return false
    }
    if (!name) return false
    const key =
        Object.keys(palette).find((k) => k.toLowerCase() === "tooltip") ??
        "Tooltip"
    const tooltip = String(palette[key] ?? "").trim().toUpperCase()
    const before = String(oldName ?? "").trim().toUpperCase()
    if (tooltip && (tooltip !== before || before === name)) return false
    palette[key] = name
    return true
}

/** The styles an item's folder is taken from first */
const PREFERRED_STYLES = ["BEE2_CLEAN", "ANY_STYLE"]

/**
 * The folder (items/<folder>) of an item in info.json: from its first
 * version that names one (several "Version" blocks are an array), in
 * BEE2_CLEAN, ANY_STYLE or else the first style. A style's value is a
 * folder, another style's ("<BEE2_CLEAN>"), or a block with a "Folder" or
 * the "Base" style it builds on.
 * @returns {string|null}
 */
function itemFolderOf(itemJSON) {
    const versions = [getKey(itemJSON, "Version")].flat().filter(Boolean)
    for (const version of versions) {
        const styles = getKey(version, "Styles")
        if (!styles || typeof styles !== "object") continue
        const folderOf = (style, seen) => {
            const key = Object.keys(styles).find(
                (k) => k.toLowerCase() === String(style).toLowerCase(),
            )
            if (key === undefined || seen.has(key)) return null
            seen.add(key)
            const value = styles[key]
            if (typeof value === "string") {
                const same = value.trim().match(/^<(.+)>$/)
                return same ? folderOf(same[1], seen) : value.trim() || null
            }
            const folder = getKey(value, "Folder")
            if (typeof folder === "string" && folder.trim()) return folder.trim()
            const base = getKey(value, "Base")
            return typeof base === "string"
                ? folderOf(base.trim().replace(/^<(.+)>$/, "$1"), seen)
                : null
        }
        for (const style of [...PREFERRED_STYLES, ...Object.keys(styles)]) {
            const folder = folderOf(style, new Set())
            if (folder) return folder
        }
    }
    return null
}

class Item {
    constructor({ packagePath, itemJSON }) {
        this.packagePath = packagePath
        this.id = itemJSON.ID

        //get item folder from styles
        const folder = itemFolderOf(itemJSON)
        if (!folder) {
            throw new Error(
                `Item ${this.id}: info.json names no folder for it (Version > Styles)`,
            )
        }

        const fullItemPath = path.join(
            this.packagePath,
            "items",
            folder.toLowerCase(),
        )

        //Paths (now using .json instead of .txt)
        this.paths = {
            editorItems: path.join(fullItemPath, "editoritems.json"),
            properties: path.join(fullItemPath, "properties.json"),
            meta: path.join(fullItemPath, "meta.json"),
        }

        // The VBSP config: vbsp_config.cfg, as the package has it. Items
        // imported before BeePEE kept it have vbsp_config.json instead (read,
        // and replaced by the .cfg when their conditions are saved)
        this.paths.vbsp_cfg = path.join(fullItemPath, "vbsp_config.cfg")
        this.paths.vbsp_config = path.join(fullItemPath, "vbsp_config.json")

        //parse editoritems file
        const where = `items/${folder.toLowerCase()}`
        if (!fs.existsSync(this.paths.editorItems)) {
            throw new Error(`Item ${this.id}: ${where} has no editoritems`)
        }

        const parsedEditoritems = this.getEditorItems()

        //handle both single SubType and array of SubTypes. Items BEE2
        //uses itself (like ITEM_PLACEMENT_HELPER) have no Editor block: they
        //never show in the palette, and are named after their ID.
        const editor = getKey(parsedEditoritems.Item, "Editor")
        this.hasEditor = Boolean(editor)
        const subType = editor ? [getKey(editor, "SubType")].flat()[0] : undefined
        const name = editor ? getKey(subType, "Name") : nameFromId(this.id)
        if (!name) {
            throw new Error(
                `Item ${this.id}: ${where}/editoritems has no Editor > SubType > Name`,
            )
        }

        this.name = name

        // Get MovementHandle from editor properties
        this.movementHandle =
            getKey(editor, "MovementHandle") || "HANDLE_4_DIRECTIONS"

        //Get details. Items BEE2 uses itself (no Editor block) can do
        //without a properties file: they have no palette entry to describe.
        let parsedProperties = { Properties: {} }
        if (fs.existsSync(this.paths.properties)) {
            parsedProperties = JSON.parse(
                fs.readFileSync(this.paths.properties, "utf-8"),
            )
        } else if (this.hasEditor) {
            throw new Error(`Item ${this.id}: ${where} has no properties`)
        }

        this.details = parsedProperties["Properties"]
        // BEE2 shows two descriptions one after the other: info.txt's, for
        // all of the item's styles, and properties.txt's (details)
        this.infoDescription = getKey(itemJSON, "Description") ?? null

        this.icon = iconPathOf(packagePath, parsedProperties.Properties, subType)

        this.itemFolder = folder.toLowerCase()
        this.fullItemPath = fullItemPath

        // Initialize instances from editoritems
        this.instances = {}
        this._loadedInstances = new Map() // Cache for loaded Instance objects

        // Load metadata
        this.metadata = this.loadMetadata()

        // Add editor instances
        const editorInstances =
            parsedEditoritems.Item?.Exporting?.Instances || {}
        Object.entries(editorInstances).forEach(([key, instance]) => {
            // Skip keys written by the old NaN-index bug so they don't
            // propagate back into editoritems.json or the exported package
            if (key === "NaN" || key.startsWith("pending_")) {
                console.warn(
                    `Skipped invalid instance key "${key}" in the editoritems of item ${this.id}`,
                )
                return
            }
            this.instances[key] = {
                Name: instanceName(instance),
                source: "editor",
            }
        })

        // VBSP instances are now imported on-demand via autoImportVBSPInstances()
        // This is called during package import/load, not every time the item is created
    }

    extractChangeInstances(obj, result) {
        // Recursively search for "Changeinstance" keys in the JSON
        // structure, in any case (as BEE2 reads them: "changeInstance" too)
        if (typeof obj === "object" && obj !== null) {
            for (const [key, value] of Object.entries(obj)) {
                if (key.toLowerCase() === "changeinstance") {
                    // Not "" (which removes the instance) or "<ITEM_ID:name>"
                    // (an item's own instance, listed with it): not files
                    for (const instance of [value].flat()) {
                        const vmf =
                            typeof instance === "string" ? instance.trim() : ""
                        if (vmf && !/^<.*>$/.test(vmf)) result.push(vmf)
                    }
                } else if (typeof value === "object") {
                    this.extractChangeInstances(value, result)
                }
            }
        }
    }

    /**
     * Auto-import VBSP instances into this item
     * Called during package import/load, not every time the item is created
     * Returns true if instances were imported, false if already imported or no VBSP config
     */
    autoImportVBSPInstances() {
        // Check if already imported
        const meta = this.getMetadata()
        if (meta._vbsp_imported) {
            return false
        }

        try {
            if (this.conditionInstances().length === 0) {
                return false
            }

            // Registered in editoritems.json, and read back from there
            this.reloadInstances()

            // Mark as imported in meta.json
            // Frontend will check this flag and skip auto-conversion
            meta._vbsp_imported = true
            meta.isImported = true
            this.saveMetadata(meta)

            return true
        } catch (error) {
            console.error(
                `Failed to import the VBSP instances of "${this.name}":`,
                error,
            )
            return false
        }
    }

    /** An instance's file, to compare instances by (any case, BEE2/ or not) */
    instanceFileKey(instanceName) {
        return this.fixInstancePath(instanceName ?? "").toLowerCase()
    }

    /**
     * The instance files the item's VBSP conditions switch to
     * (changeInstance), as they're written there
     */
    conditionInstances() {
        if (!this.hasVbspConfig()) return []
        try {
            const targets = []
            this.extractChangeInstances(this.readVbspObject(), targets)
            return targets
        } catch (error) {
            console.error(
                `Failed to read the VBSP config of "${this.name}":`,
                error,
            )
            return []
        }
    }

    /**
     * Register the instances the item's conditions switch to in its
     * editoritems.json, so they show in the Instances tab, but not the ones
     * the user removed (metadata.removedInstances)
     */
    registerConditionInstances() {
        const removed = new Set(
            (this.getMetadata().removedInstances ?? []).map((name) =>
                this.instanceFileKey(name),
            ),
        )
        const targets = this.conditionInstances().filter(
            (target) => !removed.has(this.instanceFileKey(target)),
        )
        if (targets.length > 0) this.autoRegisterVbspInstances(targets)
    }

    autoRegisterVbspInstances(changeInstances) {
        try {
            // Get current editoritems.json
            const editoritems = this.getEditorItems()

            // Ensure Exporting.Instances structure exists
            if (!editoritems.Item.Exporting) {
                editoritems.Item.Exporting = {}
            }
            if (!editoritems.Item.Exporting.Instances) {
                editoritems.Item.Exporting.Instances = {}
            }

            const existingInstances = editoritems.Item.Exporting.Instances
            const existingInstanceNames = Object.values(existingInstances).map(
                (inst) => inst.Name,
            )
            const existingInstanceNamesLower = existingInstanceNames.map(
                (name) => name.toLowerCase(),
            )

            let addedCount = 0

            // Process each VBSP instance
            for (const instancePath of changeInstances) {
                // Skip if already registered in editoritems.json (case-insensitive comparison)
                if (
                    existingInstanceNamesLower.includes(
                        instancePath.toLowerCase(),
                    )
                ) {
                    continue
                }

                // The lowest free index (a gap would be a blank instance)
                const nextIndex = freeInstanceIndex(existingInstances)

                // Get VMF stats for the instance
                let vmfStats = {
                    EntityCount: 0,
                    BrushCount: 0,
                    BrushSideCount: 0,
                }

                try {
                    // Apply path fixing to remove BEE2/ prefix for actual file structure
                    const actualInstancePath =
                        this.fixInstancePath(instancePath)
                    const fullInstancePath = Instance.getCleanPath(
                        this.packagePath,
                        actualInstancePath,
                    )

                    // Get VMF stats using the cache
                    vmfStats = vmfStatsCache.getStats(fullInstancePath)
                } catch (error) {
                    console.warn(
                        `Failed to get the VMF stats of VBSP instance ${instancePath} of "${this.name}": ${error.message}`,
                    )
                    const meta = this.getMetadata()
                    if (!meta.instanceErrors) {
                        meta.instanceErrors = {}
                    }
                    meta.instanceErrors[nextIndex.toString()] = error.message
                    this.saveMetadata(meta)
                }

                // Add to editoritems.json
                editoritems.Item.Exporting.Instances[nextIndex.toString()] = {
                    Name: instancePath,
                    ...vmfStats,
                }

                addedCount++
            }

            // Save the updated editoritems.json if any instances were added
            if (addedCount > 0) {
                this.saveEditorItems(editoritems)
                console.log(
                    `Registered ${plural(addedCount, "VBSP instance")} in the editoritems of "${this.name}"`,
                )
            }
        } catch (error) {
            console.error(
                `Failed to register the VBSP instances of "${this.name}" in its editoritems:`,
                error,
            )
        }
    }

    reloadInstances() {
        // The instances the conditions switch to go into editoritems.json
        // first: the instances are what the file has, under its indices (an
        // index of its own here could be another instance's there)
        this.registerConditionInstances()

        // Clear current instances
        this.instances = {}
        this._loadedInstances.clear()

        // Re-read editoritems file
        const parsedEditoritems = this.getEditorItems()

        // Re-add editor instances
        const editorInstances =
            parsedEditoritems.Item?.Exporting?.Instances || {}
        Object.entries(editorInstances).forEach(([key, instance]) => {
            // Skip keys written by the old NaN-index bug
            if (key === "NaN" || key.startsWith("pending_")) {
                console.warn(
                    `Skipped invalid instance key "${key}" in the editoritems of item ${this.id}`,
                )
                return
            }
            this.instances[key] = {
                Name: instanceName(instance),
                // Preserve VMF stats if they exist in the saved data
                ...(instance.EntityCount !== undefined && {
                    EntityCount: instance.EntityCount,
                }),
                ...(instance.BrushCount !== undefined && {
                    BrushCount: instance.BrushCount,
                }),
                ...(instance.BrushSideCount !== undefined && {
                    BrushSideCount: instance.BrushSideCount,
                }),
            }
        })
    }

    /**
     * Reload all item data from files (name, author, details, etc.)
     * This should be called after saving to ensure the in-memory data matches the saved files
     */
    reloadItemData() {
        try {
            // Re-read editoritems file
            const parsedEditoritems = this.getEditorItems()

            // Update name from editoritems
            const editor = getKey(parsedEditoritems.Item, "Editor") ?? {}
            const subType = [getKey(editor, "SubType")].flat()[0]
            const name = getKey(subType, "Name")
            if (name) {
                this.name = name
            }

            // Update MovementHandle
            this.movementHandle =
                getKey(editor, "MovementHandle") || "HANDLE_4_DIRECTIONS"

            // Re-read properties file
            if (fs.existsSync(this.paths.properties)) {
                const parsedProperties = JSON.parse(
                    fs.readFileSync(this.paths.properties, "utf-8"),
                )
                this.details = parsedProperties["Properties"]

                // Update icon path
                this.icon = iconPathOf(
                    this.packagePath,
                    parsedProperties.Properties,
                    subType,
                )
            }

            // Also reload instances, and meta.json (a save writes it)
            this.reloadInstances()
            this.metadata = this.loadMetadata()
        } catch (error) {
            console.error(
                `Failed to reload item "${this.name}" from disk:`,
                error,
            )
        }
    }

    /**
     * The item's editoritems. In a file with several "Item" blocks, Item is
     * the first (the item itself); saveEditorItems keeps the others.
     * @param {boolean} [raw] - The file's text instead
     */
    getEditorItems(raw = false) {
        const rawEditoritems = fs.readFileSync(this.paths.editorItems, "utf-8")
        if (raw) {
            return rawEditoritems
        } else {
            return mainItemBlock(JSON.parse(rawEditoritems))
        }
    }

    /**
     * Write the item's editoritems (from getEditorItems). The file's other
     * "Item" blocks, after the first, are kept.
     */
    saveEditorItems(editedJSON) {
        let data = editedJSON
        try {
            const current = JSON.parse(
                fs.readFileSync(this.paths.editorItems, "utf-8"),
            )
            const key = Object.keys(current).find(
                (k) => k.toLowerCase() === "item",
            )
            const blocks = key === undefined ? null : current[key]
            if (
                Array.isArray(blocks) &&
                blocks.length > 1 &&
                !Array.isArray(editedJSON.Item)
            ) {
                data = { ...editedJSON, Item: [editedJSON.Item, ...blocks.slice(1)] }
            }
        } catch {
            // No file yet (or one that can't be read): written as it is
        }
        fs.writeFileSync(
            this.paths.editorItems,
            JSON.stringify(data, null, 4),
            "utf8",
        )
    }

    saveProperties(propertiesJSON) {
        fs.writeFileSync(
            this.paths.properties,
            JSON.stringify(propertiesJSON, null, 4),
            "utf8",
        )
    }

    getInstance(index = "0") {
        // Return cached instance if already loaded
        if (this._loadedInstances.has(index)) {
            return this._loadedInstances.get(index)
        }

        // Check if instance exists
        const instanceData = this.instances[index]
        if (!instanceData) {
            return null
        }

        // Build full path to instance file using Instance class
        const instancePath = Instance.getCleanPath(
            this.packagePath,
            instanceData.Name,
        )

        // Check if file actually exists
        if (!fs.existsSync(instancePath)) {
            return null
        }

        // Create and cache the instance
        const instance = new Instance({ path: instancePath })
        this._loadedInstances.set(index, instance)

        return instance
    }

    getAvailableInstances() {
        return Object.keys(this.instances)
    }

    // Check if an instance file actually exists
    instanceExists(index) {
        const instanceData = this.instances[index]
        if (!instanceData || !instanceData.Name) {
            return false
        }

        // Apply path fixing to remove BEE2/ prefix for actual file structure
        const actualInstancePath = this.fixInstancePath(instanceData.Name)
        const fullInstancePath = Instance.getCleanPath(
            this.packagePath,
            actualInstancePath,
        )

        return fs.existsSync(fullInstancePath)
    }

    // Get only valid instances (files exist)
    getValidInstances() {
        const validInstances = {}

        for (const [index, instanceData] of Object.entries(this.instances)) {
            if (this.instanceExists(index)) {
                validInstances[index] = instanceData
            }
        }

        return validInstances
    }

    // Get instances with VMF stats and metadata
    getInstancesWithStatus() {
        const instancesWithStatus = {}

        for (const [index, instanceData] of Object.entries(this.instances)) {
            const metadata = this.getInstanceMetadata(index)

            // Use saved VMF stats if they exist, otherwise compute them
            let vmfStats = {
                EntityCount: instanceData.EntityCount || 0,
                BrushCount: instanceData.BrushCount || 0,
                BrushSideCount: instanceData.BrushSideCount || 0,
            }

            // Only compute VMF stats if they're not already saved and the file exists and it's not a VBSP instance
            if (
                !instanceData.EntityCount &&
                metadata.exists &&
                metadata.source !== "vbsp"
            ) {
                try {
                    // Apply path fixing to remove BEE2/ prefix for actual file structure
                    const actualInstancePath = this.fixInstancePath(
                        instanceData.Name,
                    )
                    const fullInstancePath = Instance.getCleanPath(
                        this.packagePath,
                        actualInstancePath,
                    )

                    // Get VMF stats using the cache
                    const computedStats =
                        vmfStatsCache.getStats(fullInstancePath)
                    vmfStats = {
                        EntityCount: computedStats.EntityCount || 0,
                        BrushCount: computedStats.BrushCount || 0,
                        BrushSideCount: computedStats.BrushSideCount || 0,
                    }
                } catch (error) {
                    console.error(
                        `Failed to get the VMF stats of instance ${index} of "${this.name}": ${error.message}`,
                    )
                    const meta = this.getMetadata()
                    if (!meta.instanceErrors) {
                        meta.instanceErrors = {}
                    }
                    meta.instanceErrors[index] = error.message
                    this.saveMetadata(meta)
                }
            }

            instancesWithStatus[index] = {
                ...instanceData,
                ...vmfStats,
                // Add metadata for frontend use
                _metadata: metadata,
                // Add custom name
                displayName: this.getInstanceName(index),
            }
        }

        return instancesWithStatus
    }

    /**
     * Fix what BeePEE got wrong in editoritems before, which BEE2 warns about
     * or Portal 2 shows:
     * - The Type is the item's ID. BeePEE gave items "ITEM_CUBE" (the game's
     *   cube) or "BPEE_<NAME>", and BEE2 warns ("Item ID ... does not match
     *   ... update editoritems!", comparing them in any case) before using
     *   the ID.
     * - An item with inputs has ConnectionCount (addConnectionCount)
     * - A blank palette name is the subtype's name (syncPaletteName)
     * @returns {string[]} What was changed
     */
    repairEditorItems() {
        let editoritems
        try {
            editoritems = this.getEditorItems()
        } catch {
            return []
        }
        const item = editoritems?.Item
        if (!item || typeof item !== "object") return []

        const changes = []
        const typeKey =
            Object.keys(item).find((k) => k.toLowerCase() === "type") ?? "Type"
        const type = String(item[typeKey] ?? "").trim()
        if (this.id && type.toLowerCase() !== String(this.id).toLowerCase()) {
            item[typeKey] = this.id
            changes.push(`its type is its ID (it was ${type || "missing"})`)
        }
        if (addConnectionCount(item)) {
            changes.push("added ConnectionCount (it has inputs)")
        }
        const subTypes = [getKey(getKey(item, "Editor"), "SubType")].flat()
        if (subTypes.filter((subType) => syncPaletteName(subType)).length) {
            changes.push("its palette name is its name (it was blank)")
        }
        if (changes.length) {
            this.saveEditorItems(editoritems)
            console.log(
                `Fixed the editoritems of "${this.name}": ${changes.join(", ")}`,
            )
        }
        // Saved with a gap in its instances' indices (removing one used to
        // leave one): BEE2 makes it a blank instance, which crashes Portal 2
        if (Object.keys(this.renumberInstances()).length) {
            changes.push("its instances are numbered from 0 with no gaps")
        }
        return changes
    }

    /**
     * Where the item's instances are measured from for what they have behind
     * its surface (behindSurface.js), or null for items whose instances are
     * meant to be outside the map, or without editoritems
     */
    instanceFrame() {
        try {
            return itemFrame(this.getEditorItems().Item)
        } catch {
            return null
        }
    }

    /**
     * What each instance has behind the surface the item is placed on (the
     * Instances tab's leak warning): by index, null when nothing (or when its
     * file isn't there). Only the item editor asks: it reads every VMF.
     */
    getInstancesBehindSurface() {
        const frame = this.instanceFrame()
        const result = {}
        for (const [index, instanceData] of Object.entries(this.instances)) {
            result[index] = frame
                ? instanceBehindSurface(
                      Instance.getCleanPath(
                          this.packagePath,
                          this.fixInstancePath(instanceData.Name),
                      ),
                      frame,
                  )
                : null
        }
        return result
    }

    // Helper method to determine if an instance is a VBSP instance
    isVbspInstance(instanceData) {
        return (
            instanceData.Name &&
            instanceData.Name.includes("instances/bee2_dev")
        )
    }

    // Helper method to get instance metadata (exists, source type)
    getInstanceMetadata(index) {
        const instanceData = this.instances[index]
        if (!instanceData) {
            return { exists: false, source: "unknown" }
        }

        const exists = this.instanceExists(index)
        const isVbsp = this.isVbspInstance(instanceData)
        const source = isVbsp ? "vbsp" : "editor"

        return { exists, source }
    }

    // Helper function to fix instance paths by removing BEE2/ prefix
    fixInstancePath(instancePath) {
        // Safety check for undefined or null instancePath
        if (!instancePath) {
            return ""
        }

        // Normalize path separators to forward slashes
        let normalizedPath = instancePath.replace(/\\/g, "/")

        if (normalizedPath.startsWith("instances/BEE2/")) {
            return normalizedPath.replace("instances/BEE2/", "instances/")
        }
        if (normalizedPath.startsWith("instances/bee2/")) {
            return normalizedPath.replace("instances/bee2/", "instances/")
        }
        return normalizedPath
    }

    addInstance(instanceName) {
        const editoritems = this.getEditorItems()
        if (!editoritems.Item.Exporting) {
            editoritems.Item.Exporting = {}
        }
        if (!editoritems.Item.Exporting.Instances) {
            editoritems.Item.Exporting.Instances = {}
        }

        // The lowest free index: one a removed instance left (instance 0
        // first) before a new one at the end. A gap would be a blank
        // instance to BEE2.
        const nextIndex = freeInstanceIndex({
            ...this.instances,
            ...editoritems.Item.Exporting.Instances,
        })

        // Add the new instance
        this.instances[nextIndex.toString()] = {
            Name: instanceName,
            source: "editor",
        }

        // Get VMF stats for the new instance
        let vmfStats = {
            EntityCount: 0,
            BrushCount: 0,
            BrushSideCount: 0,
        }

        try {
            // Apply path fixing to remove BEE2/ prefix for actual file structure
            const actualInstancePath = this.fixInstancePath(instanceName)
            const fullInstancePath = Instance.getCleanPath(
                this.packagePath,
                actualInstancePath,
            )

            // Get VMF stats using the cache
            vmfStats = vmfStatsCache.getStats(fullInstancePath)
        } catch (error) {
            console.error(
                `Failed to get the VMF stats of new instance ${instanceName} of "${this.name}":`,
                error,
            )
            const meta = this.getMetadata()
            if (!meta.instanceErrors) {
                meta.instanceErrors = {}
            }
            meta.instanceErrors[nextIndex.toString()] = error.message
            this.saveMetadata(meta)
        }

        editoritems.Item.Exporting.Instances[nextIndex.toString()] = {
            Name: instanceName,
            EntityCount: vmfStats.EntityCount || 0,
            BrushCount: vmfStats.BrushCount || 0,
            BrushSideCount: vmfStats.BrushSideCount || 0,
        }
        this.saveEditorItems(editoritems)

        // Added again after it was removed: its conditions can register it
        // again too
        const meta = this.getMetadata()
        const key = this.instanceFileKey(instanceName)
        const removed = meta.removedInstances ?? []
        const stillRemoved = removed.filter(
            (name) => this.instanceFileKey(name) !== key,
        )
        if (stillRemoved.length !== removed.length) {
            meta.removedInstances = stillRemoved
            this.saveMetadata(meta)
        }

        // Reload instances from file to ensure consistency
        this.reloadInstances()

        return nextIndex.toString()
    }

    /** Delete an instance's VMF (and its folder, when that's left empty) */
    deleteInstanceFile(index, instanceName) {
        try {
            // Apply path fixing to remove BEE2/ prefix for actual file structure
            const instanceFilePath = path.join(
                this.packagePath,
                "resources",
                this.fixInstancePath(instanceName),
            )

            if (fs.existsSync(instanceFilePath)) {
                fs.unlinkSync(instanceFilePath)
                console.log(`Deleted instance file ${instanceFilePath}`)

                // Also try to remove the directory if it's empty
                const instanceDir = path.dirname(instanceFilePath)
                try {
                    if (fs.readdirSync(instanceDir).length === 0) {
                        fs.rmdirSync(instanceDir)
                        console.log(`Removed empty directory ${instanceDir}`)
                    }
                } catch {
                    // Directory not empty or other error, ignore
                }
            } else {
                console.log(
                    `Instance file ${instanceFilePath} doesn't exist, nothing to delete`,
                )
            }
        } catch (fileError) {
            // Not a reason to keep the instance: it's removed anyway
            console.error(
                `Failed to delete the file of instance ${index} of "${this.name}":`,
                fileError,
            )
        }
    }

    /**
     * Remove an instance from the item. Its VMF is deleted unless something
     * still uses it: another of the item's instances, the item's conditions
     * (changeInstance), or another item (keepFile). One the conditions
     * switch to isn't registered again (metadata.removedInstances).
     * @param {string} index
     * @param {{keepFile?: boolean}} [options] - keepFile: another item uses
     *   the VMF
     */
    removeInstance(index, { keepFile = false } = {}) {
        const instance = this.instances[index]
        if (!instance) {
            throw new Error(`Instance ${index} not found`)
        }

        // BEE2's dev instances stay (the Instances tab doesn't offer it)
        if (this.isVbspInstance(instance)) {
            throw new Error("Cannot remove VBSP instances")
        }

        const file = this.instanceFileKey(instance.Name)
        const sharedWith = Object.entries(this.instances).find(
            ([other, data]) =>
                other !== String(index) &&
                this.instanceFileKey(data.Name) === file,
        )?.[0]
        const conditionsUseIt = this.conditionInstances().some(
            (target) => this.instanceFileKey(target) === file,
        )
        const usedBy =
            sharedWith !== undefined
                ? `instance ${sharedWith} uses it too`
                : conditionsUseIt
                  ? "the item's conditions use it"
                  : keepFile
                    ? "another item uses it"
                    : null

        if (usedBy) {
            console.log(
                `Kept the file of instance ${index} (${instance.Name}) of "${this.name}": ${usedBy}`,
            )
        } else {
            this.deleteInstanceFile(index, instance.Name)
        }

        // Remove from memory
        delete this.instances[index]
        this._loadedInstances.delete(index)

        // Its name and error don't go to an instance added at its index later
        const meta = this.getMetadata()
        for (const key of ["instanceNames", "instanceErrors"]) {
            if (meta[key] && index in meta[key]) delete meta[key][index]
        }
        // The conditions still switch to it: registering it again would
        // bring it back
        if (conditionsUseIt && sharedWith === undefined) {
            meta.removedInstances = [
                ...new Set([...(meta.removedInstances ?? []), instance.Name]),
            ]
        }
        this.saveMetadata(meta)

        // Update editoritems file
        const editoritems = this.getEditorItems()
        if (editoritems.Item.Exporting?.Instances) {
            delete editoritems.Item.Exporting.Instances[index]
            // If no instances left, clean up the structure
            if (
                Object.keys(editoritems.Item.Exporting.Instances).length === 0
            ) {
                delete editoritems.Item.Exporting.Instances
                if (Object.keys(editoritems.Item.Exporting).length === 0) {
                    delete editoritems.Item.Exporting
                }
            }
            this.saveEditorItems(editoritems)
        }

        // Reload instances from file to ensure consistency
        this.reloadInstances()
    }

    /**
     * Number the item's instances 0, 1, 2... with no gaps, keeping their
     * order. BEE2 fills a gap with a blank instance, which Portal 2 can't
     * load: with no instance 0, a chamber with the item crashes when it
     * loads. Each instance's name and error go with it; named instances
     * (BEE2's "bee2_...") stay as they are.
     * @returns {Object<string, string>} Old index to new, of the ones that moved
     */
    renumberInstances() {
        const editoritems = this.getEditorItems()
        const exporting = getKey(editoritems?.Item, "Exporting")
        const instancesKey = Object.keys(exporting ?? {}).find(
            (key) => key.toLowerCase() === "instances",
        )
        const instances = instancesKey ? exporting[instancesKey] : null
        if (!instances || typeof instances !== "object") return {}

        const numbered = Object.keys(instances)
            .filter((key) => /^\d+$/.test(key))
            .sort((a, b) => Number(a) - Number(b))
        const moved = {}
        numbered.forEach((key, index) => {
            if (key !== String(index)) moved[key] = String(index)
        })
        if (Object.keys(moved).length === 0) return {}

        const renumbered = {}
        numbered.forEach((key, index) => {
            renumbered[index] = instances[key]
        })
        for (const [key, value] of Object.entries(instances)) {
            if (!/^\d+$/.test(key)) renumbered[key] = value
        }
        exporting[instancesKey] = renumbered
        this.saveEditorItems(editoritems)

        // Names and errors are kept by index (ones of gone instances go)
        const meta = this.getMetadata()
        for (const mapKey of ["instanceNames", "instanceErrors"]) {
            if (!meta[mapKey] || typeof meta[mapKey] !== "object") continue
            meta[mapKey] = Object.fromEntries(
                Object.entries(meta[mapKey])
                    .filter(([key]) => numbered.includes(key))
                    .map(([key, value]) => [moved[key] ?? key, value]),
            )
        }
        this.saveMetadata(meta)

        console.log(
            `Numbered the instances of "${this.name}" from 0 with no gaps (${Object.entries(
                moved,
            )
                .map(([from, to]) => `${from} is ${to} now`)
                .join(", ")})`,
        )
        this.reloadInstances()
        return moved
    }

    // Check if item has I/O but no ConnectionPoints, and generate defaults if needed
    ensureConnectionPoints() {
        try {
            const editoritems = this.getEditorItems()
            const exporting = editoritems.Item?.Exporting
            if (!exporting) return

            const hasInputs =
                exporting.Inputs && Object.keys(exporting.Inputs).length > 0
            const hasOutputs =
                exporting.Outputs && Object.keys(exporting.Outputs).length > 0
            const hasConnectionPoints = !!exporting.ConnectionPoints

            if ((hasInputs || hasOutputs) && !hasConnectionPoints) {
                editoritems.Item.Exporting.ConnectionPoints =
                    this.generateDefaultConnectionPoints()
                this.saveEditorItems(editoritems)
                console.log(
                    `Added default ConnectionPoints to "${this.name}" (it has inputs or outputs but no ConnectionPoints)`,
                )
            }
        } catch (error) {
            // Silently ignore - item may not have editoritems yet
        }
    }

    // Generate default ConnectionPoints for a 1x1 floor item (8 points, 2 per face)
    generateDefaultConnectionPoints() {
        return {
            Point: [
                { Dir: "1 0 0", Pos: "-1 0 0", SignageOffset: "-2 -1 0", Priority: 0 },
                { Dir: "1 0 0", Pos: "-1 1 0", SignageOffset: "-2 2 0", Priority: 0 },
                { Dir: "-1 0 0", Pos: "2 0 0", SignageOffset: "3 -1 0", Priority: 0 },
                { Dir: "-1 0 0", Pos: "2 1 0", SignageOffset: "3 2 0", Priority: 0 },
                { Dir: "0 1 0", Pos: "0 -1 0", SignageOffset: "-1 -2 0", Priority: 0 },
                { Dir: "0 1 0", Pos: "1 -1 0", SignageOffset: "2 -2 0", Priority: 0 },
                { Dir: "0 -1 0", Pos: "0 2 0", SignageOffset: "-1 3 0", Priority: 0 },
                { Dir: "0 -1 0", Pos: "1 2 0", SignageOffset: "2 3 0", Priority: 0 },
            ],
        }
    }

    // Input management functions
    getInputs() {
        const editoritems = this.getEditorItems()
        return editoritems.Item?.Exporting?.Inputs || {}
    }

    addInput(inputName, inputConfig) {
        if (!inputName || typeof inputName !== "string") {
            throw new Error("Input name must be a non-empty string")
        }

        if (!inputConfig || typeof inputConfig !== "object") {
            throw new Error("Input config must be an object")
        }

        const editoritems = this.getEditorItems()

        // Ensure Exporting structure exists
        if (!editoritems.Item.Exporting) {
            editoritems.Item.Exporting = {}
        }
        if (!editoritems.Item.Exporting.Inputs) {
            editoritems.Item.Exporting.Inputs = {}
        }

        // Add the new input
        editoritems.Item.Exporting.Inputs[inputName] = inputConfig
        addConnectionCount(editoritems.Item)

        // Auto-generate ConnectionPoints if this item has I/O but none defined
        if (!editoritems.Item.Exporting.ConnectionPoints) {
            editoritems.Item.Exporting.ConnectionPoints =
                this.generateDefaultConnectionPoints()
        }

        this.saveEditorItems(editoritems)
        return inputName
    }

    updateInput(inputName, inputConfig) {
        if (!inputName || typeof inputName !== "string") {
            throw new Error("Input name must be a non-empty string")
        }

        const editoritems = this.getEditorItems()

        // Check if input exists
        if (!editoritems.Item?.Exporting?.Inputs?.[inputName]) {
            throw new Error(`Input '${inputName}' not found`)
        }

        if (!inputConfig || typeof inputConfig !== "object") {
            throw new Error("Input config must be an object")
        }

        // Update the input
        editoritems.Item.Exporting.Inputs[inputName] = inputConfig

        this.saveEditorItems(editoritems)
        return inputName
    }

    removeInput(inputName) {
        if (!inputName || typeof inputName !== "string") {
            throw new Error("Input name must be a non-empty string")
        }

        const editoritems = this.getEditorItems()

        // Check if input exists
        if (!editoritems.Item?.Exporting?.Inputs?.[inputName]) {
            throw new Error(`Input '${inputName}' not found`)
        }

        // Remove the input
        delete editoritems.Item.Exporting.Inputs[inputName]

        // Clean up empty structures
        if (Object.keys(editoritems.Item.Exporting.Inputs).length === 0) {
            delete editoritems.Item.Exporting.Inputs
            if (Object.keys(editoritems.Item.Exporting).length === 0) {
                delete editoritems.Item.Exporting
            }
        }

        this.saveEditorItems(editoritems)
        return inputName
    }

    // Utility function to get a specific input
    getInput(inputName) {
        if (!inputName || typeof inputName !== "string") {
            throw new Error("Input name must be a non-empty string")
        }

        const inputs = this.getInputs()
        return inputs[inputName] || null
    }

    // Utility function to check if an input exists
    hasInput(inputName) {
        if (!inputName || typeof inputName !== "string") {
            throw new Error("Input name must be a non-empty string")
        }

        const inputs = this.getInputs()
        return inputName in inputs
    }

    // Output management functions
    getOutputs() {
        const editoritems = this.getEditorItems()
        return editoritems.Item?.Exporting?.Outputs || {}
    }

    addOutput(outputName, outputConfig) {
        if (!outputName || typeof outputName !== "string") {
            throw new Error("Output name must be a non-empty string")
        }

        if (!outputConfig || typeof outputConfig !== "object") {
            throw new Error("Output config must be an object")
        }

        const editoritems = this.getEditorItems()

        // Ensure Exporting structure exists
        if (!editoritems.Item.Exporting) {
            editoritems.Item.Exporting = {}
        }
        if (!editoritems.Item.Exporting.Outputs) {
            editoritems.Item.Exporting.Outputs = {}
        }

        // Add the new output
        editoritems.Item.Exporting.Outputs[outputName] = outputConfig

        // Auto-generate ConnectionPoints if this item has I/O but none defined
        if (!editoritems.Item.Exporting.ConnectionPoints) {
            editoritems.Item.Exporting.ConnectionPoints =
                this.generateDefaultConnectionPoints()
        }

        this.saveEditorItems(editoritems)
        return outputName
    }

    updateOutput(outputName, outputConfig) {
        if (!outputName || typeof outputName !== "string") {
            throw new Error("Output name must be a non-empty string")
        }

        const editoritems = this.getEditorItems()

        // Check if output exists
        if (!editoritems.Item?.Exporting?.Outputs?.[outputName]) {
            throw new Error(`Output '${outputName}' not found`)
        }

        if (!outputConfig || typeof outputConfig !== "object") {
            throw new Error("Output config must be an object")
        }

        // Update the output
        editoritems.Item.Exporting.Outputs[outputName] = outputConfig

        this.saveEditorItems(editoritems)
        return outputName
    }

    removeOutput(outputName) {
        if (!outputName || typeof outputName !== "string") {
            throw new Error("Output name must be a non-empty string")
        }

        const editoritems = this.getEditorItems()

        // Check if output exists
        if (!editoritems.Item?.Exporting?.Outputs?.[outputName]) {
            throw new Error(`Output '${outputName}' not found`)
        }

        // Remove the output
        delete editoritems.Item.Exporting.Outputs[outputName]

        // Clean up empty structures
        if (Object.keys(editoritems.Item.Exporting.Outputs).length === 0) {
            delete editoritems.Item.Exporting.Outputs
            if (Object.keys(editoritems.Item.Exporting).length === 0) {
                delete editoritems.Item.Exporting
            }
        }

        this.saveEditorItems(editoritems)
        return outputName
    }

    // Utility function to get a specific output
    getOutput(outputName) {
        if (!outputName || typeof outputName !== "string") {
            throw new Error("Output name must be a non-empty string")
        }

        const outputs = this.getOutputs()
        return outputs[outputName] || null
    }

    // Utility function to check if an output exists
    hasOutput(outputName) {
        if (!outputName || typeof outputName !== "string") {
            throw new Error("Output name must be a non-empty string")
        }

        const outputs = this.getOutputs()
        return outputName in outputs
    }

    // Variables management functions
    getVariables() {
        try {
            // Read editoritems.json to get Properties section
            if (!fs.existsSync(this.paths.editorItems)) {
                return []
            }

            const editorItems = this.getEditorItems()

            const properties = editorItems?.Item?.Properties ?? {}

            // Convert Properties object to array format expected by frontend
            const variables = []
            let index = 0

            for (const [key, value] of Object.entries(properties)) {
                // Skip non-variable properties (like ConnectionCount which isn't a VBSP variable)
                if (this.isVBSPVariable(key)) {
                    variables.push({
                        id: `var_${index}`,
                        presetKey: key,
                        displayName: this.getDisplayNameForVariable(key),
                        fixupName: this.getFixupNameForVariable(key),
                        description: this.getDescriptionForVariable(key),
                        defaultValue: value.DefaultValue?.toString() || "0",
                        type: this.getVariableType(key),
                        enumValues: this.getEnumValuesForVariable(key),
                        customValue: value.DefaultValue?.toString() || "0",
                        index: value.Index || index,
                    })
                    index++
                }
            }

            // Sort by index to maintain order
            variables.sort((a, b) => a.index - b.index)
            return variables
        } catch (error) {
            console.error(
                `Failed to read the variables of "${this.name}":`,
                error,
            )
            return []
        }
    }

    saveVariables(variables) {
        try {
            // Read current editoritems.json
            if (!fs.existsSync(this.paths.editorItems)) {
                throw new Error("editoritems.json not found")
            }

            const editorItems = this.getEditorItems()

            // Initialize Properties section if it doesn't exist
            if (!editorItems.Item.Properties) {
                editorItems.Item.Properties = {}
            }

            // Check if ButtonType variable is being added
            const hasButtonType = variables.some(
                (v) => v.presetKey === "ButtonType",
            )
            const hadButtonType = "ButtonType" in editorItems.Item.Properties

            // Clear existing VBSP variables
            for (const key of Object.keys(editorItems.Item.Properties)) {
                if (this.isVBSPVariable(key)) {
                    delete editorItems.Item.Properties[key]
                }
            }

            // Add new variables (starting from index 2 since index 1 is
            // ConnectionCount). Not ConnectionCount: an item with inputs has
            // it (addConnectionCount), and the Variables tab doesn't list it,
            // so one written here was saved at another index and not shown
            variables = variables.filter(
                (variable) =>
                    String(variable.presetKey ?? "").toLowerCase() !==
                    "connectioncount",
            )
            variables.forEach((variable, index) => {
                if (variable.presetKey) {
                    editorItems.Item.Properties[variable.presetKey] = {
                        DefaultValue: this.convertValueToCorrectType(
                            variable.customValue,
                            variable.type,
                        ),
                        Index: index + 2,
                    }
                }
            })

            // Handle ButtonType SubType generation
            const currentSubType = editorItems.Item.Editor.SubType

            if (hasButtonType) {
                // ButtonType exists - ensure we have 3 SubTypes
                // Always rebuild Editor to ensure correct key order
                const otherEditorProps = {}
                for (const [key, value] of Object.entries(
                    editorItems.Item.Editor,
                )) {
                    if (key !== "SubType" && key !== "SubTypeProperty") {
                        otherEditorProps[key] = value
                    }
                }

                const subTypeArray = Array.isArray(currentSubType)
                    ? currentSubType.length === 3
                        ? currentSubType
                        : [
                              currentSubType[0] || {},
                              currentSubType[0] || {},
                              currentSubType[0] || {},
                          ]
                    : [
                          { ...currentSubType },
                          { ...currentSubType },
                          { ...currentSubType },
                      ]

                // Rebuild with correct order: SubTypeProperty first, then SubType, then others
                editorItems.Item.Editor = {
                    SubTypeProperty: "ButtonType",
                    SubType: subTypeArray,
                    ...otherEditorProps,
                }
            } else {
                // No ButtonType - ensure we have single SubType
                if (
                    Array.isArray(currentSubType) &&
                    currentSubType.length > 0
                ) {
                    // Rebuild Editor object without SubTypeProperty
                    const otherEditorProps = {}
                    for (const [key, value] of Object.entries(
                        editorItems.Item.Editor,
                    )) {
                        if (key !== "SubType" && key !== "SubTypeProperty") {
                            otherEditorProps[key] = value
                        }
                    }

                    editorItems.Item.Editor = {
                        SubType: currentSubType[0],
                        ...otherEditorProps,
                    }
                    console.log(
                        `Reduced "${this.name}" to a single SubType (it has no ButtonType variable)`,
                    )
                }
            }

            // Write back to file
            this.saveEditorItems(editorItems)

            // Auto-generate VBSP conditions for ButtonType if needed
            if (hasButtonType) {
                this.autoGenerateButtonTypeConditions(editorItems)
            }

            return true
        } catch (error) {
            console.error(
                `Failed to save the variables of "${this.name}":`,
                error,
            )
            return false
        }
    }

    /** The package's info.json, where its config groups are */
    get infoPath() {
        return path.join(this.packagePath, "info.json")
    }

    /**
     * The ID of the config group 1.2.0's Color variable made for the item,
     * as info.json has it (see colorGroupId): its Set Color blocks read it
     */
    getColorGroupId() {
        try {
            const info = JSON.parse(fs.readFileSync(this.infoPath, "utf-8"))
            return colorGroupId(info, this.id)
        } catch {
            return this.id
        }
    }

    // Auto-generate VBSP conditions for ButtonType
    autoGenerateButtonTypeConditions(editorItems) {
        try {
            // Get all instances
            const instances = editorItems.Item.Exporting.Instances
            if (!instances || Object.keys(instances).length === 0) {
                console.log(
                    `Skipped generating ButtonType conditions for "${this.name}", it has no instances`,
                )
                return
            }

            // Create switch cases for each instance
            const cases = []
            for (const [index, instanceData] of Object.entries(instances)) {
                const instanceIndex = parseInt(index, 10)
                cases.push({
                    id: `case_${instanceIndex}`,
                    type: "case",
                    value: instanceIndex.toString(),
                    thenBlocks: [
                        {
                            id: `changeInstance_${instanceIndex}`,
                            type: "changeInstance",
                            instanceIndex: instanceIndex,
                            instanceName: instanceName(instanceData),
                        },
                    ],
                })
            }

            // Create the switch block
            const switchBlock = {
                id: "switch_button_type_auto",
                type: "switchCase",
                variable: "button_type",
                method: "first",
                cases: cases,
            }

            // Load existing blocks
            let existingBlocks = []
            try {
                const conditions = this.getConditions()
                if (conditions.blocks && Array.isArray(conditions.blocks)) {
                    existingBlocks = conditions.blocks
                }
            } catch (e) {
                // No existing conditions, start fresh
            }

            // Check if a button_type switch already exists
            const hasButtonTypeSwitch = existingBlocks.some(
                (block) =>
                    (block.type === "switchCase" ||
                        block.type === "switchGlobal") &&
                    block.variable === "button_type",
            )

            if (!hasButtonTypeSwitch) {
                // Add the new switch block, and save it with the others
                existingBlocks.push(switchBlock)
                this.saveConditions({ blocks: existingBlocks })

                console.log(
                    `Generated ButtonType conditions for "${this.name}" with ${plural(cases.length, "case")}`,
                )
            }
        } catch (error) {
            console.error(
                `Failed to generate ButtonType conditions for "${this.name}":`,
                error,
            )
        }
    }

    // Helper methods for variable management
    isVBSPVariable(key) {
        // List of known VBSP variable keys (excludes ConnectionCount which is at index 1)
        const vbspVariables = [
            "StartEnabled",
            "StartActive",
            "StartDeployed",
            "StartOpen",
            "StartLocked",
            "StartReversed",
            "AutoDrop",
            "AutoRespawn",
            "TimerDelay",
            "CubeType",
        ]
        return vbspVariables.includes(key)
    }

    getDisplayNameForVariable(key) {
        const displayNames = {
            StartEnabled: "Start Enabled",
            StartActive: "Start Active",
            StartDeployed: "Start Deployed",
            StartOpen: "Start Open",
            StartLocked: "Start Locked",
            StartReversed: "Start Reversed",
            AutoDrop: "Auto Drop",
            AutoRespawn: "Auto Respawn",
            TimerDelay: "Timer Delay",
            CubeType: "Cube Type",
        }
        return displayNames[key] || key
    }

    getFixupNameForVariable(key) {
        const fixupNames = {
            StartEnabled: "$start_enabled",
            StartActive: "$start_active",
            StartDeployed: "$start_deployed",
            StartOpen: "$start_open",
            StartLocked: "$start_locked",
            StartReversed: "$start_reversed",
            AutoDrop: "$disable_autodrop",
            AutoRespawn: "$disable_autorespawn",
            TimerDelay: "$timer_delay",
            CubeType: "$cube_type",
        }
        return fixupNames[key] || `$${key.toLowerCase()}`
    }

    getDescriptionForVariable(key) {
        const descriptions = {
            StartEnabled: "Whether the entity starts enabled",
            StartActive: "Whether the entity starts active",
            StartDeployed: "Whether the entity starts deployed",
            StartOpen: "Whether the entity starts open",
            StartLocked: "Whether the entity starts locked",
            StartReversed: "Whether the entity starts reversed",
            AutoDrop: "Disable automatic dropping",
            AutoRespawn: "Disable automatic respawning",
            TimerDelay: "Delay before timer activation",
            CubeType: "Type of cube to spawn",
        }
        return descriptions[key] || `VBSP variable: ${key}`
    }

    getVariableType(key) {
        const types = {
            StartEnabled: "boolean",
            StartActive: "boolean",
            StartDeployed: "boolean",
            StartOpen: "boolean",
            StartLocked: "boolean",
            StartReversed: "boolean",
            AutoDrop: "boolean",
            AutoRespawn: "boolean",
            TimerDelay: "number",
            CubeType: "enum",
        }
        return types[key] || "string"
    }

    getEnumValuesForVariable(key) {
        const enumValues = {
            CubeType: {
                0: "Standard",
                1: "Companion",
                2: "Reflective",
                3: "Sphere",
                4: "Franken",
            },
        }
        return enumValues[key] || null
    }

    convertValueToCorrectType(value, type) {
        switch (type) {
            case "boolean":
                return value === "1" || value === true ? 1 : 0
            case "number":
                return parseInt(value) || 0
            case "enum":
                return parseInt(value) || 0
            default:
                return value
        }
    }

    // Helper function to normalize blocks (ensure all case blocks have value property)
    normalizeBlocks(blocks) {
        // 1.2.0's Set Color block: a Get Config block of the color group its
        // Color variable made, which writes what it did
        const fromSetColor = ({ color = "match", ...block }) => ({
            ...block,
            type: "getConfig",
            displayName: "Get Config",
            group: this.getColorGroupId(),
            widget: COLOR_WIDGET,
            timer:
                String(color) === "match"
                    ? "match"
                    : String(
                          Math.min(
                              LAST_TIMER,
                              Math.max(
                                  FIRST_TIMER,
                                  Math.round(Number(color)) || FIRST_TIMER,
                              ),
                          ),
                      ),
            default: EMPTY_COLOR,
        })

        const normalizeBlock = (block) => {
            if (block.type === "setColor") block = fromSetColor(block)

            // Ensure case blocks always have a value property
            // Use "0" as default since empty strings are now skipped during VBSP conversion
            if (
                block.type === "case" &&
                (block.value === undefined || block.value === "")
            ) {
                console.warn(
                    `Case block ${block.id} of "${this.name}" has no value, using "0" (change it to the right value)`,
                )
                block.value = "0"
            }

            // Recursively normalize child blocks
            if (block.thenBlocks && Array.isArray(block.thenBlocks)) {
                block.thenBlocks = block.thenBlocks.map(normalizeBlock)
            }
            if (block.elseBlocks && Array.isArray(block.elseBlocks)) {
                block.elseBlocks = block.elseBlocks.map(normalizeBlock)
            }
            if (block.cases && Array.isArray(block.cases)) {
                block.cases = block.cases.map(normalizeBlock)
            }

            return block
        }

        return blocks.map(normalizeBlock)
    }

    /** Whether the item has a VBSP config */
    hasVbspConfig() {
        return (
            fs.existsSync(this.paths.vbsp_cfg) ||
            fs.existsSync(this.paths.vbsp_config)
        )
    }

    /**
     * The VBSP config's text and its encoding: vbsp_config.cfg, or one
     * written from the vbsp_config.json of an older import. Null when the
     * item has none.
     */
    readVbspText() {
        if (fs.existsSync(this.paths.vbsp_cfg)) {
            return readText(this.paths.vbsp_cfg)
        }
        if (fs.existsSync(this.paths.vbsp_config)) {
            // Required here: packageManager requires this file
            const {
                convertJsonToVdf,
                removeUuidsFromVbspConditions,
            } = require("../packageManager")
            const json = JSON.parse(
                fs.readFileSync(this.paths.vbsp_config, "utf-8"),
            )
            return {
                text: convertJsonToVdf(removeUuidsFromVbspConditions(json)),
                encoding: "utf8",
            }
        }
        return null
    }

    /** The VBSP config as a JS object (a repeated key's values in an array) */
    readVbspObject() {
        if (fs.existsSync(this.paths.vbsp_cfg)) {
            return toObject(readText(this.paths.vbsp_cfg).text)
        }
        if (fs.existsSync(this.paths.vbsp_config)) {
            return JSON.parse(fs.readFileSync(this.paths.vbsp_config, "utf-8"))
        }
        return null
    }

    /**
     * The condition blocks: the ones the editor saved (meta.json), while
     * saving them would write the conditions the VBSP config has. Otherwise
     * (the file changed since, or was never saved by the editor) the file's
     * conditions, each a raw block: its text, as it is in the file. With
     * error when the VBSP config can't be read.
     */
    getConditions() {
        let saved = null
        if (fs.existsSync(this.paths.meta)) {
            try {
                const metaData = JSON.parse(
                    fs.readFileSync(this.paths.meta, "utf-8"),
                )
                if (Array.isArray(metaData.vbsp_blocks)) {
                    // Normalize blocks to ensure all case blocks have a value property
                    saved = this.normalizeBlocks(metaData.vbsp_blocks)
                }
            } catch (metaError) {
                console.warn(
                    `Failed to read the condition blocks in meta.json of "${this.name}", using its VBSP config:`,
                    metaError,
                )
            }
        }

        try {
            const vbsp = this.readVbspText()
            if (!vbsp) return { blocks: saved ?? [] }
            if (saved && this.writesConditionsOf(vbsp.text, saved)) {
                return { blocks: this.withKnownBlocks(saved) }
            }
            if (saved) {
                console.warn(
                    `The VBSP config of "${this.name}" has other conditions than its saved blocks write (it changed since they were saved), so they're shown as the file has them`,
                )
            }
            return { blocks: this.withKnownBlocks(rawBlocks(vbsp.text)) }
        } catch (error) {
            console.error(
                `Failed to read the VBSP config of "${this.name}":`,
                error,
            )
            return {
                blocks: [],
                error: `Its VBSP config can't be read (${error.message}), so BeePEE leaves it as it is`,
            }
        }
    }

    /**
     * Raw blocks BeePEE has a block for, as that block: Get Config blocks
     * (GetItemConfig into a fixup), from packages BeePEE didn't make or
     * saved before it had them. Only when the block writes the same
     * condition; the rest stay raw.
     */
    withKnownBlocks(blocks) {
        return blocks.map(
            (block) =>
                (block?.type === RAW_BLOCK && this.blockFromRaw(block)) ||
                block,
        )
    }

    /** A raw block as the Get Config block it is, or null */
    blockFromRaw(raw) {
        try {
            const lower = (text) => String(text ?? "").toLowerCase()
            const wrapped = `"Conditions"\n{\n${raw.vdf ?? ""}\n}`
            const entries = conditionEntries(wrapped)
            if (entries.length !== 1 || !entries[0].children) return null
            const parts = entries[0].children
            // The item's instance and a result, and nothing else (Priority,
            // other tests, ...)
            if (
                parts.length !== 2 ||
                !parts.some((e) => lower(e.key) === "instance") ||
                !parts.some((e) => lower(e.key) === "result" && e.children)
            ) {
                return null
            }
            const results = parts.find((e) => lower(e.key) === "result").children

            // One GetItemConfig with an ID, Name, ResultVar and Default
            const configOf = (list = []) => {
                if (
                    list.length !== 1 ||
                    lower(list[0].key) !== "getitemconfig" ||
                    !list[0].children ||
                    list[0].children.length !== 4
                ) {
                    return null
                }
                const keys = Object.fromEntries(
                    list[0].children.map((e) => [lower(e.key), e.value]),
                )
                return ["id", "name", "resultvar", "default"].every(
                    (key) => typeof keys[key] === "string",
                )
                    ? keys
                    : null
            }

            let props = null
            const single = configOf(results)
            if (single) {
                // "speed", "speed[7]", "speed[0]" (the infinite one) or
                // "speed[$timer_delay]"
                const slotted = /^(.+)\[(\d+|\$\w+)\]$/.exec(single.name)
                const slot = slotted?.[2] ?? ""
                props = {
                    group: single.id,
                    widget: slotted ? slotted[1] : single.name,
                    variable: single.resultvar,
                    default: single.default,
                    timer: !slot
                        ? ""
                        : slot.startsWith("$")
                          ? "match"
                          : slot === "0"
                            ? "inf"
                            : slot,
                    ...(slot.startsWith("$")
                        ? { matchVariable: slot, infinite: "inf" }
                        : {}),
                }
            } else if (
                results.length === 1 &&
                lower(results[0].key) === "condition" &&
                results[0].children
            ) {
                // A fixup's slot, under 3 (an infinite timer) slot 3's
                const guard = results[0].children
                const part = (key) => guard.find((e) => lower(e.key) === key)
                const tested = /^(\$\w+) < 3$/.exec(part("instvar")?.value ?? "")
                const high = configOf(part("else")?.children)
                const slotted = /^(.+)\[(\$\w+)\]$/.exec(high?.name ?? "")
                if (tested && high && slotted && slotted[2] === tested[1]) {
                    props = {
                        group: high.id,
                        widget: slotted[1],
                        variable: high.resultvar,
                        default: high.default,
                        timer: "match",
                        matchVariable: tested[1],
                        infinite: "3",
                    }
                }
            }
            if (!props) return null

            const block = {
                id: String(raw.id ?? "").replace(/^rawVbsp/, "getConfig"),
                type: "getConfig",
                displayName: "Get Config",
                ...props,
            }
            // It writes the condition the raw block has, or it stays raw
            const written = conditionEntries(this.vbspTextWith("", [block]))
            return sameEntries(written, entries) ? block : null
        } catch {
            return null
        }
    }

    /**
     * Whether saving `blocks` would write the conditions `text` has, or did
     * before some blocks were fixed (those stay the editor's blocks, and are
     * written right when saved)
     */
    writesConditionsOf(text, blocks) {
        return [{}, { elseWithInstance: true }, { legacy: true }].some((options) => {
            try {
                const written = this.vbspTextWith(text, blocks, options)
                return sameEntries(
                    conditionEntries(written),
                    conditionEntries(text),
                )
            } catch {
                return false
            }
        })
    }

    /**
     * The VBSP config's text with its conditions replaced by `blocks`': raw
     * blocks as their text was, the others written from their blocks
     */
    vbspTextWith(text, blocks, options = {}) {
        const eol = lineEnd(text)
        const written = this.blockConditions(blocks, options)
        const objects = new Map(blocks.map((block, i) => [block, written[i]]))
        return withConditions(text, blocks, (block) => {
            const condition = { Condition: objects.get(block) }
            return eol + stringify(condition, 1, eol).slice(0, -eol.length)
        })
    }

    /**
     * Save the condition blocks: in meta.json, and in the VBSP config, where
     * they replace what's in "Conditions". A raw block is written as its text
     * was; the rest of the file stays as it is. Throws if the VBSP config
     * can't be read (and leaves it as it is).
     */
    saveConditions(conditions) {
        if (!Array.isArray(conditions?.blocks)) {
            throw new Error("The conditions to save aren't a list of blocks")
        }
        const blocks = this.normalizeBlocks(conditions.blocks)

        const current = this.readVbspText()
        const updated = this.vbspTextWith(current?.text ?? "", blocks)

        if (isEmpty(updated)) {
            for (const file of [this.paths.vbsp_cfg, this.paths.vbsp_config]) {
                if (fs.existsSync(file)) fs.unlinkSync(file)
            }
        } else {
            fs.mkdirSync(path.dirname(this.paths.vbsp_cfg), { recursive: true })
            fs.writeFileSync(
                this.paths.vbsp_cfg,
                withHeader(updated, GENERATED_HEADER),
                current?.encoding ?? "utf8",
            )
            // The .cfg has the conditions now (see readVbspText)
            if (fs.existsSync(this.paths.vbsp_config)) {
                fs.unlinkSync(this.paths.vbsp_config)
            }
        }

        // The blocks, for the editor
        const metaData = fs.existsSync(this.paths.meta)
            ? JSON.parse(fs.readFileSync(this.paths.meta, "utf-8"))
            : {}
        // The ones it had: their error messages go with them
        const previousBlocks = Array.isArray(metaData.vbsp_blocks)
            ? metaData.vbsp_blocks
            : []
        if (blocks.length > 0) metaData.vbsp_blocks = blocks
        else delete metaData.vbsp_blocks
        delete metaData._vbsp_conditions_imported
        fs.writeFileSync(
            this.paths.meta,
            JSON.stringify(metaData, null, 4),
            "utf-8",
        )
        // Sync in-memory metadata to prevent stale data
        // (prevents updateMetadata() from overwriting vbsp_blocks)
        this.metadata = metaData
        this.saveErrorMessages(blocks, previousBlocks)
        return true
    }

    /**
     * The messages of the item's Show Error blocks, as TransTokens in the
     * package's info.json, where BEE2's Error result reads them (info.txt).
     * The ones of the blocks it had before (previous) and doesn't have
     * anymore go.
     */
    saveErrorMessages(blocks, previous = []) {
        const tokenIds = (list) =>
            everyBlockOf(list)
                .filter((block) => block.type === "error")
                .map((block) => errorTokenId(this.id, block.id))
        const wanted = everyBlockOf(blocks)
            .filter(
                (block) =>
                    block.type === "error" &&
                    String(block.message ?? "").trim(),
            )
            .map((block) => {
                const lines = String(block.message).trim().split(/\r?\n/)
                return {
                    ID: errorTokenId(this.id, block.id),
                    Text: lines.length === 1 ? lines[0] : lines,
                }
            })
        let info
        try {
            info = JSON.parse(fs.readFileSync(this.infoPath, "utf-8"))
        } catch (error) {
            if (wanted.length > 0) {
                console.warn(
                    `Failed to save the error messages of "${this.name}" in info.json: ${error.message}`,
                )
            }
            return
        }
        const key =
            Object.keys(info).find((k) => k.toLowerCase() === "transtoken") ??
            "TransToken"
        // BEE2 casefolds the IDs
        const replaced = new Set([
            ...tokenIds(previous),
            ...wanted.map((token) => token.ID),
        ])
        const kept = [info[key] ?? []]
            .flat()
            .filter(
                (token) => !replaced.has(String(token?.ID ?? "").toUpperCase()),
            )
        const tokens = [...kept, ...wanted]
        const before = JSON.stringify(info[key] ?? null)
        if (tokens.length === 0) delete info[key]
        else info[key] = tokens.length === 1 ? tokens[0] : tokens
        if (JSON.stringify(info[key] ?? null) === before) return
        fs.writeFileSync(this.infoPath, JSON.stringify(info, null, 4))
    }

    /**
     * Each top-level block as the VBSP condition it writes (with an Instance
     * test for this item), and null for a raw block (its text is its
     * condition). With legacy, as BeePEE wrote them before some blocks were
     * fixed (see writesConditionsOf); with elseWithInstance, an If/Else's
     * Else next to the Instance test, as BeePEE wrote it up to 1.2.0-beta.4.
     */
    blockConditions(
        blockList,
        { legacy = false, elseWithInstance = false } = {},
    ) {
        const applyTimerLogic = (variableName, value) => {
            if (!variableName) return value
            const cleanVariableName = variableName.replace(/^\\$/, "")
            if (
                cleanVariableName === "timer_delay" ||
                cleanVariableName === "TimerDelay"
            ) {
                const numValue = Number(value)
                if (!isNaN(numValue)) {
                    if (numValue >= 0 && numValue <= 30) return numValue
                    return 0 // default to infinite for out-of-range values
                }
            }
            return value
        }

        // Helper function to convert boolean values
        const convertBooleanValue = (value, variableName = "") => {
            // If value is explicitly provided, convert it
            if (value !== undefined && value !== null && value !== "") {
                if (value === true || value === "true") return "1"
                if (value === false || value === "false") return "0"
                return value.toString()
            }

            // If no value provided, check if it's a boolean variable and provide default
            if (variableName) {
                // Remove $ prefix if present for comparison
                const cleanVariableName = variableName.replace(/^\$/, "")

                // Check if the variable name suggests it's a boolean variable
                const booleanVariables = [
                    "StartEnabled",
                    "StartActive",
                    "StartDeployed",
                    "StartOpen",
                    "StartLocked",
                    "StartReversed",
                    "AutoDrop",
                    "AutoRespawn",
                ]
                if (
                    booleanVariables.some((v) => cleanVariableName.includes(v))
                ) {
                    // For boolean variables, default to '1' (true)
                    return "1"
                }
            }

            // For other cases, return '1' as a sensible default
            return "1"
        }

        // A fixup's value as an instVar test has it (as If blocks wrote it
        // before they had a slot)
        const fixupTest = (variable, operator, value) => {
            const modified = applyTimerLogic(variable, value)
            // Only convert to boolean for boolean variables, use raw value for enums
            const written = variable?.includes("cube_type")
                ? modified
                : convertBooleanValue(modified, variable)
            return `${variable || ""} ${operator || "=="} ${written}`
        }

        /**
         * A test in an If block's slot as BEE2's tests: [key, value] pairs, all
         * of them true (a condition's tests), or null while it isn't
         * finished (an empty slot, a test without what it tests)
         */
        const testEntries = (test) => {
            if (!test || typeof test !== "object") return null
            const parts = () => {
                const each = (test.tests ?? []).map(testEntries)
                return each.length > 0 && each.every(Boolean) ? each : null
            }
            switch (test.type) {
                case "fixup":
                    if (!String(test.variable ?? "").trim()) return null
                    return [
                        [
                            "instVar",
                            fixupTest(test.variable, test.operator, test.value),
                        ],
                    ]
                case "config": {
                    const written = configTest(test)
                    return written ? Object.entries(written) : null
                }
                case "mode":
                    return [["ifMode", test.mode === "sp" ? "sp" : "coop"]]
                case "item": {
                    const item = String(test.item ?? "").trim()
                    if (!item) return null
                    // BEE2's hasInst is true when the map has none of the
                    // item's instances (2.4.44 to 2.4.46.1, and its dev
                    // branch), against its docs: "!hasInst" is that it has one
                    return [
                        ["!hasInst", item.startsWith("<") ? item : `<${item}>`],
                    ]
                }
                case "random": {
                    // BEE2 rolls once for an instance and seed: a seed of its
                    // own, so two tests don't roll the same
                    const chance = Math.min(
                        100,
                        Math.max(0, Math.round(Number(test.chance)) || 0),
                    )
                    return [
                        [
                            "random",
                            {
                                chance: String(chance),
                                ...(test.seed
                                    ? { seed: String(test.seed) }
                                    : {}),
                            },
                        ],
                    ]
                }
                case "space": {
                    // BEE2's BlockType: in voxels along the instance's axes,
                    // 0 0 0 the one the item is placed on
                    const block = String(test.block ?? "").trim()
                    if (!block) return null
                    // x, y and z (or as BEE2 has it, "x y z")
                    const offset = (
                        Array.isArray(test.offset)
                            ? test.offset
                            : String(test.offset ?? "0 0 0")
                                  .trim()
                                  .split(/\s+/)
                    ).map((n) => String(Math.round(Number(n)) || 0))
                    while (offset.length < 3) offset.push("0")
                    return [
                        [
                            "BlockType",
                            {
                                offset: offset.slice(0, 3).join(" "),
                                type: block,
                            },
                        ],
                    ]
                }
                case "and": {
                    // A condition's tests are all true already
                    const each = parts()
                    return each ? each.flat() : null
                }
                case "or": {
                    const each = parts()
                    return each
                        ? [["OR", entriesObject(each.map(asOneTest))]]
                        : null
                }
                case "not": {
                    const inner = testEntries(test.test)
                    if (!inner) return null
                    // "!" before a test is its opposite (two cancel out)
                    const [key, value] = asOneTest(inner)
                    return [
                        [key.startsWith("!") ? key.slice(1) : `!${key}`, value],
                    ]
                }
                default:
                    return null
            }
        }
        // Tests as one: the test, or AND of them
        const asOneTest = (entries) =>
            entries.length === 1 ? entries[0] : ["AND", entriesObject(entries)]

        // The package's ID (Show Error blocks' messages are its TransTokens)
        let packageId
        const packageIdOf = () => {
            if (packageId === undefined) {
                try {
                    const info = JSON.parse(
                        fs.readFileSync(this.infoPath, "utf-8"),
                    )
                    const key = Object.keys(info).find(
                        (k) => k.toLowerCase() === "id",
                    )
                    packageId = String(info[key] ?? "")
                } catch {
                    packageId = ""
                }
            }
            return packageId
        }

        // Convert a single block to VBSP format
        const convertBlockToVbsp = (block) => {
            // Helper function to process child blocks
            const processChildBlocks = (childBlocks, containerName) => {
                if (!childBlocks || childBlocks.length === 0) return {}

                const result = {}

                const addMulti = (obj, key, value) => {
                    if (obj[key] === undefined) {
                        obj[key] = value
                    } else if (Array.isArray(obj[key])) {
                        obj[key].push(value)
                    } else {
                        obj[key] = [obj[key], value]
                    }
                }

                childBlocks.forEach((childBlock) => {
                    if (childBlock.type === RAW_BLOCK) {
                        const raw = rawBlockObject(childBlock)
                        for (const [key, value] of Object.entries(raw)) {
                            for (const each of [value].flat()) {
                                addMulti(result, key, each)
                            }
                        }
                        return
                    }
                    const childVbsp = convertBlockToVbsp(childBlock)

                    // Wrap nested logical blocks under special result keys
                    if (
                        childBlock.type === "if" ||
                        childBlock.type === "ifElse"
                    ) {
                        addMulti(result, "Condition", childVbsp)
                        return
                    }
                    if (
                        childBlock.type === "switchCase" ||
                        childBlock.type === "switchGlobal"
                    ) {
                        // Merge inner Switch directly, support multiple switches
                        const inner =
                            childVbsp.Switch || childVbsp.switch || childVbsp
                        addMulti(result, "Switch", inner)
                        return
                    }

                    // Merge direct result-type blocks. A repeated one keeps
                    // each (before, only the last was written)
                    if (legacy) {
                        Object.assign(result, childVbsp)
                        return
                    }
                    for (const [key, value] of Object.entries(childVbsp)) {
                        addMulti(result, key, value)
                    }
                })
                return result
            }

            switch (block.type) {
                case "if":
                    // The test in its slot: one BeePEE didn't write before,
                    // and nothing while it isn't finished
                    if (block.condition !== undefined && legacy) {
                        return unknownBlock(block)
                    }
                    const ifTests =
                        block.condition !== undefined
                            ? testEntries(block.condition)
                            : [
                                  [
                                      "instVar",
                                      fixupTest(
                                          block.variable,
                                          block.operator,
                                          block.value,
                                      ),
                                  ],
                              ]
                    if (!ifTests) return {}
                    const ifResult = entriesObject(ifTests)

                    if (block.thenBlocks && block.thenBlocks.length > 0) {
                        const thenResult = processChildBlocks(
                            block.thenBlocks,
                            "thenBlocks",
                        )
                        ifResult.Result = thenResult
                    }

                    return ifResult

                case "ifElse":
                    if (block.condition !== undefined && legacy) {
                        return unknownBlock(block)
                    }
                    const ifElseTests =
                        block.condition !== undefined
                            ? testEntries(block.condition)
                            : [
                                  [
                                      "instVar",
                                      fixupTest(
                                          block.variable,
                                          block.operator,
                                          block.value,
                                      ),
                                  ],
                              ]
                    if (!ifElseTests) return {}
                    const ifElseResult = entriesObject(ifElseTests)

                    if (block.thenBlocks && block.thenBlocks.length > 0) {
                        const thenResult = processChildBlocks(
                            block.thenBlocks,
                            "thenBlocks",
                        )
                        ifElseResult.Result = thenResult
                    }

                    if (block.elseBlocks && block.elseBlocks.length > 0) {
                        const elseResult = processChildBlocks(
                            block.elseBlocks,
                            "elseBlocks",
                        )
                        ifElseResult.Else = elseResult
                    }

                    return ifElseResult

                case "ifHas":
                    const ifHasResult = {
                        styleVar: block.value || "",
                    }

                    if (block.thenBlocks && block.thenBlocks.length > 0) {
                        const thenResult = processChildBlocks(
                            block.thenBlocks,
                            "thenBlocks",
                        )
                        ifHasResult.Result = thenResult
                    }

                    return ifHasResult

                case "ifHasElse":
                    const ifHasElseResult = {
                        styleVar: block.value || "",
                    }

                    if (block.thenBlocks && block.thenBlocks.length > 0) {
                        const thenResult = processChildBlocks(
                            block.thenBlocks,
                            "thenBlocks",
                        )
                        ifHasElseResult.Result = thenResult
                    }

                    if (block.elseBlocks && block.elseBlocks.length > 0) {
                        const elseResult = processChildBlocks(
                            block.elseBlocks,
                            "elseBlocks",
                        )
                        ifHasElseResult.Else = elseResult
                    }

                    return ifHasElseResult

                case "switchCase": {
                    // Build a proper Switch block using instvar test
                    const variable = block.variable || ""
                    const variableWithDollar = variable.startsWith("$")
                        ? variable
                        : variable
                          ? `$${variable}`
                          : ""
                    const switchObj = {
                        Switch: {
                            method: block.method || "first",
                            test: "instvar",
                        },
                    }

                    if (Array.isArray(block.cases)) {
                        // Process all cases that have actual values (including 0 and false, but NOT empty string)
                        for (const caseBlock of block.cases) {
                            // Check if value exists - explicitly handle 0 and false as valid, but reject empty strings
                            const valueStr = String(
                                caseBlock?.value || "",
                            ).trim()
                            const hasValue =
                                caseBlock &&
                                caseBlock.value !== undefined &&
                                caseBlock.value !== null &&
                                valueStr !== ""

                            if (!hasValue) {
                                console.warn(
                                    `Skipped case ${caseBlock?.id} of the ${variable} switch of "${this.name}", it has no value`,
                                )
                            }

                            if (hasValue) {
                                const modifiedCaseValue = applyTimerLogic(
                                    block.variable,
                                    caseBlock.value,
                                )
                                const arg = `${variableWithDollar} = ${convertBooleanValue(modifiedCaseValue, variableWithDollar)}`
                                const caseResults = processChildBlocks(
                                    caseBlock?.thenBlocks || [],
                                    "thenBlocks",
                                )

                                // Always add the case, even if result is empty
                                // This makes the VBSP more explicit about all possible cases
                                switchObj.Switch[arg] = caseResults
                            }
                        }
                    }
                    return switchObj
                }

                case "switchGlobal": {
                    // Build a Switch for global tests, default to styleVar unless specified
                    const testName = block.test || "styleVar"
                    const switchObj = {
                        Switch: {
                            method: block.method || "first",
                            test: testName,
                        },
                    }

                    if (Array.isArray(block.cases)) {
                        // Process all cases that have actual values (including 0 and false, but NOT empty string)
                        for (const caseBlock of block.cases) {
                            // Check if value exists - explicitly handle 0 and false as valid, but reject empty strings
                            const valueStr = String(
                                caseBlock?.value || "",
                            ).trim()
                            const hasValue =
                                caseBlock &&
                                caseBlock.value !== undefined &&
                                caseBlock.value !== null &&
                                valueStr !== ""

                            if (!hasValue) {
                                console.warn(
                                    `Skipped case ${caseBlock?.id} of the ${testName} switch of "${this.name}", it has no value`,
                                )
                            }

                            if (hasValue) {
                                const modifiedCaseValue = applyTimerLogic(
                                    block.test,
                                    caseBlock.value,
                                )
                                const arg = `${modifiedCaseValue}`
                                const caseResults = processChildBlocks(
                                    caseBlock?.thenBlocks || [],
                                    "thenBlocks",
                                )

                                // Always add the case, even if result is empty
                                // This makes the VBSP more explicit about all possible cases
                                switchObj.Switch[arg] = caseResults
                            }
                        }
                    }
                    return switchObj
                }

                case "case":
                    const caseResult = {}

                    if (block.thenBlocks && block.thenBlocks.length > 0) {
                        const thenResult = processChildBlocks(
                            block.thenBlocks,
                            "thenBlocks",
                        )
                        Object.assign(caseResult, thenResult)
                    }

                    return caseResult

                case "changeInstance":
                    // Without an instance picked, nothing: changeInstance ""
                    // removes the item's instance
                    if (!block.instanceName && !legacy) return {}
                    return {
                        changeInstance: block.instanceName || "",
                    }

                case "addOverlay":
                    return {
                        addOverlay: block.overlayName || "",
                    }

                case "addGlobalEnt":
                    if (legacy) {
                        return { addGlobalEnt: block.instanceName || "" }
                    }
                    // BEE2's addGlobal (it has no addGlobalEnt): the instance,
                    // once, in a room of its own
                    return block.instanceName
                        ? { addGlobal: { file: block.instanceName } }
                        : {}

                case "offsetInstance":
                    if (legacy) {
                        return {
                            offsetInstance: `${block.instanceName || ""} ${block.offset || "0 0 0"}`,
                        }
                    }
                    // The offset alone ("0 0 64")
                    return {
                        offsetInstance: String(block.offset || "0 0 0").trim(),
                    }

                case "getConfig": {
                    if (legacy) return unknownBlock(block)
                    // A value players set in BEE2's ItemVar menu (a widget of
                    // the package's config groups, Package Config), into a
                    // fixup with BEE2's GetItemConfig. A timer widget's: the
                    // one for a fixup's value ("speed[$timer_delay]"; BEE2
                    // stops compiling when the instance has no such fixup),
                    // or for a set timer value ("speed[7]"). Under 3 (an
                    // infinite timer) is 3's, unless the block takes the
                    // widget's infinite one ("speed[0]"), which BEE2 4.46.1
                    // stops compiling on (any slot outside 3 to 30): the
                    // editor only keeps that on blocks that have it.
                    const withDollar = (name) =>
                        name.startsWith("$") ? name : `$${name}`
                    const into = String(block.variable ?? "").trim()
                    const group = String(block.group ?? "").trim()
                    const widget = String(block.widget ?? "").trim()
                    if (!into || !group || !widget) return {}
                    const config = (name) => ({
                        GetItemConfig: {
                            ID: group,
                            Name: name,
                            ResultVar: withDollar(into),
                            Default: String(block.default ?? ""),
                        },
                    })
                    const timer = String(block.timer ?? "")
                    if (!timer) return config(widget)
                    if (timer === "inf") return config(`${widget}[0]`)
                    if (timer !== "match") {
                        const value = Math.min(
                            LAST_TIMER,
                            Math.max(
                                FIRST_TIMER,
                                Math.round(Number(timer)) || FIRST_TIMER,
                            ),
                        )
                        return config(`${widget}[${value}]`)
                    }
                    const match = String(block.matchVariable ?? "").trim()
                    if (!match) return {}
                    if (block.infinite === "inf") {
                        return config(`${widget}[${withDollar(match)}]`)
                    }
                    return {
                        Condition: {
                            instVar: `${withDollar(match)} < ${FIRST_TIMER}`,
                            Result: config(`${widget}[${FIRST_TIMER}]`),
                            Else: config(`${widget}[${withDollar(match)}]`),
                        },
                    }
                }

                case "random": {
                    if (legacy) return unknownBlock(block)
                    // BEE2's random: one of the options' actions (each a
                    // group), by their weights. Chance: that one runs at all.
                    // A seed of its own, or two roll the same
                    const options = Array.isArray(block.options)
                        ? block.options
                        : []
                    if (options.length === 0) return {}
                    const random = {}
                    const chance = Math.min(
                        100,
                        Math.max(
                            0,
                            Math.round(Number(block.chance ?? 100)) || 0,
                        ),
                    )
                    if (chance < 100) random.chance = String(chance)
                    // A blank weight is 1; none over 0: none of them runs
                    // (BEE2 would stop compiling)
                    const weights = options.map((option) => {
                        const weight = Math.round(Number(option.weight))
                        return String(option.weight ?? "").trim() &&
                            Number.isFinite(weight)
                            ? Math.max(0, weight)
                            : 1
                    })
                    if (weights.every((weight) => weight === 0)) return {}
                    if (
                        options.length > 1 &&
                        weights.some((weight) => weight !== 1)
                    ) {
                        random.weights = weights.join(",")
                    }
                    if (block.seed) random.seed = String(block.seed)
                    random.group = options.map((option) =>
                        processChildBlocks(option.thenBlocks, "thenBlocks"),
                    )
                    return { random }
                }

                case "randomNumber": {
                    if (legacy) return unknownBlock(block)
                    // BEE2's RandomNum: from min to max, both included
                    const variable = String(block.variable ?? "").trim()
                    if (!variable) return {}
                    return {
                        RandomNum: {
                            ResultVar: variable.startsWith("$")
                                ? variable
                                : `$${variable}`,
                            min: String(block.min ?? "0").trim() || "0",
                            max: String(block.max ?? "1").trim() || "1",
                            ...(block.decimal ? { decimal: "1" } : {}),
                            ...(block.seed ? { seed: String(block.seed) } : {}),
                        },
                    }
                }

                case "operation": {
                    if (legacy) return unknownBlock(block)
                    // BEE2's Operation: the formula, with each fixup in it
                    // read as a number. BEE2 casefolds the fixups it's
                    // given, but not the formula's
                    const variable = String(block.variable ?? "").trim()
                    const formula = String(block.formula ?? "").trim()
                    if (!variable || !formula) return {}
                    const op = formula.replace(
                        /\$(\w+)/g,
                        (match, name) => `$${name.toLowerCase()}`,
                    )
                    const operation = {}
                    for (const [name] of op.matchAll(/\$\w+/g)) {
                        operation[name] =
                            block.numbers === "int" ? "int" : "float"
                    }
                    operation.op = op
                    operation.ResultVar = variable.startsWith("$")
                        ? variable
                        : `$${variable}`
                    return { Operation: operation }
                }

                case "error": {
                    if (legacy) return unknownBlock(block)
                    // BEE2's Error: compiling stops, with the message of a
                    // TransToken in the package's info.txt (saveConditions
                    // keeps it there), and the item's voxel marked
                    if (!String(block.message ?? "").trim()) return {}
                    return {
                        Error: {
                            ID: `${packageIdOf()}:${errorTokenId(this.id, block.id)}`,
                            Marker: { Type: "Voxel", Offset: "0 0 0" },
                        },
                    }
                }

                case "setInstVar": {
                    if (legacy) return unknownBlock(block)
                    // "$variable value" (BEE2 adds a missing "$")
                    const variable = String(block.variable ?? "").trim()
                    if (!variable) return {}
                    const value = String(block.newValue ?? "").trim()
                    return {
                        setInstVar: value ? `${variable} ${value}` : variable,
                    }
                }

                case "randomSelection": {
                    if (legacy) return unknownBlock(block)
                    // One of the instances at random: each one a result in
                    // BEE2's random (an older import named the options it
                    // couldn't read "Option N")
                    const options = (block.options ?? []).filter(
                        (option) =>
                            typeof option === "string" &&
                            option.trim() &&
                            !/^Option \d+$/.test(option),
                    )
                    if (options.length === 0) return {}
                    return {
                        random: {
                            changeInstance:
                                options.length === 1 ? options[0] : options,
                        },
                    }
                }

                case "mapInstVar":
                    const mapResult = {}
                    if (block.sourceVariable && block.targetVariable) {
                        mapResult.setInstVar = `${block.targetVariable} ${block.sourceVariable}`
                    }
                    if (
                        block.mappings &&
                        Object.keys(block.mappings).length > 0
                    ) {
                        Object.assign(mapResult, block.mappings)
                    }
                    return mapResult

                case "debug":
                    return {
                        debug: block.message || "",
                    }

                default:
                    return unknownBlock(block)
            }
        }

        // Attach instance filter to ensure condition targets this item's instances only
        const topLevelInstanceTest = { Instance: `<${this.id}>` }
        return blockList.map((block) => {
            if (block.type === RAW_BLOCK) return null
            const vbsp = convertBlockToVbsp(block)
            // An If/Else goes in a condition of its own, under the Instance
            // test: BEE2 runs a condition's Else on every instance any of its
            // tests fails on, the Instance test too, so next to it the Else
            // ran on every other instance in the map (and on every instance
            // of maps without the item)
            if (hasElse(vbsp) && !legacy && !elseWithInstance) {
                return { ...topLevelInstanceTest, Condition: vbsp }
            }
            // A result goes in a Result block: on a condition's own level,
            // BEE2 reads everything but Condition and Switch as a test
            const result =
                !legacy &&
                RESULT_BLOCKS.has(block.type) &&
                Object.keys(vbsp).length > 0
            return {
                ...topLevelInstanceTest,
                ...(result ? { Result: vbsp } : vbsp),
            }
        })
    }

    /**
     * Rewrite conditions BeePEE wrote with an If/Else's Else next to the
     * item's Instance test (up to 1.2.0-beta.4), whose results BEE2 ran on
     * every other instance in the map: only ones written from the editor's
     * blocks, which are written the way they're fixed (see blockConditions)
     * @returns {boolean} Whether they were rewritten
     */
    repairConditions() {
        const { blocks, error } = this.getConditions()
        if (error || !blocks.some((block) => block.type !== RAW_BLOCK)) {
            return false
        }
        const elseNextToInstance = this.blockConditions(blocks, {
            elseWithInstance: true,
        }).some(hasElse)
        if (!elseNextToInstance) return false
        const current = this.readVbspText()
        if (!current) return false
        const fixed = this.vbspTextWith(current.text, blocks)
        if (
            sameEntries(
                conditionEntries(fixed),
                conditionEntries(current.text),
            )
        ) {
            return false
        }
        this.saveConditions({ blocks })
        console.log(
            `Fixed the conditions of "${this.name}": its Else ran on every other instance in the map`,
        )
        return true
    }

    // Convert blocks to VBSP format
    convertBlocksToVbsp(blockList) {
        const vbspConditions = {
            Conditions: {},
        }
        const objects = this.blockConditions(blockList)
        const conditions = []
        blockList.forEach((block, index) => {
            if (objects[index]) {
                conditions.push(objects[index])
                return
            }
            // A raw block's condition, as a JS object
            for (const [key, value] of Object.entries(rawBlockObject(block))) {
                if (key.toLowerCase() === "condition") {
                    conditions.push(...[value].flat())
                } else {
                    vbspConditions.Conditions[key] = value
                }
            }
        })

        // If there's only one condition, use a single object
        // If there are multiple conditions, use an array
        if (conditions.length === 1) {
            vbspConditions.Conditions.Condition = conditions[0]
        } else if (conditions.length > 1) {
            vbspConditions.Conditions.Condition = conditions
        }

        return vbspConditions
    }

    exists() {
        return (
            fs.existsSync(this.paths.editorItems) &&
            fs.existsSync(this.paths.properties)
        )
    }

    // Metadata methods
    loadMetadata() {
        try {
            if (fs.existsSync(this.paths.meta)) {
                const metadata = JSON.parse(
                    fs.readFileSync(this.paths.meta, "utf-8"),
                )

                // Repair metadata written by older versions: instance maps
                // must only have numeric keys ("NaN"/"pending_..." keys were
                // written by a bug and can break instance enumeration)
                for (const mapKey of ["instanceNames", "instanceErrors"]) {
                    const map = metadata[mapKey]
                    if (map && typeof map === "object") {
                        for (const key of Object.keys(map)) {
                            if (!/^\d+$/.test(key)) {
                                console.warn(
                                    `Dropped invalid ${mapKey} key "${key}" from the meta.json of item ${this.id}`,
                                )
                                delete map[key]
                            }
                        }
                    }
                }

                // One noted when the package was opened (whether BeePEE made
                // the item) has no dates yet: the files' are
                if (!metadata.created || !metadata.lastModified) {
                    const fileDates = this.getFileDates()
                    if (!metadata.created) {
                        metadata.created = fileDates.created.toISOString()
                    }
                    if (!metadata.lastModified) {
                        metadata.lastModified =
                            fileDates.lastModified.toISOString()
                    }
                }

                return metadata
            }
        } catch (error) {
            console.warn(
                `Failed to read the meta.json of item ${this.id}, making a new one:`,
                error,
            )
        }

        // Get actual file creation and modification dates
        const fileDates = this.getFileDates()

        // Create default metadata structure with actual file dates
        // Note: createdVersion is NOT set here - it's set explicitly when creating new items
        const defaultMetadata = {
            created: fileDates.created.toISOString(),
            lastModified: fileDates.lastModified.toISOString(),
        }

        // Create the meta.json file if it doesn't exist
        this.saveMetadata(defaultMetadata)

        return defaultMetadata
    }

    getFileDates() {
        let earliestCreated = new Date()
        let latestModified = new Date(0) // Start with epoch time

        // Check all item files for creation and modification dates
        const filesToCheck = [this.paths.editorItems, this.paths.properties]

        // Add VBSP config if it exists
        filesToCheck.push(this.paths.vbsp_cfg, this.paths.vbsp_config)

        for (const filePath of filesToCheck) {
            if (fs.existsSync(filePath)) {
                try {
                    const stats = fs.statSync(filePath)

                    // Use birthtime (creation) if available, otherwise use mtime
                    const created = stats.birthtime || stats.mtime
                    const modified = stats.mtime

                    // Find earliest creation date
                    if (created < earliestCreated) {
                        earliestCreated = created
                    }

                    // Find latest modification date
                    if (modified > latestModified) {
                        latestModified = modified
                    }
                } catch (error) {
                    console.warn(
                        `Failed to read the dates of ${filePath}:`,
                        error,
                    )
                }
            }
        }

        // If we couldn't get any valid dates, use current time
        if (
            earliestCreated.getTime() === new Date().getTime() &&
            latestModified.getTime() === 0
        ) {
            const now = new Date()
            return {
                created: now,
                lastModified: now,
            }
        }

        return {
            created: earliestCreated,
            lastModified: latestModified,
        }
    }

    saveMetadata(metadata = null) {
        try {
            const dataToSave = metadata || this.metadata

            // Get current file modification date
            const fileDates = this.getFileDates()
            dataToSave.lastModified = fileDates.lastModified.toISOString()

            // Ensure required fields exist
            if (!dataToSave.created) {
                dataToSave.created = fileDates.created.toISOString()
            }

            fs.writeFileSync(
                this.paths.meta,
                JSON.stringify(dataToSave, null, 4),
            )
            this.metadata = dataToSave
            return true
        } catch (error) {
            console.error(
                `Failed to save the meta.json of item ${this.id}:`,
                error,
            )
            return false
        }
    }

    updateMetadata(updates) {
        if (!updates || typeof updates !== "object") {
            throw new Error("Metadata updates must be an object")
        }

        // Re-read metadata from disk to avoid overwriting data written by
        // other methods (e.g. saveConditions writes vbsp_blocks to meta.json
        // and the in-memory copy may be stale)
        if (fs.existsSync(this.paths.meta)) {
            try {
                this.metadata = JSON.parse(
                    fs.readFileSync(this.paths.meta, "utf-8"),
                )
            } catch (e) {
                // Fall back to existing in-memory metadata
            }
        }

        this.metadata = {
            ...this.metadata,
            ...updates,
        }

        return this.saveMetadata()
    }

    getMetadata() {
        return this.metadata
    }

    // Instance naming methods
    getInstanceName(index) {
        const instanceNames = this.metadata.instanceNames || {}
        return instanceNames[index] || `Instance ${index}`
    }

    setInstanceName(index, name) {
        // Guard against NaN/pending indices leaking in from the frontend -
        // they would be serialized as literal "NaN"/"pending_..." keys in
        // meta.json and corrupt the package metadata
        const key = String(index)
        if (!/^\d+$/.test(key)) {
            console.warn(
                `Ignored the name of invalid instance index "${key}" of item ${this.id}`,
            )
            return
        }
        if (!this.metadata.instanceNames) {
            this.metadata.instanceNames = {}
        }
        this.metadata.instanceNames[key] = name
        this.saveMetadata()
    }

    getInstanceNames() {
        return this.metadata.instanceNames || {}
    }

    removeInstanceName(index) {
        if (this.metadata.instanceNames && this.metadata.instanceNames[index]) {
            delete this.metadata.instanceNames[index]
            this.saveMetadata()
        }
    }

    // Model management methods
    getModelName() {
        try {
            const editoritems = this.getEditorItems()
            const editor = editoritems?.Item?.Editor
            const subType = Array.isArray(editor?.SubType)
                ? editor.SubType[0]
                : editor?.SubType

            return subType?.Model?.ModelName || ""
        } catch (error) {
            console.error(
                `Failed to read the model name of item ${this.id}: ${error.message}`,
            )
            return ""
        }
    }

    setModelName(modelName) {
        try {
            const editoritems = this.getEditorItems()
            const editor = editoritems.Item.Editor

            // Check if this is a preset model (not "Custom" and ends with .3ds)
            const isPresetModel = modelName && 
                modelName.trim() !== "" && 
                modelName !== "Custom" && 
                modelName.endsWith(".3ds")

            // If preset model, ensure we only have ONE subtype
            if (isPresetModel) {
                const currentSubType = editor.SubType
                let singleSubType

                // Get the first subtype if it's an array, otherwise use the single one
                if (Array.isArray(currentSubType) && currentSubType.length > 0) {
                    singleSubType = currentSubType[0]
                } else if (Array.isArray(currentSubType) && currentSubType.length === 0) {
                    // If array is empty, create a new subtype
                    singleSubType = {}
                } else {
                    singleSubType = currentSubType || {}
                }

                // Update the model name
                if (!singleSubType.Model) {
                    singleSubType.Model = {}
                }
                singleSubType.Model.ModelName = modelName

                // Rebuild Editor object without SubTypeProperty and with single SubType
                const otherEditorProps = {}
                for (const [key, value] of Object.entries(editor)) {
                    if (key !== "SubType" && key !== "SubTypeProperty") {
                        otherEditorProps[key] = value
                    }
                }

                editoritems.Item.Editor = {
                    SubType: singleSubType,
                    ...otherEditorProps,
                }

                console.log(
                    `Set preset model ${modelName} on "${this.name}" (now a single SubType without SubTypeProperty)`,
                )
            } else {
                // For custom models or empty modelName, handle both single and array SubTypes
                if (Array.isArray(editor.SubType)) {
                    // Update all SubTypes
                    editor.SubType.forEach((subType) => {
                        if (!subType.Model) {
                            subType.Model = {}
                        }
                        if (modelName && modelName.trim() !== "") {
                            subType.Model.ModelName = modelName
                        } else {
                            // Remove ModelName if empty
                            delete subType.Model.ModelName
                            // Clean up empty Model object
                            if (Object.keys(subType.Model).length === 0) {
                                delete subType.Model
                            }
                        }
                    })
                } else {
                    // Single SubType
                    const subType = editor.SubType
                    if (!subType.Model) {
                        subType.Model = {}
                    }
                    if (modelName && modelName.trim() !== "") {
                        subType.Model.ModelName = modelName
                    } else {
                        // Remove ModelName if empty
                        delete subType.Model.ModelName
                        // Clean up empty Model object
                        if (Object.keys(subType.Model).length === 0) {
                            delete subType.Model
                        }
                    }
                }
            }

            this.saveEditorItems(editoritems)
            return true
        } catch (error) {
            console.error(`Failed to set the model of "${this.name}":`, error)
            return false
        }
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            movementHandle: this.movementHandle,
            details: this.details,
            infoDescription: this.infoDescription,
            icon: this.icon,
            paths: this.paths,
            itemFolder: this.itemFolder,
            fullItemPath: this.fullItemPath,
            packagePath: this.packagePath,
            instances: this.instances, // Regular instances without existence check
            metadata: this.metadata,
            modelName: this.getModelName(), // Include model name for warnings
        }
    }

    // Special method for item editor that includes existence status
    toJSONWithExistence() {
        return {
            id: this.id,
            name: this.name,
            movementHandle: this.movementHandle,
            details: this.details,
            infoDescription: this.infoDescription,
            icon: this.icon,
            paths: this.paths,
            itemFolder: this.itemFolder,
            fullItemPath: this.fullItemPath,
            packagePath: this.packagePath,
            instances: this.getInstancesWithStatus(), // Include existence status
            metadata: this.metadata,
            modelName: this.getModelName(), // Include model name for warnings
        }
    }
}

module.exports = {
    Item,
    syncPaletteName,
}
