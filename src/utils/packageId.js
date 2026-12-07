/**
 * A package's ID, for the Package Information window. The check is
 * backend/utils/packageId.js's, which checks it again when it's changed.
 */

const ID = /^[A-Z0-9_]{1,128}$/
/** BEE2 doesn't load a package with one of these */
const PROHIBITED = ["ID", "NAME", "TYPE", "VERSION"]

/** What's typed, as an ID: "My package" -> "MY_PACKAGE" */
export const typedPackageId = (text) =>
    text
        .toUpperCase()
        .replace(/[\s-]+/g, "_")
        .replace(/[^A-Z0-9_]/g, "")

/** What's wrong with an ID to change a package's to, or null */
export function packageIdProblem(id) {
    if (!id) return "Needs an ID"
    if (!ID.test(id)) return "Capital letters, numbers and _ only"
    return PROHIBITED.includes(id) ? "BEE2 doesn't allow this ID" : null
}
