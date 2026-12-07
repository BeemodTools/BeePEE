jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: {},
    ipcMain: { handle() {}, on() {} },
}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { execFileSync } = require("child_process")
const { path7za } = require("7zip-bin")
const {
    exportPackageAsBeePack,
    packages,
    setMainWindow,
} = require("../packageManager")

describe("an exported package", () => {
    let dir

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-export-"))
    })

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("leaves out Hammer's backups of the VMFs saved in it", async () => {
        const packageDir = path.join(dir, "package")
        const instances = path.join(packageDir, "resources", "instances", "x")
        fs.mkdirSync(instances, { recursive: true })
        fs.writeFileSync(path.join(packageDir, "info.json"), '{ "ID": "X" }')
        fs.writeFileSync(path.join(instances, "a.vmf"), "world {}")
        fs.writeFileSync(path.join(instances, "a.vmx"), "world {}")
        fs.writeFileSync(path.join(instances, "B.VMX"), "world {}")

        const output = path.join(dir, "x.bee_pack")
        await exportPackageAsBeePack(packageDir, output)

        const listing = execFileSync(path7za, ["l", "-ba", output], {
            encoding: "utf8",
        })
        expect(listing).toMatch(/a\.vmf/)
        expect(listing).not.toMatch(/\.vmx/i)
    })

    test("tells the main window, with the items whose models are too detailed", async () => {
        const packageDir = path.join(dir, "package")
        const write = (file, content) => {
            fs.mkdirSync(path.dirname(path.join(packageDir, file)), {
                recursive: true,
            })
            fs.writeFileSync(path.join(packageDir, file), content)
        }
        write("info.json", '{ "ID": "X" }')
        const items = [
            ["small", 500],
            ["Big", 12000],
            ["bigger", 30000],
        ].map(([folder, vertices]) => {
            const model = `resources/models/props_map_editor/${folder}`
            const vvd = Buffer.alloc(64)
            vvd.write("IDSV", 0)
            vvd.writeInt32LE(vertices, 16)
            write(`${model}.mdl`, Buffer.alloc(8))
            write(`${model}.vvd`, vvd)
            write(
                `items/${folder}/editoritems.json`,
                JSON.stringify({
                    Item: {
                        Editor: {
                            SubType: {
                                Name: folder,
                                Model: { ModelName: `${folder}.mdl` },
                            },
                        },
                    },
                }),
            )
            return {
                id: folder.toUpperCase(),
                name: folder,
                icon: null,
                itemFolder: folder.toLowerCase(),
            }
        })
        const send = jest.fn()
        setMainWindow({ isDestroyed: () => false, webContents: { send } })
        packages.push({ name: "x", items })
        const output = path.join(dir, "x.bee_pack")
        try {
            await exportPackageAsBeePack(packageDir, output)
        } finally {
            packages.length = 0
            setMainWindow(null)
        }

        const sent = send.mock.calls.filter(
            ([name]) => name === "package-exported",
        )
        expect(sent).toHaveLength(1)
        expect(sent[0][1]).toMatchObject({
            file: output,
            cap: 10000,
            heavy: [
                { id: "BIGGER", name: "bigger", vertices: 30000 },
                { id: "BIG", name: "Big", vertices: 12000 },
            ],
        })
    })
})
