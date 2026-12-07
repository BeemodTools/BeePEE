// Reading .3ds models: the Puzzle Maker's handles (portal2_dlc2/models/
// puzzlemaker/*.3ds), which Portal 2 ships only in this format

const MAIN = 0x4d4d
const EDITOR = 0x3d3d
const OBJECT = 0x4000
const MESH = 0x4100
const POINTS = 0x4110
const FACES = 0x4120
const FACE_MATERIAL = 0x4130
const UVS = 0x4140
const MATERIAL = 0xafff
const MATERIAL_NAME = 0xa000
const DIFFUSE = 0xa020
const TEXTURE = 0xa200
const TEXTURE_FILE = 0xa300
const COLOR_FLOAT = 0x0010
const COLOR_24 = 0x0011
const COLOR_LINEAR_24 = 0x0012
const COLOR_LINEAR_FLOAT = 0x0013

/** The chunks in [start, end): { id, start (of the data), end } */
function chunks(buffer, start, end) {
    const list = []
    let at = start
    while (at + 6 <= end) {
        const id = buffer.readUInt16LE(at)
        const length = buffer.readUInt32LE(at + 2)
        if (length < 6 || at + length > end) break
        list.push({ id, start: at + 6, end: at + length })
        at += length
    }
    return list
}

/** A null-terminated string, and where it ends */
function cString(buffer, at, end) {
    let stop = at
    while (stop < end && buffer[stop] !== 0) stop++
    return { text: buffer.toString("latin1", at, stop), next: stop + 1 }
}

/** A color chunk's color, as 0-1 RGB */
function readColor(buffer, chunk) {
    for (const sub of chunks(buffer, chunk.start, chunk.end)) {
        if (sub.id === COLOR_24 || sub.id === COLOR_LINEAR_24) {
            return [0, 1, 2].map((i) => buffer[sub.start + i] / 255)
        }
        if (sub.id === COLOR_FLOAT || sub.id === COLOR_LINEAR_FLOAT) {
            return [0, 1, 2].map((i) => buffer.readFloatLE(sub.start + i * 4))
        }
    }
    return null
}

function readMaterial(buffer, chunk) {
    const material = { name: "", color: null, texture: null }
    for (const sub of chunks(buffer, chunk.start, chunk.end)) {
        if (sub.id === MATERIAL_NAME) {
            material.name = cString(buffer, sub.start, sub.end).text
        } else if (sub.id === DIFFUSE) {
            material.color = readColor(buffer, sub)
        } else if (sub.id === TEXTURE) {
            for (const map of chunks(buffer, sub.start, sub.end)) {
                if (map.id === TEXTURE_FILE) {
                    material.texture = cString(buffer, map.start, map.end).text
                }
            }
        }
    }
    return material
}

function readMesh(buffer, chunk, name) {
    const mesh = { name, positions: [], uvs: [], faces: [], groups: [] }
    for (const sub of chunks(buffer, chunk.start, chunk.end)) {
        if (sub.id === POINTS) {
            const count = buffer.readUInt16LE(sub.start)
            for (let i = 0; i < count * 3; i++) {
                mesh.positions.push(buffer.readFloatLE(sub.start + 2 + i * 4))
            }
        } else if (sub.id === UVS) {
            const count = buffer.readUInt16LE(sub.start)
            for (let i = 0; i < count * 2; i++) {
                mesh.uvs.push(buffer.readFloatLE(sub.start + 2 + i * 4))
            }
        } else if (sub.id === FACES) {
            const count = buffer.readUInt16LE(sub.start)
            for (let i = 0; i < count; i++) {
                const at = sub.start + 2 + i * 8
                mesh.faces.push(
                    buffer.readUInt16LE(at),
                    buffer.readUInt16LE(at + 2),
                    buffer.readUInt16LE(at + 4),
                )
            }
            // Which material each face has
            for (const group of chunks(
                buffer,
                sub.start + 2 + count * 8,
                sub.end,
            )) {
                if (group.id !== FACE_MATERIAL) continue
                const { text, next } = cString(buffer, group.start, group.end)
                const faceCount = buffer.readUInt16LE(next)
                const faces = []
                for (let i = 0; i < faceCount; i++) {
                    faces.push(buffer.readUInt16LE(next + 2 + i * 2))
                }
                mesh.groups.push({ material: text, faces })
            }
        }
    }
    return mesh
}

/**
 * A .3ds file's meshes and materials
 * @param {Buffer} buffer
 * @returns {{ meshes: Array<{ name: string, positions: number[],
 *   uvs: number[], faces: number[], groups: Array<{ material: string,
 *   faces: number[] }> }>, materials: Array<{ name: string,
 *   color: number[]|null, texture: string|null }> }}
 */
function read3ds(buffer) {
    const result = { meshes: [], materials: [] }
    const [main] = chunks(buffer, 0, buffer.length)
    if (!main || main.id !== MAIN) throw new Error("Not a .3ds file")
    for (const editor of chunks(buffer, main.start, main.end)) {
        if (editor.id !== EDITOR) continue
        for (const chunk of chunks(buffer, editor.start, editor.end)) {
            if (chunk.id === MATERIAL) {
                result.materials.push(readMaterial(buffer, chunk))
            } else if (chunk.id === OBJECT) {
                const { text, next } = cString(buffer, chunk.start, chunk.end)
                for (const sub of chunks(buffer, next, chunk.end)) {
                    if (sub.id === MESH) {
                        result.meshes.push(readMesh(buffer, sub, text))
                    }
                }
            }
        }
    }
    return result
}

module.exports = { read3ds }
