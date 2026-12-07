/**
 * Makes a package's editor model lighter, in place: the compiled model is
 * taken apart (Crowbar), made an editor model the way Make Model makes one
 * (see editorModel.js), and compiled again (studiomdl) under the same name,
 * with the same materials. It's for models that were made before BeePEE made
 * them light, so nothing else of the item changes.
 */

const fs = require("fs")
const os = require("os")
const path = require("path")
const { execFile } = require("child_process")
const { promisify } = require("util")
const {
    MAX_VERTICES,
    lighten,
    mergeCorners,
    modelSize,
} = require("./editorModel")
const { parseQc, parseSmd, decompile } = require("./vmfConverter/models")
const { isTruthyParam, parseVmt } = require("./vmfConverter/textures")

const execFileAsync = promisify(execFile)

const TOOL_TIMEOUT_MS = 120000

/** studiomdl only needs a game folder to write in: not Portal 2's */
const GAME_INFO = `"GameInfo"
{
    game "BeePEE"
    FileSystem
    {
        SteamAppId 620
        SearchPaths
        {
            Game |gameinfo_path|.
        }
    }
}
`

/** A model's files */
const MODEL_FILES = [
    ".mdl",
    ".vvd",
    ".dx90.vtx",
    ".dx80.vtx",
    ".sw.vtx",
    ".vtx",
    ".phy",
    ".ani",
]
/** The ones Portal 2 loads (see mdlConverter.js) */
const LOADED_FILES = [".mdl", ".vvd", ".dx90.vtx", ".phy"]

/** Why a model can't be made lighter, for the user */
class CantSlim extends Error {}

/** Throws when taking the model apart would lose something of it */
function checkSupported(mdl) {
    if (mdl.toString("latin1", 0, 4) !== "IDST") {
        throw new CantSlim("Isn't a model")
    }
    if (mdl.readInt32LE(260) > 0) throw new CantSlim("Has a moving face")
    if (mdl.readInt32LE(336) > 0) throw new CantSlim("Uses another model")
    if (mdl.readInt32LE(352) > 0) throw new CantSlim("Has an .ani file")
}

/** Whether a model moves */
const isAnimated = (mdl) => mdl.readInt32LE(156) > 1 || mdl.readInt32LE(188) > 1

/** The names of a list's entries in an MDL */
function namesOf(mdl, countAt, entrySize, nameAt) {
    const list = mdl.readInt32LE(countAt + 4)
    return Array.from({ length: mdl.readInt32LE(countAt) }, (_, i) => {
        const entry = list + i * entrySize
        return textAt(mdl, entry + mdl.readInt32LE(entry + nameAt))
    })
}

/** How a model moves and what it's made of, to see that it stayed the same */
const anatomy = (mdl) =>
    JSON.stringify({
        bones: namesOf(mdl, 156, 216, 0).sort(),
        sequences: namesOf(mdl, 188, 212, 4),
        bodyParts: mdl.readInt32LE(232),
        attachments: mdl.readInt32LE(240),
        skins: mdl.readInt32LE(224),
    }).toLowerCase()

/** The text at an offset, up to its null */
const textAt = (buffer, offset) =>
    buffer.toString("latin1", offset, buffer.indexOf(0, offset))

/**
 * A compiled model's materials
 * @returns {{names: string[], folders: string[]}} folders: where the game
 *   looks for them ($cdmaterials)
 */
function readMaterials(mdl) {
    const names = []
    const textures = mdl.readInt32LE(208)
    for (let i = 0; i < mdl.readInt32LE(204); i++) {
        const texture = textures + i * 64
        names.push(textAt(mdl, texture + mdl.readInt32LE(texture)))
    }
    const folders = []
    const folderOffsets = mdl.readInt32LE(216)
    for (let i = 0; i < mdl.readInt32LE(212); i++) {
        folders.push(textAt(mdl, mdl.readInt32LE(folderOffsets + i * 4)))
    }
    return { names, folders }
}

