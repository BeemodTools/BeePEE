/**
 * Editor models light enough for the Puzzle Maker. It loads the editor model
 * of every exported item when it starts, all into Portal 2's model cache,
 * which is a fixed 256 MB (a model takes 64 bytes for each vertex, plus its
 * triangles). So before studiomdl compiles the model BeePEE converted:
 * - corners that are the same (material, position, UV and normal) become one
 *   vertex: studiomdl only shares the corners of an OBJ that use the same
 *   v/vt/vn indices, and BeePEE's give props' corners their own vt and vn
 * - faces behind the surface the item is placed on go (see behindSurface.js),
 *   except in the voxels it embeds into
 * - a model still over MAX_VERTICES is simplified until it fits, or until
 *   simplifying it more would change its shape by over MAX_ERROR (then it
 *   stays over: a big model of many props, like a gantry with dozens of
 *   lamps, would lose whole parts)
 * Props come at their lowest detail when the VMF is converted for that (the
 * converter's lowDetail), since Portal 2 loads all of a model's detail
 * levels too.
 */

const fs = require("fs")
const path = require("path")

const MAX_VERTICES = 10000

/** All the editor models of every exported package share this much */
const MODEL_CACHE_BYTES = 256 * 1024 * 1024

/**
 * Next to a converted OBJ "x.obj": "x_lowdetail.obj" has its props at their
 * lowest detail, and "x_editor.obj" is its editor model (for previews)
 */
const LOW_DETAIL_SUFFIX = "_lowdetail"
const EDITOR_SUFFIX = "_editor"

/**
 * The most simplifying may move a model's surface, in units: 1/16 of a
 * voxel, where a lamp of a few dozen units turns octagonal but stays a lamp
 */
const MAX_ERROR = 8

/**
 * How much simplifying may change the UV and the normal, against moving
 * the surface (meshoptimizer weighs them in the model's size)
 */
const ATTRIBUTE_WEIGHTS = [1, 1, 0.5, 0.5, 0.5]

/** What a vertex takes in the model cache: the VVD's 48 bytes and its tangent */
const VERTEX_BYTES = 64

/** Less than this behind the surface is touching it, or rounding */
const TOLERANCE = 1

/** Corners closer than these are the same */
const POSITION_STEP = 1e-4
const UV_STEP = 1e-5
const NORMAL_STEP = 1e-4

let simplifier = null
/** meshoptimizer's simplifier, once its WebAssembly is ready */
async function getSimplifier() {
    if (!simplifier) {
        // Not the package's index, which loads all of meshoptimizer
        const MeshoptSimplifier = require("meshoptimizer/meshopt_simplifier.js")
        await MeshoptSimplifier.ready
        simplifier = MeshoptSimplifier
    }
    return simplifier
}

// BeePEE's OBJs are turned for its Three.js previews (see vmf2obj.js), so
// Source's Z is their Y. These go from one frame to the other.
const fromThree = ([x, y, z]) => [x, -z, y]
const toThree = ([x, y, z]) => [x, z, -y]
// studiomdl turns an OBJ 90 degrees about Z, so it's given turned back
const toStudiomdl = ([x, y, z]) => [y, -x, z]

/**
 * The faces of an OBJ, with Source's axes
 * @param {string} text - BeePEE's OBJ (Three.js frame)
 * @returns {{mtllib: string|null, positions: number[][], uvs: number[][], normals: number[][], faces: {material: string, part: number, corners: number[][]}[], vertices: number}}
 *   part: which of its objects ("o", a brush or a prop) the face is in;
 *   corners: [position, uv, normal] indices (-1 for none); vertices: how many
 *   studiomdl would make of it as it is
 */
function readObj(text) {
    const positions = []
    const uvs = []
    const normals = []
    const faces = []
    const seen = new Set()
    let material = ""
    let part = 0
    let mtllib = null
    const numbers = (line) => line.split(/\s+/).slice(1).map(Number)
    const index = (value, list) => {
        if (!value) return -1
        const n = Number.parseInt(value, 10)
        return n < 0 ? list.length + n : n - 1
    }
    for (const raw of text.split("\n")) {
        const line = raw.trim()
        if (line.startsWith("v ")) {
            positions.push(fromThree(numbers(line)))
        } else if (line.startsWith("vt ")) {
            uvs.push(numbers(line))
        } else if (line.startsWith("vn ")) {
            normals.push(fromThree(numbers(line)))
        } else if (line.startsWith("f ")) {
            const corners = line
                .split(/\s+/)
                .slice(1)
                .map((ref) => {
                    const [v, vt, vn] = ref.split("/")
                    return [
                        index(v, positions),
                        index(vt, uvs),
                        index(vn, normals),
                    ]
                })
            for (const corner of corners) seen.add(`${material}|${corner}`)
            faces.push({ material, part, corners })
        } else if (line.startsWith("o ")) {
            part++
        } else if (line.startsWith("usemtl ")) {
            material = line.slice("usemtl ".length).trim()
        } else if (line.startsWith("mtllib ")) {
            mtllib = line.slice("mtllib ".length).trim()
        }
    }
    return { mtllib, positions, uvs, normals, faces, vertices: seen.size }
}

