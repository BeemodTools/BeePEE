// The item editor is a window of its own, so it stays open after the main
// window's closed. Saving from it then mustn't fail on the destroyed main
// window ("Object has been destroyed"), or add an instance twice when the
// failed save's retried.

let mockFocused = null
jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: { showErrorBox: jest.fn() },
    BrowserWindow: {
        getAllWindows: () => [],
        getFocusedWindow: () => mockFocused,
    },
}))
jest.mock("../packageManager", () => ({ packages: [] }))
jest.mock("../items/itemEditor", () => ({ sendItemUpdateToEditor() {} }))
jest.mock("../utils/autopacker", () => ({
    autopackInstance: async () => ({ success: true }),
}))
jest.mock("../data", () => ({}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { dialog } = require("electron")
const { packages } = require("../packageManager")
const { register } = require("../handlers/instanceHandlers")
const { sendTo, dialogParent } = require("../utils/windowSafe")
const { WindowTitleManager } = require("../windowTitleManager")

/** A window as Electron leaves it once it's closed */
const closedWindow = () => ({
    isDestroyed: () => true,
    setTitle() {
        throw new TypeError("Object has been destroyed")
    },
    get webContents() {
        throw new TypeError("Object has been destroyed")
    },
})

/** An open window */
const openWindow = () => ({
    isDestroyed: () => false,
    webContents: { isDestroyed: () => false, send: jest.fn() },
})

describe("with the main window closed", () => {
    let dir

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-closed-main-"))
        dialog.showErrorBox.mockClear()
    })

    afterEach(() => {
        packages.length = 0
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("saving an added instance adds it once, without an error", async () => {
        const handlers = {}
        register(
            { handle: (channel, handler) => (handlers[channel] = handler) },
            closedWindow(),
        )
        const source = path.join(dir, "lid.vmf")
        fs.writeFileSync(source, "versioninfo\n{\n}\n")
        const item = {
            id: "bpee_door_3F2A",
            name: "Door",
            packagePath: dir,
            instances: {},
            addInstance(name) {
                const index = String(Object.keys(this.instances).length)
                this.instances[index] = { Name: name }
                return index
            },
            setInstanceName() {},
            toJSONWithExistence: () => ({}),
        }
        packages.push({ items: [item] })

        const result = await handlers["add-instance-from-file"](null, {
            itemId: item.id,
            filePath: source,
            instanceName: "instances/BEE2/bpee/bpee_door_3F2A/lid.vmf",
            displayName: "Lid",
        })
        expect(result).toMatchObject({ success: true, index: "0" })
        expect(Object.keys(item.instances)).toEqual(["0"])
        expect(dialog.showErrorBox).not.toHaveBeenCalled()
    })

    test("messages to it are dropped", () => {
        expect(() => sendTo(closedWindow(), "item-updated", {})).not.toThrow()
        const open = openWindow()
        sendTo(open, "item-updated", { id: 1 })
        expect(open.webContents.send).toHaveBeenCalledWith("item-updated", {
            id: 1,
        })
    })

    test("dialogs open over the focused window, or no window", () => {
        const open = openWindow()
        expect(dialogParent(open)).toBe(open)
        mockFocused = openWindow()
        expect(dialogParent(closedWindow())).toBe(mockFocused)
        mockFocused = null
        expect(dialogParent(closedWindow())).toBeUndefined()
    })

    test("marking the package changed doesn't throw", () => {
        const titles = new WindowTitleManager(closedWindow())
        expect(() => titles.setUnsavedChanges(true)).not.toThrow()
        expect(titles.hasUnsavedChanges).toBe(true)
    })
})