/** A material's name to compare: without its folder */
const materialName = (name) =>
    name.replace(/\\/g, "/").split("/").pop().toLowerCase()

/**
 * A QC with the model's own materials: Crowbar moves the folder a material's
 * name has to $cdmaterials, and studiomdl drops the one it has in an SMD
 */
const withMaterials = (qc, { names, folders }) =>
    [
        qc.replace(/^[ \t]*\$(cdmaterials|renamematerial)\b.*$/gim, ""),
        ...folders.map((folder) => `$cdmaterials "${folder}"`),
        ...names
            .filter((name) => /[\\/]/.test(name))
            .map((name) => `$renamematerial "${materialName(name)}" "${name}"`),
        "",
    ].join("\n")

/** Whether a model still finds its materials where it did */
function sameMaterials(before, after) {
    const key = (text) => text.replace(/\\/g, "/").toLowerCase()
    const names = new Set(before.names.map(key))
    return (
        after.names.every((name) => names.has(key(name))) &&
        after.folders.map(key).join("|") === before.folders.map(key).join("|")
    )
}

/** A QC without its lower-detail versions: studiomdl keeps their vertices too */
const withoutLods = (qc) =>
    qc.replace(/^[ \t]*\$(shadow)?lod\b[^{]*\{[^}]*\}/gim, "")

/**
 * Whether what's behind a material of a package's model may show through it
 * @param {string} mdlPath
 * @param {string[]} folders - $cdmaterials
 */
