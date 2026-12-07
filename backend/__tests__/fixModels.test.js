// The export toast's Fix: an item's editor models made lighter, and undone
jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: {},
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
}))
const mockSlim = jest.fn()
jest.mock("../utils/slimModel", () => {
    class CantSlim extends Error {}
    return { CantSlim, slimModel: (...args) => mockSlim(...args) }
})
let mockModels = []
jest.mock("../utils/editorModel", () => ({
    ...jest.requireActual("../utils/editorModel"),
    packageEditorModels: () => ({ models: mockModels }),
}))

const path = require("path")
const { packages } = require("../packageManager")
const { CantSlim } = require("../utils/slimModel")
const { heavyModels } = require("../utils/editorModel")
const { register } = require("../handlers/fixModelHandlers")

const handlers = {}
register({ handle: (channel, fn) => (handlers[channel] = fn) })
const fix = (itemId) => handlers["fix-item-model"](null, { itemId })
const undo = (itemId) => handlers["undo-fix-item-model"](null, { itemId })

describe("fixing models that are too detailed", () => {
    let items
    const model = (file, vertices, ...folders) => ({
        path: file,
        vertices,
        folders,
        items: folders,
    })

    beforeEach(() => {
        mockSlim.mockReset()
        items = ["a", "b"].map((id) => ({
            id,
            name: id,
            itemFolder: id,
            packagePath: path.resolve("pkg"),
            metadata: { created: "then" },
            getMetadata() {
                return this.metadata
            },
            updateMetadata(updates) {
                this.metadata = { ...this.metadata, ...updates }
            },
        }))
        packages.push({ items })
    })

    afterEach(() => {
        packages.length = 0
    })

    test("makes the item's models lighter, and can undo it", async () => {
        mockModels = [
            model("bpee/x/x_0.mdl", 40000, "a"),
            model("bpee/x/x_1.mdl", 500, "a"),
            model("bpee/y/y.mdl", 50000, "b"),
        ]
        const restore = jest.fn()
        mockSlim.mockResolvedValue({ before: 40000, after: 9900, restore })
        expect(await fix("a")).toEqual({
            success: true,
            vertices: 9900,
            changed: true,
            animated: false,
        })
        expect(mockSlim.mock.calls.map(([file]) => file)).toEqual([
            path.resolve(
                "pkg/resources/models/props_map_editor/bpee/x/x_0.mdl",
            ),
        ])
        expect(items[0].metadata).toEqual({ created: "then" })

        expect(await undo("a")).toEqual({ success: true })
        expect(restore).toHaveBeenCalledTimes(1)
        await undo("a")
        expect(restore).toHaveBeenCalledTimes(1)
    })

    test("is done with a model that can't get under the cap, for all its items", async () => {
        mockModels = [model("bpee/X.mdl", 90000, "a", "b")]
        mockSlim.mockResolvedValue({
            before: 90000,
            after: 14000,
            restore() {},
        })
        expect(await fix("a")).toMatchObject({ vertices: 14000, changed: true })

        mockModels = [model("bpee/X.mdl", 14000, "a", "b")]
        for (const item of items)
            expect(heavyModels(mockModels, item)).toEqual([])
        // Made again since
        const again = [model("bpee/X.mdl", 20000, "a", "b")]
        expect(heavyModels(again, items[0])).toEqual(again)
    })

    test("leaves a model of a kind that can't be made lighter as it is", async () => {
        mockModels = [model("bpee/x.mdl", 12000, "a")]
        mockSlim.mockRejectedValue(new CantSlim("Uses another model"))
        expect(await fix("a")).toEqual({
            success: true,
            vertices: 12000,
            changed: false,
            animated: true,
        })
        expect(heavyModels(mockModels, items[0])).toEqual([])
        expect(mockSlim).toHaveBeenCalledTimes(1)
    })

    test("tries again when it fails once", async () => {
        mockModels = [model("bpee/x.mdl", 40000, "a")]
        mockSlim
            .mockRejectedValueOnce(new Error("No QC"))
            .mockResolvedValueOnce({ before: 40000, after: 9000, restore() {} })
        expect(await fix("a")).toMatchObject({ success: true, vertices: 9000 })
    })

    test("changes all of an item's models or none", async () => {
        mockModels = [
            model("bpee/x_0.mdl", 40000, "a"),
            model("bpee/x_1.mdl", 40000, "a"),
        ]
        const restore = jest.fn()
        mockSlim
            .mockResolvedValueOnce({ before: 40000, after: 9000, restore })
            .mockRejectedValue(new Error("studiomdl couldn't"))
        expect(await fix("a")).toEqual({
            success: false,
            error: "studiomdl couldn't",
        })
        expect(restore).toHaveBeenCalledTimes(1)
    })

    test("only touches the package's own files", async () => {
        mockModels = [model("../../../../other/x.mdl", 40000, "a")]
        expect(await fix("a")).toMatchObject({ success: false })
        expect(mockSlim).not.toHaveBeenCalled()
    })
})