/**
 * One vertex for each different corner of each part, and the faces as
 * triangles of them
 * @returns {{materials: string[], material: number[], part: number[], positions: number[][], uvs: number[][], normals: (number[]|null)[], triangles: number[]}}
 *   material/part/positions/uvs/normals are per vertex; triangles: three
 *   vertices each
 */
function mergeCorners(obj) {
    const mesh = {
        materials: [],
        material: [],
        part: [],
        positions: [],
        uvs: [],
        normals: [],
        triangles: [],
    }
    const materials = new Map()
    const vertices = new Map()
    const key = (values, step) =>
        values.map((value) => Math.round(value / step)).join(",")
    const vertexOf = (materialIndex, part, [v, vt, vn]) => {
        const position = obj.positions[v]
        const uv = obj.uvs[vt] ?? [0, 0]
        const normal = obj.normals[vn] ?? null
        const id = [
            materialIndex,
            part,
            key(position, POSITION_STEP),
            key(uv, UV_STEP),
            normal ? key(normal, NORMAL_STEP) : "",
        ].join("|")
        let vertex = vertices.get(id)
        if (vertex === undefined) {
            vertex = mesh.positions.length
            vertices.set(id, vertex)
            mesh.material.push(materialIndex)
            mesh.part.push(part)
            mesh.positions.push(position)
            mesh.uvs.push(uv)
            mesh.normals.push(normal)
        }
        return vertex
    }
    for (const face of obj.faces) {
        if (face.corners.some(([v]) => !obj.positions[v])) continue
        if (!materials.has(face.material)) {
            materials.set(face.material, mesh.materials.length)
            mesh.materials.push(face.material)
        }
        const materialIndex = materials.get(face.material)
        const corners = face.corners.map((corner) =>
            vertexOf(materialIndex, face.part, corner),
        )
        // Brush faces are convex
        for (let i = 1; i + 1 < corners.length; i++) {
            const triangle = [corners[0], corners[i], corners[i + 1]]
            if (new Set(triangle).size === 3) mesh.triangles.push(...triangle)
        }
    }
    return mesh
}

/** How many vertices a mesh's triangles use */
const usedVertices = (triangles) => new Set(triangles).size

/** Whether a point is in one of the voxels an item embeds into */
const inEmbedded = (frame, point) =>
    frame.embedded.some(({ min, max }) =>
        point.every(
            (value, axis) =>
                value >= min[axis] - TOLERANCE &&
                value <= max[axis] + TOLERANCE,
        ),
    )

/**
 * Leave out the triangles behind the surface the item is on (in the wall or
 * floor), and the ones on the surface that face into it, except in the
 * voxels the item embeds into
 * @param {{surface: number, embedded: {min: number[], max: number[]}[]}} frame - behindSurface.js's itemFrame
 */
function cullBehindSurface(mesh, frame) {
    const kept = []
    const { positions, triangles } = mesh
    for (let i = 0; i < triangles.length; i += 3) {
        const corners = [triangles[i], triangles[i + 1], triangles[i + 2]]
        const points = corners.map((vertex) => positions[vertex])
        const hidden = () => {
            if (points.some((p) => p[2] > frame.surface + TOLERANCE)) {
                return false
            }
            if (points.some((p) => inEmbedded(frame, p))) return false
            // Behind it, or going into it from its surface
            if (points.some((p) => p[2] < frame.surface - TOLERANCE)) {
                return true
            }
            // On the surface: hidden when it faces into it
            const [a, b, c] = points
            const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
            const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
            const normalZ = ab[0] * ac[1] - ab[1] * ac[0]
            const length = Math.hypot(
                ab[1] * ac[2] - ab[2] * ac[1],
                ab[2] * ac[0] - ab[0] * ac[2],
                normalZ,
            )
            return length > 0 && normalZ / length < -0.5
        }
        if (!hidden()) kept.push(...corners)
    }
    return { ...mesh, triangles: kept }
}

/**
 * Simplify a mesh until its triangles use at most maxVertices vertices,
 * keeping as many triangles as that allows, but without moving its surface
 * by more than maxError. Its UVs and normals count too, so textures and hard
 * edges change as little as they can, and parts too small to see at that
 * error go.
 * @param {{maxVertices: number, maxError?: number, permissive?: boolean}} options
 *   permissive: collapses may cross UV seams and hard edges
 * @returns {Promise<Object>} the mesh with its simplified triangles
 */
