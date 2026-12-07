jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: {},
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { withMadeModels, register } = require("../handlers/modelHandlers")
const { packages } = require("../packageManager")

const copy = (value) => JSON.parse(JSON.stringify(value))

describe("saving the models Make Model made", () => {
    let dir
    const handlers = {}
    const write = (file) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), file)
    }
    const has = (file) => fs.existsSync(path.join(dir, file))

    beforeAll(() => {
        register({
            handle: (channel, handler) => (handlers[channel] = handler),
        })
    })

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-staged-"))
        packages.push({ items: [{ id: "trophy", packagePath: dir }] })
    })

    afterEach(() => {
        packages.length = 0
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("copies them without the VTX files Portal 2 doesn't load, and removes older ones", async () => {
        const staged = ".bpee/models/props_map_editor/bpee/trophy/trophy"
        const saved = "resources/models/props_map_editor/bpee/trophy/trophy"
        for (const ext of [".mdl", ".vvd", ".dx90.vtx", ".sw.vtx"]) {
            write(`${staged}${ext}`)
        }
        // Made by an older BeePEE
        write(`${saved}.dx80.vtx`)
        write(`${saved}.sw.vtx`)

        const result = await handlers["copy-staged-model-files"](null, {
            itemId: "trophy",
        })
        expect(result).toMatchObject({ success: true, copied: true })
        expect(
            [".mdl", ".vvd", ".dx90.vtx"].every((ext) => has(saved + ext)),
        ).toBe(true)
        expect(has(`${saved}.dx80.vtx`)).toBe(false)
        expect(has(`${saved}.sw.vtx`)).toBe(false)
        expect(has(".bpee/models")).toBe(false)
    })
})

describe("applying the models Make Model made", () => {
    test("keeps what was saved since, and takes the SubTypes it made", () => {
        // As Make Model staged it: the file then, with a model per cube type
        const made = {
            Item: {
                Type: "ITEM_TROPHY",
                Editor: {
                    SubTypeProperty: "CubeType",
                    SubType: [
                        {
                            Name: "Trophy",
                            Model: { ModelName: "bpee/trophy_0.mdl" },
                            Palette: { Image: "old.png" },
                        },
                        {
                            Name: "Trophy",
                            Model: { ModelName: "bpee/trophy_1.mdl" },
                        },
                    ],
                    MovementHandle: "HANDLE_4_DIRECTIONS",
                },
                Properties: { CubeType: { DefaultValue: 0, Index: 2 } },
                Exporting: {
                    Instances: { 0: { Name: "instances/trophy.vmf" } },
                },
            },
        }
        // The file when the made models are applied (last in the save):
        // renamed, a variable and an instance added, and the SubTypes made
        // one by saving the variables
        const now = {
            Item: {
                Type: "ITEM_TROPHY",
                Editor: {
                    SubType: {
                        Name: "Big Trophy",
                        Model: { ModelName: "bpee/trophy_0.mdl" },
                        Palette: { Image: "new.png" },
                    },
                    MovementHandle: "HANDLE_NONE",
                },
                Properties: {
                    CubeType: { DefaultValue: 0, Index: 2 },
                    StartEnabled: { DefaultValue: 1, Index: 3 },
                },
                Exporting: {
                    Instances: {
                        0: { Name: "instances/trophy.vmf" },
                        1: { Name: "instances/base.vmf" },
                    },
                },
            },
        }

        const result = withMadeModels(copy(now), made)
        expect(result.Item.Properties).toEqual(now.Item.Properties)
        expect(result.Item.Exporting).toEqual(now.Item.Exporting)
        expect(result.Item.Editor).toEqual({
            SubTypeProperty: "CubeType",
            SubType: [
                {
                    Name: "Big Trophy",
                    Model: { ModelName: "bpee/trophy_0.mdl" },
                    Palette: { Image: "new.png" },
                },
                {
                    Name: "Big Trophy",
                    Model: { ModelName: "bpee/trophy_1.mdl" },
                },
            ],
            MovementHandle: "HANDLE_NONE",
        })
        // The property that picks the SubType comes first, as BeePEE writes it
        expect(Object.keys(result.Item.Editor)).toEqual([
            "SubTypeProperty",
            "SubType",
            "MovementHandle",
        ])
    })

    test("a model for the first instance only changes the model", () => {
        const made = {
            Item: {
                Editor: {
                    SubType: [
                        {
                            Name: "Trophy",
                            Model: { ModelName: "bpee/trophy.mdl" },
                        },
                    ],
                },
            },
        }
        const now = {
            Item: {
                Editor: {
                    SubType: {
                        Name: "Trophy",
                        Model: { ModelName: "old.mdl" },
                    },
                },
                Properties: { StartEnabled: { DefaultValue: 1, Index: 2 } },
            },
        }
        const result = withMadeModels(copy(now), made)
        expect(result.Item.Editor).toEqual({
            SubType: [
                { Name: "Trophy", Model: { ModelName: "bpee/trophy.mdl" } },
            ],
        })
        expect(result.Item.Properties).toEqual(now.Item.Properties)
    })
})
