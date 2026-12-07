/**
 * Changing a package's ID (info.json's ID), with what the package's own files
 * say it in. BEE2 reads it, ignoring case, in:
 * - "ID:path/to/file.png", a file in the package
 * - "ID:TOKEN", one of its TransTokens (VBSP configs' Error results)
 * - "[[ID]] text", its translations
 * Anything else that looks like it isn't it: items, config groups and
 * templates often have the package's ID too, or one that starts with it.
 */

const fs = require("fs")
const path = require("path")

/** What BEE2 and BeePM both take (src/utils/packageId.js has the same check) */
const ID = /^[A-Z0-9_]{1,128}$/
/** BEE2 doesn't load a package with one of these */
const PROHIBITED = ["ID", "NAME", "TYPE", "VERSION"]

/** The files that can mention the ID */
const TEXT_FILE = /\.(json|cfg|txt)$/i

/** What's wrong with an ID to change a package's to, or null */
function packageIdProblem(id) {
    if (!id) return "The package needs an ID"
    if (!ID.test(id)) {
        return "A package ID can only have capital letters, numbers and _ (up to 128)"
    }
    if (PROHIBITED.includes(id)) return `BEE2 doesn't allow the ID ${id}`
    return null
}

/** The key of an object, whatever its case */
const keyOf = (object, name) =>
    Object.keys(object).find((key) => key.toLowerCase() === name)

/** A package's ID, from its parsed info.json ("" when it has none) */
const packageIdOf = (info) => String(info[keyOf(info, "id")] ?? "")

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** The text with the mentions of a package's ID changed */
function withNewId(text, oldId, newId, tokens) {
    const old = escaped(oldId)
    const token = ["BEEPEE_ERROR_\\w+", ...tokens.map(escaped)].join("|")
    const mentions = [
        // "ID:TOKEN"
        `(?<![\\w<:])${old}(?=:(?:${token})(?!\\w))`,
        // "ID:path/file" or "ID:file.png"
        `(?<=")${old}(?=:(?=\\S)(?:[^"\\r\\n]*/|[^"\\r\\n]*\\.\\w{2,4}\\\\?"))`,
        // [[ID]]
        `(?<=\\[\\[)${old}(?=\\]\\])`,
    ]
    return text.replace(new RegExp(mentions.join("|"), "gi"), () => newId)
}

/** All the files in a folder that can mention the ID */
function textFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(dir, entry.name)
        if (entry.isDirectory()) return textFiles(file)
        return entry.isFile() && TEXT_FILE.test(entry.name) ? [file] : []
    })
}

/**
 * Change a package's ID: in its info.json, and where its files mention it.
 * The package's folder and its icons' folder keep their names.
 * @param {string} packageDir - The package's folder
 * @param {string} newId
 * @returns {string[]} the files changed
 * @throws {Error} when the ID can't be used, or a file can't be written (then
 *   they're all as they were)
 */
function changePackageId(packageDir, newId) {
    const problem = packageIdProblem(newId)
    if (problem) throw new Error(problem)

    const infoPath = path.join(packageDir, "info.json")
    const info = JSON.parse(fs.readFileSync(infoPath, "utf8"))
    const oldId = packageIdOf(info)
    if (oldId === newId) return []
    const tokens = [info[keyOf(info, "transtoken")] ?? []]
        .flat()
        .map((token) => String(token?.[keyOf(token ?? {}, "id")] ?? ""))
        .filter(Boolean)

    const changes = []
    for (const file of oldId ? textFiles(packageDir) : []) {
        if (file === infoPath) continue
        // latin1 keeps every byte, whatever the file's encoding is
        const before = fs.readFileSync(file, "latin1")
        const after = withNewId(before, oldId, newId, tokens)
        if (after !== before) changes.push({ file, before, after })
    }
    const infoBefore = fs.readFileSync(infoPath, "utf8")
    const newInfo = JSON.parse(
        oldId ? withNewId(infoBefore, oldId, newId, tokens) : infoBefore,
    )
    newInfo[keyOf(newInfo, "id") ?? "ID"] = newId
    changes.push({
        file: infoPath,
        before: Buffer.from(infoBefore, "utf8").toString("latin1"),
        after: Buffer.from(JSON.stringify(newInfo, null, 2)).toString("latin1"),
    })

    const written = []
    try {
        for (const change of changes) {
            written.push(change)
            fs.writeFileSync(change.file, change.after, "latin1")
        }
    } catch (error) {
        for (const { file, before } of written) {
            try {
                fs.writeFileSync(file, before, "latin1")
            } catch (restoreError) {
                console.error(`Failed to put ${file} back:`, restoreError)
            }
        }
        throw error
    }
    return changes.map(({ file }) => file)
}

module.exports = { packageIdProblem, packageIdOf, changePackageId }
