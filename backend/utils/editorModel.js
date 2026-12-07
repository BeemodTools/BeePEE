/**
 * Editor models light enough for the Puzzle Maker. It loads the editor model
 * of every exported item when it starts, all into Portal 2's model cache,
 * which is a fixed 256 MB (a model takes 64 bytes for each vertex, plus its
 * triangles). So before studiomdl compiles the model BeePEE converted:
 * - corners that are the same (material, position, UV and normal) become one
 *   vertex: studiomdl only shares the corners of an OBJ that use the same
 *   v/vt/vn indices, and BeePEE's give props' corners their own vt and vn
 * - the triangles that can't be seen from outside it are left out, as the
 *   Puzzle Maker's own models have none (see unseenTriangles.js)
 * - only a model still over MAX_VERTICES is simplified: to GOAL_VERTICES, or
 *   to as few as don't show, or else until it fits. One that would change its
 *   shape by over MAX_ERROR stays over: a big model of many props, like a
 *   gantry with dozens of lamps, would lose whole parts. Others keep their
 *   shape: even a unit's simplifying dents a thin pipe's bends.
 * Props come at their lowest detail when the VMF is converted for that (the
 * converter's lowDetail), since Portal 2 loads all of a model's detail
 * levels too.
 */

const fs = require("fs")
const path = require("path")
const { findSeen } = require("./unseenTriangles")
const { findInside } = require("./insideTriangles")

const MAX_VERTICES = 10000
/** What Portal 2's own editor models typically have */
const GOAL_VERTICES = 5000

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

/** How far simplifying may move it without it showing */
const FINE_ERROR = 0.5

/**
 * How many units of moving the surface a whole texture of moving the UV, or
 * a whole normal, is as bad as
 */
const UNITS_PER_UV = 256
const UNITS_PER_NORMAL = 64

/** Where the surface an item is on is in its model; the room is above it */
const SURFACE_Z = -64

/** Corners closer than these are the same */
const POSITION_STEP = 1e-4
const UV_STEP = 1e-5
/** The cosine of how far apart the normals of one vertex can be: 15 degrees */
const NORMAL_COSINE = 0.966

/** Some numbers as a key, rounded to steps */
const stepKey = (values, step) =>
    values.map((value) => Math.round(value / step)).join(",")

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
 * @returns {{mtllib: string|null, positions: number[][], uvs: number[][], normals: number[][], faces: {material: string, corners: number[][]}[], vertices: number}}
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
            faces.push({ material, corners })
        } else if (line.startsWith("usemtl ")) {
            material = line.slice("usemtl ".length).trim()
        } else if (line.startsWith("mtllib ")) {
            mtllib = line.slice("mtllib ".length).trim()
        }
    }
    return { mtllib, positions, uvs, normals, faces, vertices: seen.size }
}

/** Whether two normals (of length 1) are nearly the same */
const sameNormal = (a, b) =>
    a && b ? a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= NORMAL_COSINE : a === b

/**
 * One vertex for each different corner, and the faces as triangles of them
 * @param {Object} obj - readObj's. An animated model's also has "bones": a
 *   text for each position that says which bones move it
 * @returns {{materials: string[], material: number[], positions: number[][], uvs: number[][], normals: (number[]|null)[], bones: string[], triangles: number[]}}
 *   material/positions/uvs/normals/bones are per vertex; triangles: three
 *   vertices each
 */