async function simplifyMesh(mesh, options) {
    const { maxVertices, maxError = MAX_ERROR, permissive = true } = options
    const meshopt = await getSimplifier()
    const indices = Uint32Array.from(mesh.triangles)
    const positions = Float32Array.from(mesh.positions.flat())
    const attributes = new Float32Array(mesh.positions.length * 5)
    mesh.positions.forEach((_, vertex) => {
        attributes.set(mesh.uvs[vertex], vertex * 5)
        if (mesh.normals[vertex]) {
            attributes.set(mesh.normals[vertex], vertex * 5 + 2)
        }
    })
    const flags = ["ErrorAbsolute", "Prune"]
    if (permissive) flags.push("Permissive")
    const simplify = (triangles) =>
        meshopt.simplifyWithAttributes(
            indices,
            positions,
            3,
            attributes,
            5,
            ATTRIBUTE_WEIGHTS,
            null,
            triangles * 3,
            maxError,
            flags,
        )[0]

    // The most triangles that fit; the simplest it can be when none do
    let fits = { triangles: 0, result: simplify(0) }
    if (usedVertices(fits.result) > maxVertices) {
        return { ...mesh, triangles: [...fits.result] }
    }
    let over = indices.length / 3
    const vertexCount = usedVertices(mesh.triangles)
    let guess = Math.floor(over * (maxVertices / vertexCount))
    while (over - fits.triangles > Math.max(16, over * 0.01)) {
        const triangles = Math.min(
            over - 1,
            Math.max(fits.triangles + 1, guess),
        )
        const result = simplify(triangles)
        if (usedVertices(result) <= maxVertices) {
            fits = { triangles, result }
        } else {
            over = triangles
        }
        guess = Math.floor((fits.triangles + over) / 2)
    }
    return { ...mesh, triangles: [...fits.result] }
}

/**
 * An OBJ of a mesh: its positions, UVs and normals each written once, and
 * every face's corners by them, so studiomdl makes one vertex of the corners
 * that are the same
 * @param {(point: number[]) => number[]} turn - From Source's axes to the OBJ's
 */
function writeObj(mesh, turn, mtllib) {
    const lines = ["# Made by BeePEE"]
    if (mtllib) lines.push(`mtllib ${mtllib}`)
    const lists = { v: new Map(), vt: new Map(), vn: new Map() }
    const refOf = (list, values) => {
        const text = values.map((value) => +value.toFixed(5)).join(" ")
        if (!lists[list].has(text)) {
            lists[list].set(text, lists[list].size + 1)
            lines.push(`${list} ${text}`)
        }
        return lists[list].get(text)
    }
    const used = [...new Set(mesh.triangles)]
    const refs = new Map()
    for (const vertex of used) {
        const normal = mesh.normals[vertex]
        refs.set(
            vertex,
            [
                refOf("v", turn(mesh.positions[vertex])),
                refOf("vt", mesh.uvs[vertex]),
                normal ? refOf("vn", turn(normal)) : "",
            ]
                .join("/")
                .replace(/\/$/, ""),
        )
    }
    // Each material's faces together
    const byMaterial = new Map()
    for (let i = 0; i < mesh.triangles.length; i += 3) {
        const material = mesh.material[mesh.triangles[i]]
        if (!byMaterial.has(material)) byMaterial.set(material, [])
        byMaterial
            .get(material)
            .push(
                `f ${refs.get(mesh.triangles[i])} ${refs.get(mesh.triangles[i + 1])} ${refs.get(mesh.triangles[i + 2])}`,
            )
    }
    for (const [material, faces] of byMaterial) {
        lines.push(`usemtl ${mesh.materials[material]}`, ...faces)
    }
    return lines.join("\n") + "\n"
}

/**
 * Make an editor model of one of BeePEE's OBJs
 * @param {string} objText - The OBJ (Three.js frame)
 * @param {{frame?: Object|null, mtllib?: string, maxVertices?: number, maxError?: number, permissive?: boolean}} [options]
 *   frame: the item's (behindSurface.js's itemFrame), to leave out what's
 *   behind its surface; null for items outside the map. mtllib: the MTL the
 *   OBJs name (the source's by default). The others are simplifyMesh's.
 * @returns {Promise<{studiomdlObj: string, previewObj: string, counts: {source: number, merged: number, inFront: number, vertices: number}}>}
 *   studiomdlObj: what studiomdl compiles; previewObj: the same in the
 *   Three.js frame; counts: its vertices as it was, after merging corners,
 *   after leaving out what's behind the surface, and in the end
 */
