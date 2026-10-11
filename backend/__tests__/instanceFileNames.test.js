jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: { showErrorBox: jest.fn() },
    BrowserWindow: { getAllWindows: () => [] },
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
const { packages } = require("../packageManager")
const {
    register,
    instanceFileStem,
    uniqueInstanceFileName,
} = require("../handlers/instanceHandlers")

describe("an added instance's file", () => {
    const handlers = {}
    const folder = "instances/BEE2/bpee/bpee_door_3F2A"
    let dir
    let item
    let source

    beforeAll(() => {
        register(
            { handle: (channel, handler) => (handlers[channel] = handler) },
            { webContents: { send() {} } },
        )
    })

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-instance-names-"))
        source = path.join(dir, "Untitled V3.vmf")
        fs.writeFileSync(source, "versioninfo\n{\n}\n")
        item = {
            id: "bpee_door_3F2A",
            name: "Door",
            packagePath: dir,
            instances: { 0: { Name: `${folder}/main.vmf` } },
            names: {},
            addInstance(name) {
                const index = String(Object.keys(this.instances).length)
                this.instances[index] = { Name: name }
                return index
            },
            setInstanceName(index, name) {
                this.names[index] = name
            },
            toJSONWithExistence: () => ({}),
        }
        packages.push({ items: [item] })
    })

    afterEach(() => {
        packages.length = 0
        fs.rmSync(dir, { recursive: true, force: true })
    })

    const add = (displayName) =>
        handlers["add-instance-from-file"](null, {
            itemId: item.id,
            filePath: source,
            instanceName: `${folder}/Untitled V3.vmf`,
            displayName,
        })
    const saved = (file) =>
        fs.existsSync(
            path.join(dir, "resources/instances/bpee/bpee_door_3F2A", file),
        )

    test("is named after the instance's name", async () => {
        const result = await add("Exposed Dropper")
        expect(result).toMatchObject({
            success: true,
            index: "1",
            instanceName: `${folder}/exposed_dropper.vmf`,
        })
        expect(item.instances[1].Name).toBe(`${folder}/exposed_dropper.vmf`)
        expect(item.names[1]).toBe("Exposed Dropper")
        expect(saved("exposed_dropper.vmf")).toBe(true)
    })

    test("is the VMF's own name when the instance has no other", async () => {
        await add()
        expect(item.instances[1].Name).toBe(`${folder}/untitled_v3.vmf`)
        expect(item.names[1]).toBe("Untitled V3")
        expect(saved("untitled_v3.vmf")).toBe(true)
    })

    test("gets a number when another instance of the item has the name", async () => {
        await add("Main")
        expect(item.instances[1].Name).toBe(`${folder}/main_1.vmf`)
        expect(saved("main_1.vmf")).toBe(true)
    })
})

describe("instance file names", () => {
    test("are lowercase, with underscores for anything but letters and numbers", () => {
        expect(instanceFileStem("Exposed Dropper")).toBe("exposed_dropper")
        expect(instanceFileStem("  Door (Old).vmf ")).toBe("door_old")
        expect(instanceFileStem("cube-dropper_2")).toBe("cube-dropper_2")
        expect(instanceFileStem("!!!")).toBe("instance")
    })

    test("aren't another instance's, in any case, nor picked with them", () => {
        const item = { instances: { 0: { Name: "instances/BEE2/x/Door.vmf" } } }
        expect(uniqueInstanceFileName(item, "door.vmf")).toBe("door_1.vmf")
        expect(uniqueInstanceFileName(item, "door", ["door_1.vmf"])).toBe(
            "door_2.vmf",
        )
        expect(uniqueInstanceFileName(item, "lid")).toBe("lid.vmf")
    })
})