function mergeCorners(obj) {
    const mesh = {
        materials: [],
        material: [],
        positions: [],
        uvs: [],
        normals: [],
        bones: [],
        triangles: [],
    }
    const materials = new Map()
    const vertices = new Map()
    const vertexOf = (materialIndex, [v, vt, vn]) => {
        const position = obj.positions[v]
        const uv = obj.uvs[vt] ?? [0, 0]
        const normal = obj.normals[vn] ?? null
        const id = [
            materialIndex,
            stepKey(position, POSITION_STEP),
            stepKey(uv, UV_STEP),
            obj.bones?.[v] ?? "",
        ].join("|")
        if (!vertices.has(id)) vertices.set(id, [])
        const same = vertices.get(id)
        let vertex = same.find((other) =>
            sameNormal(mesh.normals[other], normal),
        )
        if (vertex === undefined) {
            vertex = mesh.positions.length
            same.push(vertex)
            mesh.material.push(materialIndex)
            if (obj.bones) mesh.bones.push(obj.bones[v])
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
            vertexOf(materialIndex, corner),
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

/**
 * The vertices of an animated model where what one bone moves is joined to
 * what another does. Those stay, or it would stretch from one to the other.
 * @returns {Uint8Array|null} 1 for each; null when it has no bones
 */
function jointVertices({ bones, triangles }) {
    if (!bones?.length) return null
    const joints = new Uint8Array(bones.length)
    for (let i = 0; i < triangles.length; i += 3) {
        const [p, q, r] = triangles.slice(i, i + 3)
        if (bones[p] !== bones[q] || bones[p] !== bones[r]) {
            joints[p] = joints[q] = joints[r] = 1
        }
    }
    return joints
}

/**
 * The positions meshoptimizer simplifies. It takes vertices at one position
 * for one, so what different bones move is set apart, by too little to count.
 */
function simplifierPositions({ bones, positions }) {
    const indices = new Map()
    return Float32Array.from(
        positions.flatMap(([x, y, z], vertex) => {
            const bone = bones?.[vertex] ?? ""
            if (!indices.has(bone)) indices.set(bone, indices.size)
            return [x + indices.get(bone) / 256, y, z]
        }),
    )
}

/**
 * Simplify a mesh until its triangles use at most maxVertices vertices,
 * keeping as many triangles as that allows, but without moving its surface
 * by more than maxError (then it's as simple as that allows). Its UVs and
 * normals count too, so textures and shading change as little as they can,
 * and parts too small to see at that error are left out.
 * @param {{maxVertices: number, maxError?: number}} options
 * @returns {Promise<Object>} the mesh with its simplified triangles
 */
async function simplifyToFit(mesh, { maxVertices, maxError = MAX_ERROR }) {
    const meshopt = await getSimplifier()
    const indices = Uint32Array.from(mesh.triangles)
    const count = mesh.positions.length
    const positions = simplifierPositions(mesh)
    const attributes = new Float32Array(count * 5)
    for (let vertex = 0; vertex < count; vertex++) {
        attributes.set(mesh.uvs[vertex], vertex * 5)
        if (mesh.normals[vertex]) {
            attributes.set(mesh.normals[vertex], vertex * 5 + 2)
        }
    }
    // meshoptimizer weighs them against the size of the whole model: this
    // makes them weigh their units, however large it is
    const size = Math.max(meshopt.getScale(positions, 3), 1e-6)
    const weights = [
        UNITS_PER_UV,
        UNITS_PER_UV,
        UNITS_PER_NORMAL,
        UNITS_PER_NORMAL,
        UNITS_PER_NORMAL,
    ].map((units) => units / size)
    const locked = jointVertices(mesh)
    const simplify = (triangles) =>
        meshopt.simplifyWithAttributes(
            indices,
            positions,
            3,
            attributes,
            5,
            weights,
            locked,
            triangles * 3,
            maxError,
            ["ErrorAbsolute", "Prune", "Permissive"],
        )[0]

    // The most triangles that fit; the simplest it can be when none do
    let fits = { triangles: 0, result: simplify(0) }
    if (usedVertices(fits.result) > maxVertices) {
        return { ...mesh, triangles: [...fits.result] }
    }
    let over = mesh.triangles.length / 3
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
 * Make a mesh light. First what can't be seen of it goes. If it's still over
 * MAX_VERTICES, it's simplified: to GOAL_VERTICES or as few as don't show,
 * or else until it fits or that would ruin its shape.
 * @param {Object} mesh - mergeCorners'
 * @param {{maxVertices?: number, maxError?: number, moves?: boolean, insideOnly?: boolean, isSeeThrough?: (material: string) => boolean}} [options]
 *   maxVertices, maxError: MAX_VERTICES and MAX_ERROR by default; moves: it's
 *   animated, so anything of it might be seen; insideOnly: without what can't
 *   be seen from inside the chamber, so it can be seen through from outside,
 *   like the Puzzle Maker's walls; isSeeThrough: whether what's behind a
 *   material shows through it
 */
async function lighten(mesh, options = {}) {
    const maxVertices = options.maxVertices ?? MAX_VERTICES
    const maxError = options.maxError ?? MAX_ERROR
    const goal = Math.min(GOAL_VERTICES, maxVertices)
    if (options.insideOnly) {
        const inside = await withoutOutside(mesh, options.isSeeThrough)
        // One that's all outside is made the wrong way around
        if (inside.triangles.length) mesh = inside
        else console.warn("None of the model can be seen from the chamber")
    }
    if (usedVertices(mesh.triangles) <= goal) return mesh
    if (!options.moves && !options.insideOnly) {
        mesh = await withoutUnseen(mesh, options.isSeeThrough)
    }
    if (usedVertices(mesh.triangles) <= maxVertices) return mesh
    const fine = await simplifyToFit(mesh, {
        maxVertices: goal,
        maxError: Math.min(FINE_ERROR, maxError),
    })
    if (usedVertices(fine.triangles) <= maxVertices) return fine
    return simplifyToFit(mesh, { maxVertices, maxError })
}

/** The triangles of a mesh that find finds */
async function onlySeen(mesh, isSeeThrough = () => false, find) {
    const seeThrough = mesh.materials.map((material) => isSeeThrough(material))
    const seen = await find(
        mesh,
        (triangle) => seeThrough[mesh.material[mesh.triangles[triangle * 3]]],
    )
    return {
        ...mesh,
        triangles: mesh.triangles.filter((_, i) => seen[Math.floor(i / 3)]),
    }
}

/** A mesh without the triangles that can't be seen from any side of it */
const withoutUnseen = (mesh, isSeeThrough) =>
    onlySeen(mesh, isSeeThrough, findSeen)

/** A mesh without the triangles that can't be seen from inside the chamber */
const withoutOutside = (mesh, isSeeThrough) =>
    onlySeen(mesh, isSeeThrough, (...args) => findInside(...args, SURFACE_Z))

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
 * The materials of an MTL that what's behind them shows through (marked by
 * the VMF2OBJ converter)
 */
function seeThroughMaterials(mtl) {
    const materials = new Set()
    let material = null
    for (const line of mtl.split(/\r?\n/)) {
        if (line.startsWith("newmtl ")) {
            material = line.slice("newmtl ".length).trim()
        } else if (material && line.startsWith("# beepee:")) {
            materials.add(material)
        }
    }
    return materials
}

/**
 * Make an editor model of one of BeePEE's OBJs
 * @param {string} objText - The OBJ (Three.js frame)
 * @param {{mtllib?: string, maxVertices?: number, maxError?: number, insideOnly?: boolean, isSeeThrough?: (material: string) => boolean}} [options]
 *   mtllib: the MTL the OBJs name (the source's by default); the others are
 *   lighten's
 * @returns {Promise<{studiomdlObj: string, previewObj: string, counts: {source: number, merged: number, vertices: number}}>}
 *   studiomdlObj: what studiomdl compiles; previewObj: the same in the
 *   Three.js frame; counts: its vertices as it was, after merging corners,
 *   and in the end
 */
async function makeEditorModel(objText, options = {}) {
    const obj = readObj(objText)
    let mesh = mergeCorners(obj)
    const merged = usedVertices(mesh.triangles)
    mesh = await lighten(mesh, options)
    const mtllib = options.mtllib ?? obj.mtllib
    return {
        studiomdlObj: writeObj(mesh, toStudiomdl, mtllib),
        previewObj: writeObj(mesh, toThree, mtllib),
        counts: {
            source: obj.vertices,
            merged,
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
 * @returns {{models: {path: string, vertices: number, bytes: number, items: string[], folders: string[]}[], vertices: number, bytes: number}}
 *   path: under models/props_map_editor; items: the names of the items that
 *   use it; folders: their folders in items, in lower case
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
                    used.set(key, {
                        path: relative,
                        items: new Set(),
                        folders: new Set(),
                    })
                }
                used.get(key).items.add(name)
                used.get(key).folders.add(folder.name.toLowerCase())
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
            models.push({
                path: model.path,
                ...size,
                items: [...model.items],
                folders: [...model.folders],
            })
    }
    return {
        models,
        vertices: models.reduce((sum, model) => sum + model.vertices, 0),
        bytes: models.reduce((sum, model) => sum + model.bytes, 0),
    }
}

/**
 * The editor models of an item that are over the vertex cap, without the
 * ones that are as light as they get (see fixModelHandlers.js)
 * @param {object[]} models - packageEditorModels'
 */
const heavyModels = (models, item) =>
    models.filter(
        (model) =>
            model.vertices > MAX_VERTICES &&
            model.folders.includes(item.itemFolder) &&
            item.metadata?.lightestModels?.[model.path.toLowerCase()] !==
                model.vertices,
    )

module.exports = {
    seeThroughMaterials,
    MAX_VERTICES,
    MAX_ERROR,
    MODEL_CACHE_BYTES,
    LOW_DETAIL_SUFFIX,
    EDITOR_SUFFIX,
    makeEditorModel,
    modelSize,
    packageEditorModels,
    heavyModels,
    readObj,
    mergeCorners,
    simplifyToFit,
    lighten,
    writeObj,
}