async function makeEditorModel(objText, options = {}) {
    const maxVertices = options.maxVertices ?? MAX_VERTICES
    const obj = readObj(objText)
    let mesh = mergeCorners(obj)
    const merged = usedVertices(mesh.triangles)
    if (options.frame) mesh = cullBehindSurface(mesh, options.frame)
    const inFront = usedVertices(mesh.triangles)
    if (inFront > maxVertices) {
        mesh = await simplifyMesh(mesh, { ...options, maxVertices })
    }
    const mtllib = options.mtllib ?? obj.mtllib
    return {
        studiomdlObj: writeObj(mesh, toStudiomdl, mtllib),
        previewObj: writeObj(mesh, toThree, mtllib),
        counts: {
            source: obj.vertices,
            merged,
            inFront,
            vertices: usedVertices(mesh.triangles),
        },
    }
}

/**
 * What a compiled model takes in Portal 2's model cache: its vertices (all
 * of its detail levels') and the files the game loads of it (the MDL, VVD
 * and DX9 VTX)
 * @returns {{vertices: number, bytes: number}|null} null when it isn't there
 */
function modelSize(mdlPath) {
    const base = mdlPath.replace(/\.mdl$/i, "")
    try {
        const header = Buffer.alloc(20)
        const fd = fs.openSync(`${base}.vvd`, "r")
        try {
            fs.readSync(fd, header, 0, 20, 0)
        } finally {
            fs.closeSync(fd)
        }
        let bytes = 0
        for (const file of [`${base}.mdl`, `${base}.vvd`, `${base}.dx90.vtx`]) {
            if (fs.existsSync(file)) bytes += fs.statSync(file).size
        }
        // The VVD's vertex count for its finest detail level, which has them all
        return { vertices: header.readInt32LE(16), bytes }
    } catch {
        return null
    }
}

/** A key of a parsed editoritems block, in any case */
const keyOf = (block, name) => {
    if (!block || typeof block !== "object") return undefined
    const key = Object.keys(block).find(
        (k) => k.toLowerCase() === name.toLowerCase(),
    )
    return key === undefined ? undefined : block[key]
}
const listOf = (value) => (value === undefined ? [] : [value].flat())

/**
 * The editor models a package's items use, from its resources, with what
 * each takes in Portal 2's model cache
 * @param {string} packageDir - BeePEE's folder of the package
 * @returns {{models: {path: string, vertices: number, bytes: number, items: string[]}[], vertices: number, bytes: number}}
 *   path: under models/props_map_editor; items: the names of the items that
 *   use it
 */
function packageEditorModels(packageDir) {
    const used = new Map()
    const itemsDir = path.join(packageDir, "items")
    const folders = fs.existsSync(itemsDir)
        ? fs.readdirSync(itemsDir, { withFileTypes: true })
        : []
    for (const folder of folders) {
        if (!folder.isDirectory()) continue
        let editoritems
        try {
            editoritems = JSON.parse(
                fs.readFileSync(
                    path.join(itemsDir, folder.name, "editoritems.json"),
                    "utf8",
                ),
            )
        } catch {
            continue
        }
        for (const item of listOf(keyOf(editoritems, "Item"))) {
            const subTypes = listOf(keyOf(keyOf(item, "Editor"), "SubType"))
            const name = String(keyOf(subTypes[0], "Name") ?? folder.name)
            const names = subTypes
                .flatMap((subType) => listOf(keyOf(subType, "Model")))
                .flatMap((model) => listOf(keyOf(model, "ModelName")))
            for (const modelName of names) {
                // A ".3ds" name stands for the MDL of that name too
                const relative = String(modelName)
                    .replace(/\\/g, "/")
                    .replace(/\.3ds$/i, ".mdl")
                const key = relative.toLowerCase()
                if (!used.has(key)) {
                    used.set(key, { path: relative, items: new Set() })
                }
                used.get(key).items.add(name)
            }
        }
    }
    const models = []
    for (const model of used.values()) {
        const size = modelSize(
            path.join(
                packageDir,
                "resources",
                "models",
                "props_map_editor",
                model.path,
            ),
        )
        if (size)
            models.push({ path: model.path, ...size, items: [...model.items] })
    }
    return {
        models,
        vertices: models.reduce((sum, model) => sum + model.vertices, 0),
        bytes: models.reduce((sum, model) => sum + model.bytes, 0),
    }
}

module.exports = {
    MAX_VERTICES,
    MAX_ERROR,
    MODEL_CACHE_BYTES,
    VERTEX_BYTES,
    LOW_DETAIL_SUFFIX,
    EDITOR_SUFFIX,
    makeEditorModel,
    modelSize,
    packageEditorModels,
    readObj,
    mergeCorners,
    cullBehindSurface,
    simplifyMesh,
    writeObj,
}
