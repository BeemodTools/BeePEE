// Changing a package's ID, in info.json and where its files mention it

jest.mock("electron", () => ({ dialog: {}, app: { isPackaged: false } }))
let mockPackageDir = null
const mockPackages = []
jest.mock("../packageManager", () => ({
    packages: mockPackages,
    getCurrentPackageDir: () => mockPackageDir,
}))
jest.mock("../items/itemEditor", () => ({}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { packageIdProblem, changePackageId } = require("../utils/packageId")
const { register } = require("../handlers/packageHandlers")

const handlers = {}
register({ handle: (channel, fn) => (handlers[channel] = fn), on() {} }, null)

describe("a package's ID", () => {
    let dir

    const write = (file, content, encoding = "utf8") => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(
            path.join(dir, file),
            typeof content === "object" && !Buffer.isBuffer(content)
                ? JSON.stringify(content, null, 4)
                : content,
            encoding,
        )
    }
    const read = (file) => fs.readFileSync(path.join(dir, file), "utf8")
    const info = () => JSON.parse(read("info.json"))

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-package-id-"))
        mockPackageDir = dir
        mockPackages.length = 0
        write("info.json", { ID: "MY_PACK", Name: "Mine", Desc: "Café" })
    })

    afterEach(() => {
        jest.restoreAllMocks()
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("has to be one BEE2 and BeePM take", () => {
        expect(packageIdProblem("MY_PACK_2")).toBeNull()
        for (const id of ["", "my_pack", "MY PACK", "A:B", "<A>", "NAME"]) {
            expect(packageIdProblem(id)).toEqual(expect.any(String))
        }
        expect(packageIdProblem("A".repeat(129))).toEqual(expect.any(String))
    })

    test("is changed in the files that mention it", () => {
        write("info.json", {
            ID: "MY_PACK",
            Name: "[[my_pack]] Mine",
            Desc: "Café",
            TransToken: { ID: "BAD_ANGLE", Text: "No" },
            Style: { image: "MY_PACK:corr/1.jpg", icon: "my_pack:icon.png" },
        })
        write(
            "items/a/vbsp_config.cfg",
            '"Error" { "ID" "MY_PACK:BEEPEE_ERROR_A_B1" }\r\n"Error" "MY_PACK:BAD_ANGLE"\r\n',
        )
        // A raw block's text, in JSON
        write("items/a/meta.json", {
            vbsp_blocks: [{ raw: '"Error" "MY_PACK:BAD_ANGLE"' }],
        })
        changePackageId(dir, "NEW_PACK")
        expect(info()).toEqual({
            ID: "NEW_PACK",
            Name: "[[NEW_PACK]] Mine",
            Desc: "Café",
            TransToken: { ID: "BAD_ANGLE", Text: "No" },
            Style: { image: "NEW_PACK:corr/1.jpg", icon: "NEW_PACK:icon.png" },
        })
        expect(read("items/a/vbsp_config.cfg")).toBe(
            '"Error" { "ID" "NEW_PACK:BEEPEE_ERROR_A_B1" }\r\n"Error" "NEW_PACK:BAD_ANGLE"\r\n',
        )
        expect(JSON.parse(read("items/a/meta.json"))).toEqual({
            vbsp_blocks: [{ raw: '"Error" "NEW_PACK:BAD_ANGLE"' }],
        })
    })

    test("leaves alone what only looks like it", () => {
        // An item, a config group and templates with the same ID
        const cfg = [
            '"instance" "<MY_PACK:bee2_frame>"',
            '"ItemConfig" "MY_PACK:speed"',
            '"TemplateBrush" "MY_PACK:single"',
            '"TemplateBrush" "MY_PACK_BIG:BAD_ANGLE"',
            '"instance" "instances/bee2/my_pack/a.vmf"',
            '"// MY_PACK: what it does."',
        ].join("\n")
        write("items/a/vbsp_config.cfg", cfg)
        const meta = { vbsp_blocks: [{ raw: cfg }] }
        write("items/a/meta.json", meta)
        write("items/a/properties.json", {
            Icon: { 0: "MY_PACK/a.png" },
            Description: "MY_PACK: a nice one.",
        })
        const before = read("items/a/properties.json")
        write("info.json", {
            ID: "MY_PACK",
            Item: { ID: "MY_PACK", Version: { Styles: { A: "my_pack" } } },
        })
        changePackageId(dir, "NEW_PACK")
        expect(read("items/a/vbsp_config.cfg")).toBe(cfg)
        expect(JSON.parse(read("items/a/meta.json"))).toEqual(meta)
        expect(read("items/a/properties.json")).toBe(before)
        expect(info()).toEqual({
            ID: "NEW_PACK",
            Item: { ID: "MY_PACK", Version: { Styles: { A: "my_pack" } } },
        })
    })

    test("keeps the rest of a file's bytes", () => {
        // "é" in Windows-1252 isn't UTF-8
        const bytes = (id) =>
            Buffer.concat([
                Buffer.from([0xe9]),
                Buffer.from(` "${id}:BEEPEE_ERROR_X"`),
            ])
        write("items/a/vbsp_config.cfg", bytes("MY_PACK"))
        changePackageId(dir, "NEW")
        expect(
            fs
                .readFileSync(path.join(dir, "items/a/vbsp_config.cfg"))
                .equals(bytes("NEW")),
        ).toBe(true)
    })

    test("stays when a file can't be written", () => {
        write("items/a/vbsp_config.cfg", '"MY_PACK:BEEPEE_ERROR_X"')
        const infoBefore = read("info.json")
        const writeFileSync = fs.writeFileSync
        let fail = true
        jest.spyOn(fs, "writeFileSync").mockImplementation((file, ...rest) => {
            if (fail && String(file).endsWith("info.json")) {
                fail = false
                throw new Error("EBUSY")
            }
            return writeFileSync(file, ...rest)
        })
        expect(() => changePackageId(dir, "NEW")).toThrow("EBUSY")
        expect(read("info.json")).toBe(infoBefore)
        expect(read("items/a/vbsp_config.cfg")).toBe('"MY_PACK:BEEPEE_ERROR_X"')
    })

    test("is changed in Package Information, with the other fields", async () => {
        write("items/a/meta.json", { raw: '"MY_PACK:BEEPEE_ERROR_X"' })
        const meta = path.join(dir, "items", "a", "meta.json")
        const item = {
            paths: { meta },
            metadata: JSON.parse(read("items/a/meta.json")),
            loadMetadata: () => JSON.parse(fs.readFileSync(meta, "utf8")),
        }
        mockPackages.push({ items: [item] })

        expect(
            await handlers["update-package-info"](null, {
                id: "NEW",
                name: "Renamed",
            }),
        ).toEqual({ success: true })
        expect(info()).toEqual({ ID: "NEW", Name: "Renamed", Desc: "Café" })
        expect((await handlers["get-package-info"]()).info.id).toBe("NEW")
        // The loaded item doesn't write the old one back
        expect(item.metadata.raw).toBe('"NEW:BEEPEE_ERROR_X"')

        // Nothing's written with a wrong one, and it stays without one
        expect(
            await handlers["update-package-info"](null, {
                id: "not an id",
                name: "Again",
            }),
        ).toMatchObject({ success: false })
        expect(info().Name).toBe("Renamed")
        await handlers["update-package-info"](null, { name: "Again" })
        expect(info()).toMatchObject({ ID: "NEW", Name: "Again" })
    })

    test("that older packages have can stay", async () => {
        write("info.json", { ID: "DeCosta", Name: "Decoration Station" })
        expect(
            await handlers["update-package-info"](null, {
                id: "DeCosta",
                name: "Decorations",
            }),
        ).toEqual({ success: true })
        expect(info()).toEqual({ ID: "DeCosta", Name: "Decorations" })
    })
})
