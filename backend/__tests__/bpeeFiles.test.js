// Saving and opening .bpee files with the real 7-Zip: a save that can't
// happen leaves the old .bpee as it was, and an empty .bpee says it's empty
// (not that its info.json is missing)

jest.mock("electron", () => ({
    app: {
        isPackaged: false,
        getPath: () => require("os").tmpdir(),
        getAppPath: () => process.cwd(),
    },
    dialog: {},
    BrowserWindow: { getAllWindows: () => [] },
}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawnSync } = require("child_process")
const { path7za } = require("7zip-bin")
const { savePackageAsBpee, extractPackage } = require("../packageManager")

describe(".bpee files", () => {
    let root

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-bpee-"))
    })

    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true })
    })

    /** A package folder with an info.json and an item */
    function packageFolder(name) {
        const dir = path.join(root, name)
        fs.mkdirSync(path.join(dir, "items/door"), { recursive: true })
        fs.writeFileSync(path.join(dir, "info.json"), '{"ID":"PKG"}')
        fs.writeFileSync(path.join(dir, "items/door/editoritems.json"), "{}")
        return dir
    }

    test("save and open again", async () => {
        const bpee = path.join(root, "out/Package.bpee")
        await savePackageAsBpee(packageFolder("pkg"), bpee)
        expect(fs.existsSync(`${bpee}.saving`)).toBe(false)

        const opened = path.join(root, "opened")
        await extractPackage(bpee, opened)
        expect(fs.readFileSync(path.join(opened, "info.json"), "utf8")).toBe(
            '{"ID":"PKG"}',
        )
        expect(
            fs.existsSync(path.join(opened, "items/door/editoritems.json")),
        ).toBe(true)
    })

    test("a save over an older one replaces it", async () => {
        const bpee = path.join(root, "Package.bpee")
        const dir = packageFolder("pkg")
        await savePackageAsBpee(dir, bpee)
        fs.writeFileSync(path.join(dir, "info.json"), '{"ID":"NEWER"}')
        await savePackageAsBpee(dir, bpee)

        const opened = path.join(root, "opened")
        await extractPackage(bpee, opened)
        expect(fs.readFileSync(path.join(opened, "info.json"), "utf8")).toBe(
            '{"ID":"NEWER"}',
        )
    })

    test("a package folder with nothing in it isn't saved over the .bpee", async () => {
        const bpee = path.join(root, "Package.bpee")
        await savePackageAsBpee(packageFolder("pkg"), bpee)
        const before = fs.readFileSync(bpee)

        const emptied = path.join(root, "emptied")
        fs.mkdirSync(emptied)
        await expect(savePackageAsBpee(emptied, bpee)).rejects.toThrow(
            "wasn't saved",
        )
        expect(fs.readFileSync(bpee).equals(before)).toBe(true)
        expect(fs.existsSync(`${bpee}.saving`)).toBe(false)
    })

    test("an empty zip says it's empty", async () => {
        // A zip with no files: 7-Zip makes one from an empty folder's "*"
        const emptyDir = path.join(root, "nothing")
        fs.mkdirSync(emptyDir)
        const bpee = path.join(root, "Empty.bpee")
        spawnSync(path7za, ["a", "-tzip", bpee, path.join(emptyDir, "*")])
        if (!fs.existsSync(bpee)) {
            // Some 7-Zip versions make no file: the end-of-archive record
            fs.writeFileSync(
                bpee,
                Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]),
            )
        }
        await expect(
            extractPackage(bpee, path.join(root, "opened")),
        ).rejects.toThrow("The file is empty or isn't a package")
    })

    test("a 0-byte file says it's empty", async () => {
        const bpee = path.join(root, "Zero.bpee")
        fs.writeFileSync(bpee, "")
        await expect(
            extractPackage(bpee, path.join(root, "opened")),
        ).rejects.toThrow("Restore Backup")
    })
})
