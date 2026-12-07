// The Puzzle Maker's rotation handles, for previewing an item's: Portal 2
// draws them from .3ds files in portal2_dlc2/models/puzzlemaker, which it
// names in client.dll. Which handle type uses which file isn't written
// anywhere; this is from the files' shapes and the items using each type.
const fs = require("fs")
const path = require("path")
const { read3ds } = require("./read3ds")

/**
 * Each handle type's files. 5 and 6 positions are diamonds where the item
 * can go (the lasers: the middle and 4 sides; fizzlers and light bridges: 4
 * sides and 2 across the middle); 4 directions is 4 arcs (pedestal buttons,
 * angled panels); 8 positions a ring with 8 stops (light strips); 36
 * directions a plain ring (turrets); the catapult its target.
 */
const HANDLE_FILES = {
    HANDLE_4_DIRECTIONS: ["handle_pos_4way"],
    HANDLE_5_POSITIONS: ["handle5way"],
    HANDLE_6_POSITIONS: ["handle6way"],
    HANDLE_8_POSITIONS: ["rotation45"],
    HANDLE_36_DIRECTIONS: ["rotation"],
    HANDLE_CATAPULT: ["handletarget"],
}

/** A unit in the handles' files, in Hammer units (a voxel's 128) */
const HANDLE_SCALE = 128

const cache = new Map()

/**
 * A handle type's model: its parts' triangles, in Hammer units, lying flat
 * on the surface (z up, its lowest point at 0). Null for HANDLE_NONE or a
 * type without one; throws when Portal 2's files aren't there.
 * @param {string} handle - A MovementHandle value
 * @param {string} portal2Dir - Portal 2's folder
 * @returns {{ parts: Array<{ name: string,
 *   positions: number[], uvs: number[]|null, indices: number[] }>,
 *   texture: string|null } | null}
 */
function loadHandleModel(handle, portal2Dir) {
    const type = String(handle ?? "").toUpperCase()
    const files = HANDLE_FILES[type]
    if (!files) return null
    const key = `${portal2Dir}|${type}`
    if (cache.has(key)) return cache.get(key)

    const folder = path.join(
        portal2Dir,
        "portal2_dlc2",
        "models",
        "puzzlemaker",
    )
    const parts = []
    for (const name of files) {
        const file = path.join(folder, `${name}.3ds`)
        if (!fs.existsSync(file)) {
            throw new Error(`Portal 2's handle model ${name}.3ds isn't there`)
        }
        const { meshes } = read3ds(fs.readFileSync(file))
        for (const mesh of meshes) {
            parts.push({
                name,
                positions: mesh.positions.map((v) => v * HANDLE_SCALE),
                // Into their texture: its white (the fill) and dark grey
                // (the edges)
                uvs:
                    mesh.uvs.length === (mesh.positions.length / 3) * 2
                        ? mesh.uvs
                        : null,
                indices: mesh.faces,
            })
        }
    }
    // On the surface: the files have them a little below it
    let lowest = Infinity
    for (const part of parts) {
        for (let i = 2; i < part.positions.length; i += 3) {
            lowest = Math.min(lowest, part.positions[i])
        }
    }
    if (Number.isFinite(lowest)) {
        for (const part of parts) {
            for (let i = 2; i < part.positions.length; i += 3) {
                part.positions[i] -= lowest
            }
        }
    }

    const model = { parts, texture: handleTexture(portal2Dir) }
    cache.set(key, model)
    return model
}

/**
 * The handles' texture, as a data URL (null without it): the .3ds files name
 * buttonweight.png, which the Puzzle Maker loads from its materials folder.
 * The handles only use its white and dark grey, which make the in-game look:
 * white with dark edges.
 */
function handleTexture(portal2Dir) {
    const file = path.join(
        portal2Dir,
        "portal2_dlc2",
        "materials",
        "puzzlemaker",
        "buttonweight.png",
    )
    if (!fs.existsSync(file)) return null
    return `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`
}

module.exports = { HANDLE_FILES, HANDLE_SCALE, loadHandleModel }
