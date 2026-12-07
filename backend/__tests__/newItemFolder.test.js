jest.mock("electron", () => ({ app: { isPackaged: false } }))
jest.mock("../packageManager", () => ({ packages: [] }))
jest.mock("../items/itemEditor", () => ({}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { newItemFolder } = require("../handlers/itemHandlers")

describe("a new item's folder", () => {
    let packagePath
    const add = (name) => {
        const folder = newItemFolder(packagePath, name)
        fs.mkdirSync(path.join(packagePath, "items", folder), {
            recursive: true,
        })
        return folder
    }

    beforeEach(() => {
        packagePath = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-folder-"))
    })
    afterEach(() => fs.rmSync(packagePath, { recursive: true, force: true }))

    test("is never another item's", () => {
        expect(add("My Item")).toBe("myitem")
        expect(add("My_Item")).toBe("myitem_2")
        expect(add("MY ITEM")).toBe("myitem_3")
        expect(add("Other")).toBe("other")
    })

    test("isn't the items folder itself for a name of no letters", () => {
        expect(add("___")).toBe("item")
    })
})