function isSeeThrough(mdlPath, folders, name) {
    const [, resources] =
        mdlPath.replace(/\\/g, "/").match(/^(.*)\/models\//i) ?? []
    const vmtPath = folders
        .map((folder) =>
            path.join(resources ?? "", "materials", folder, `${name}.vmt`),
        )
        .find((file) => resources && fs.existsSync(file))
    // Not one of the package's, so who knows
    if (!vmtPath) return true
    try {
        const { shader, params, include } = parseVmt(
            fs.readFileSync(vmtPath, "utf8"),
        )
        const known = include
            ? /item_lighting_common\.vmt$/i.test(include)
            : /^(vertexlit|unlit)generic$/i.test(shader)
        return (
            !known ||
            SEE_THROUGH_PARAMS.some((param) => isTruthyParam(params.get(param)))
        )
    } catch {
        return true
    }
}

/** What makes a VMT's material see-through, or drawn on its back too */
const SEE_THROUGH_PARAMS = [
    "translucent",
    "alphatest",
    "additive",
    "vertexalpha",
    "nocull",
]

/** An SMD with other triangles */
function writeSmd(text, triangles) {
    const start = text.search(/^triangles\s*$/m)
    const lines = ["triangles"]
    const number = (value) => value.toFixed(6)
    for (const { material, verts } of triangles) {
        lines.push(material)
        for (const { position, normal, uv, bones } of verts) {
            const [bone, ...links] = bones.split(" ")
            const values = [...position, ...normal, ...uv].map(number)
            lines.push(`  ${[bone, ...values, ...links].join(" ")}`)
        }
    }
    lines.push("end", "")
    return text.slice(0, start) + lines.join("\n")
}

/** The bones that move an SMD's vertex, as they're written after its UV */
const bonesOf = ({ bone, links }) =>
    links.length > 0
        ? [bone, links.length, ...links.flat()].join(" ")
        : String(bone)

/**
 * The triangles of a model's SMDs, with as few vertices as fit
 * @param {{triangles: Object[]}[]} smds - parseSmd's
 * @param {Object} options - lighten's; isSeeThrough gets a material's name
 * @returns {Promise<Object[][]>} each SMD's triangles, for writeSmd
 */
async function simplifySmds(smds, options) {
    const obj = { positions: [], uvs: [], normals: [], bones: [], faces: [] }
    // The SMD and material of each "material"
    const parts = new Map()
    smds.forEach((smd, index) => {
        for (const { material, verts } of smd.triangles) {
            const key = `${index}|${material}`
            parts.set(key, { index, material })
            const corners = verts.map((vert) => {
                const corner = obj.positions.length
                obj.positions.push(vert.pos)
                obj.uvs.push(vert.uv.map(Number))
                obj.normals.push(vert.normal)
                obj.bones.push(bonesOf(vert))
                return [corner, corner, corner]
            })
            obj.faces.push({ material: key, corners })
        }
    })
    const mesh = await lighten(mergeCorners(obj), {
        ...options,
        isSeeThrough: (key) => options.isSeeThrough(parts.get(key).material),
    })

    const result = smds.map(() => [])
    for (let i = 0; i < mesh.triangles.length; i += 3) {
        const corners = mesh.triangles.slice(i, i + 3)
        const part = parts.get(mesh.materials[mesh.material[corners[0]]])
        result[part.index].push({
            material: part.material,
            verts: corners.map((vertex) => ({
                position: mesh.positions[vertex],
                normal: mesh.normals[vertex],
                uv: mesh.uvs[vertex],
                bones: mesh.bones[vertex],
            })),
        })
    }
    // studiomdl wants a triangle in each
    result.forEach((triangles, index) => {
        const [first] = smds[index].triangles
        if (triangles.length > 0 || !first) return
        triangles.push({
            material: first.material,
            verts: first.verts.map((vert) => ({
                position: vert.pos,
                normal: vert.normal,
                uv: vert.uv.map(Number),
                bones: bonesOf(vert),
            })),
        })
    })
    return result
}

async function runStudiomdl(studiomdlPath, gameDir, qcPath) {
    try {
        await execFileAsync(
            studiomdlPath,
            ["-game", gameDir, "-nop4", qcPath],
            {
                cwd: path.dirname(studiomdlPath),
                maxBuffer: 10 * 1024 * 1024,
                timeout: TOOL_TIMEOUT_MS,
                windowsHide: true,
            },
        )
    } catch (error) {
        // It prints its errors at the end of its output
        const output = String(error.stdout ?? "")
            .trim()
            .split(/\r?\n/)
            .slice(-12)
            .join("\n")
        if (output) console.error(`studiomdl's output ended with:\n${output}`)
        throw new Error(
            `studiomdl couldn't compile ${path.basename(qcPath, ".qc")}.mdl`,
        )
    }
}

/**
 * Put a model's new files in the place of its old ones, which come back if
 * one can't be written
 * @returns {() => void} puts the old ones back
 */
function replaceModel(fromBase, toBase) {
    const old = new Map()
    for (const ext of MODEL_FILES) {
        if (fs.existsSync(toBase + ext)) {
            old.set(ext, fs.readFileSync(toBase + ext))
        }
    }
    const restore = () => {
        for (const ext of MODEL_FILES) {
            if (old.has(ext)) fs.writeFileSync(toBase + ext, old.get(ext))
            else fs.rmSync(toBase + ext, { force: true })
        }
    }
    try {
        for (const ext of MODEL_FILES) {
            if (LOADED_FILES.includes(ext) && fs.existsSync(fromBase + ext)) {
                fs.copyFileSync(fromBase + ext, toBase + ext)
            } else {
                fs.rmSync(toBase + ext, { force: true })
            }
        }
    } catch (error) {
        restore()
        throw error
    }
    return restore
}

/**
 * Make a model lighter, in place. It's left as it was when that doesn't help.
 * @param {string} mdlPath - The package's MDL
 * @param {{crowbarPath: string, studiomdlPath: string, maxVertices?: number}} options
 * @returns {Promise<{before: number, after: number, restore?: () => void}>}
 *   its vertices, and what puts it back when it was changed
 * @throws {CantSlim} when it has something that would be lost
 */
async function slimModel(mdlPath, options) {
    const maxVertices = options.maxVertices ?? MAX_VERTICES
    const before = modelSize(mdlPath)?.vertices
    if (before === undefined) throw new Error(`No model at ${mdlPath}`)
    if (before <= maxVertices) return { before, after: before }
    const mdl = fs.readFileSync(mdlPath)
    checkSupported(mdl)
    const materials = readMaterials(mdl)
    const seeThrough = new Map()
    const lightenOptions = {
        moves: isAnimated(mdl),
        isSeeThrough: (name) => {
            if (!seeThrough.has(name)) {
                seeThrough.set(
                    name,
                    isSeeThrough(mdlPath, materials.folders, name),
                )
            }
            return seeThrough.get(name)
        },
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-slim-"))
    try {
        const sourceBase = mdlPath.replace(/\.mdl$/i, "")
        const name = path.basename(sourceBase)
        const decompileDir = path.join(tempDir, "source")
        fs.mkdirSync(decompileDir)
        for (const ext of MODEL_FILES) {
            if (fs.existsSync(sourceBase + ext)) {
                fs.copyFileSync(
                    sourceBase + ext,
                    path.join(decompileDir, name + ext),
                )
            }
        }
        const qcPath = await decompile(
            options.crowbarPath,
            path.join(decompileDir, `${name}.mdl`),
            decompileDir,
        )
        const qcText = withMaterials(
            withoutLods(fs.readFileSync(qcPath, "utf8")),
            materials,
        )
        const qc = parseQc(qcText)
        const files = [
            ...new Set(qc.bodies.flatMap((body) => body.options)),
        ].filter(Boolean)
        const texts = files.map((file) =>
            fs.readFileSync(path.join(path.dirname(qcPath), file), "utf8"),
        )
        const smds = texts.map((text) => parseSmd(text))
        for (const smd of smds) {
            for (const triangle of smd.triangles) {
                triangle.material = materialName(triangle.material)
            }
        }

        // The same files compiled again go in a game folder of its own
        const gameDir = path.join(tempDir, "game")
        fs.mkdirSync(gameDir)
        fs.writeFileSync(path.join(gameDir, "gameinfo.txt"), GAME_INFO)
        fs.writeFileSync(
            qcPath,
            qcText.replace(
                /^([ \t]*\$modelname\s+).*$/im,
                (_, command) => `${command}"${compiledName(qc, name)}"`,
            ),
        )
        const compiledBase = path.join(
            gameDir,
            "models",
            compiledName(qc, name).replace(/\.mdl$/i, ""),
        )

        const compile = async (limit) => {
            const simplified = await simplifySmds(smds, {
                ...lightenOptions,
                maxVertices: limit,
            })
            simplified.forEach((triangles, index) => {
                fs.writeFileSync(
                    path.join(path.dirname(qcPath), files[index]),
                    writeSmd(texts[index], triangles),
                )
            })
            await runStudiomdl(options.studiomdlPath, gameDir, qcPath)
            const size = modelSize(`${compiledBase}.mdl`)
            if (!size || !fs.existsSync(`${compiledBase}.dx90.vtx`)) {
                throw new Error(`studiomdl made no ${name}.mdl`)
            }
            return size.vertices
        }
        let after = await compile(maxVertices)
        // studiomdl splits a few vertices, which can take it over again
        if (after > maxVertices && after < maxVertices * 1.1) {
            after = await compile(Math.floor((maxVertices ** 2 / after) * 0.99))
        }
        const compiled = fs.readFileSync(`${compiledBase}.mdl`)
        if (!sameMaterials(materials, readMaterials(compiled))) {
            throw new Error(`${name}.mdl would lose its materials`)
        }
        if (anatomy(mdl) !== anatomy(compiled)) {
            throw new CantSlim("Would change how it moves")
        }
        if (after >= before) return { before, after: before }
        return {
            before,
            after,
            restore: replaceModel(compiledBase, sourceBase),
        }
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true })
    }
}

/** The name a model is compiled under: the one it had */
function compiledName(qc, name) {
    const own = String(qc.modelName ?? "").replace(/\\/g, "/")
    return own && !own.split("/").includes("..") && !path.isAbsolute(own)
        ? own
        : `${name}.mdl`
}

module.exports = { slimModel, CantSlim }
