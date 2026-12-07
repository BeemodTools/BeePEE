jest.mock("electron", () => ({ app: { isPackaged: false } }))

// The open package's items
let mockItems = []
jest.mock("../packageManager", () => ({
    packages: [
        {
            get items() {
                return mockItems
            },
        },
    ],
}))

// A model with one texture, instead of converting a VMF
jest.mock("../utils/vmf2obj", () => ({
    MODEL_FORMAT: 4,
    convertVmfToObj: jest.fn(async (vmfPath, { outputDir }) => {
        const fs = require("fs")
        const path = require("path")
        fs.mkdirSync(path.join(outputDir, "materials/metal"), {
            recursive: true,
        })
        fs.writeFileSync(
            path.join(outputDir, "materials/metal/wall.png"),
            Buffer.from("png"),
        )
        const objPath = path.join(outputDir, "item_0.obj")
        const mtlPath = path.join(outputDir, "item_0.mtl")
        fs.writeFileSync(objPath, "mtllib item_0.mtl\nv 0 0 0\n")
        fs.writeFileSync(
            mtlPath,
            "newmtl metal/wall\nmap_Kd materials/metal/wall.png\n# beepee:alphatest\n",
        )
        return { objPath, mtlPath }
    }),
}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { register, keepMadeModels } = require("../handlers/iconHandlers")
const { convertVmfToObj } = require("../utils/vmf2obj")

/** A VMF with something to draw: a prop */
const VMF = `entity { "id" "2" "classname" "prop_static" "model" "models/test.mdl" }`

/** Put an instance's VMF in the test package */
function writeVmf(packagePath, name, content = VMF) {
    const file = path.join(packagePath, "resources", name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
    return file
}

describe("icon maker handlers", () => {
    const handlers = {}
    let packagePath

    beforeAll(() => {
        register({
            handle: (channel, handler) => (handlers[channel] = handler),
        })
    })

    beforeEach(() => {
        packagePath = fs.mkdtempSync(
            path.join(os.tmpdir(), "beepee-icon-test-"),
        )
        mockItems = [
            {
                id: "my_item",
                name: "My Item",
                packagePath,
                instances: { 0: { Name: "instances/my_item/item_0.vmf" } },
            },
        ]
    })

    afterEach(() => {
        fs.rmSync(packagePath, { recursive: true, force: true })
        convertVmfToObj.mockClear()
    })

    test("keeps an instance's model until its VMF changes", async () => {
        const vmf = writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const generate = () =>
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "0",
            })
        expect((await generate()).success).toBe(true)
        expect((await generate()).obj).toContain("mtllib item_0.mtl")
        expect(convertVmfToObj).toHaveBeenCalledTimes(1)

        fs.writeFileSync(vmf, `${VMF}\nversioninfo { "editorversion" "400" }`)
        expect((await generate()).success).toBe(true)
        expect(convertVmfToObj).toHaveBeenCalledTimes(2)
    })

    test("makes a kept model again when an older converter made it", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const generate = () =>
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "0",
            })
        await generate()
        const stampPath = path.join(
            packagePath,
            ".bpee/my_item/icon/models/0/source.json",
        )
        const stamp = JSON.parse(fs.readFileSync(stampPath, "utf8"))
        fs.writeFileSync(stampPath, JSON.stringify({ ...stamp, format: 1 }))
        await generate()
        expect(convertVmfToObj).toHaveBeenCalledTimes(2)
    })

    test("makes a model again when its options change", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const item = mockItems[0]
        item.updateMetadata = jest.fn((updates) => {
            item.metadata = { ...item.metadata, ...updates }
        })
        const generate = (options) =>
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "0",
                options,
            })
        // The ones it has anyway
        await generate({ fullDetail: true })
        expect(item.updateMetadata).not.toHaveBeenCalled()
        expect(convertVmfToObj.mock.lastCall[1]).toMatchObject({
            textureStyle: "cartoon",
            devTextures: false,
            lowDetail: false,
        })

        const changed = { originalTextures: true, devTextures: true }
        expect((await generate(changed)).success).toBe(true)
        expect(convertVmfToObj.mock.lastCall[1]).toMatchObject({
            textureStyle: "raw",
            devTextures: true,
            lowDetail: true,
        })
        // Its next models are made the same way
        await generate(changed)
        await handlers["icon-maker-generate-all"](null, { itemId: "my_item" })
        expect(convertVmfToObj).toHaveBeenCalledTimes(2)
        const { options } = await handlers["icon-maker-list-instances"](null, {
            itemId: "my_item",
        })
        expect(options).toEqual({
            ...changed,
            insideOnly: false,
            fullDetail: false,
        })
    })

    test("makes a model with other options after the one being made", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        mockItems[0].updateMetadata = () => {}
        const results = await Promise.all(
            [true, false].map((originalTextures) =>
                handlers["icon-maker-generate-model"](null, {
                    itemId: "my_item",
                    instanceKey: "0",
                    options: { originalTextures, fullDetail: true },
                }),
            ),
        )
        expect(results.at(-1).success).toBe(true)
        expect(convertVmfToObj).toHaveBeenCalledTimes(2)
        const stamp = JSON.parse(
            fs.readFileSync(
                path.join(
                    packagePath,
                    ".bpee/my_item/icon/models/0/source.json",
                ),
                "utf8",
            ),
        )
        expect(stamp.options.originalTextures).toBe(false)
    })

    test("leaves the icon's model alone when Make Model made another kind", async () => {
        const vmfPath = writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const generate = () =>
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "0",
            })
        await generate()
        const objPath = path.join(packagePath, "made.obj")
        const mtlPath = path.join(packagePath, "made.mtl")
        fs.writeFileSync(objPath, "mtllib made.mtl")
        fs.writeFileSync(mtlPath, "")
        keepMadeModels(mockItems[0], [{ vmfPath, objPath, mtlPath }], {
            textureStyle: "raw",
            devTextures: false,
        })
        expect((await generate()).obj).toContain("mtllib item_0.mtl")
    })

    test("makes a model once when it's asked for twice at the same time", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const [first, second] = await Promise.all([
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "0",
            }),
            handlers["icon-maker-generate-all"](null, { itemId: "my_item" }),
        ])
        expect(first.success).toBe(true)
        expect(second.success).toBe(true)
        expect(convertVmfToObj).toHaveBeenCalledTimes(1)
    })

    test("makes all the instances' models and lists them", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        writeVmf(packagePath, "instances/my_item/item_1.vmf")
        mockItems[0].instances = {
            0: { Name: "instances/my_item/item_0.vmf" },
            1: { Name: "instances/my_item/item_1.vmf" },
            2: { Name: "instances/my_item/missing.vmf" },
        }
        convertVmfToObj.mockImplementationOnce(async () => {
            throw new Error("boom")
        })
        const all = await handlers["icon-maker-generate-all"](null, {
            itemId: "my_item",
        })
        // The missing VMF isn't made
        expect(all).toEqual({ success: true, made: 1, failed: { 0: "boom" } })
        const listed = await handlers["icon-maker-list-models"](null, {
            itemId: "my_item",
        })
        expect(listed).toEqual({
            success: true,
            models: [{ instanceKey: "1", name: "item_1.vmf" }],
        })
        // Made already: only the failed one is made the next time
        await handlers["icon-maker-generate-all"](null, { itemId: "my_item" })
        expect(convertVmfToObj).toHaveBeenCalledTimes(2 + 1)
    })

    test("leaves out instances whose VMF is missing or has nothing to draw", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        writeVmf(packagePath, "instances/my_item/blank.vmf", "")
        writeVmf(
            packagePath,
            "instances/my_item/logic.vmf",
            `world { "id" "1" } entity { "id" "2" "classname" "logic_relay" }`,
        )
        writeVmf(
            packagePath,
            "instances/my_item/hidden.vmf",
            `entity { "id" "2" "classname" "prop_dynamic" "model" "models/test.mdl" "rendermode" "10" }`,
        )
        mockItems[0].instances = {
            0: { Name: "instances/my_item/item_0.vmf" },
            1: { Name: "instances/my_item/blank.vmf" },
            2: { Name: "instances/my_item/missing.vmf" },
            3: { Name: "instances/my_item/logic.vmf" },
            4: { Name: "instances/my_item/hidden.vmf" },
        }
        expect(
            await handlers["icon-maker-list-instances"](null, {
                itemId: "my_item",
            }),
        ).toEqual({
            success: true,
            options: {
                originalTextures: false,
                devTextures: false,
                insideOnly: false,
                fullDetail: true,
            },
            instances: [{ instanceKey: "0", name: "item_0.vmf" }],
            leftOut: [
                { instanceKey: "1", name: "blank.vmf", problem: "empty" },
                { instanceKey: "2", name: "missing.vmf", problem: "missing" },
                { instanceKey: "3", name: "logic.vmf", problem: "empty" },
                { instanceKey: "4", name: "hidden.vmf", problem: "empty" },
            ],
        })
        await handlers["icon-maker-generate-all"](null, { itemId: "my_item" })
        expect(convertVmfToObj).toHaveBeenCalledTimes(1)
        expect(
            await handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "2",
            }),
        ).toEqual({
            success: false,
            error: "The instance's VMF file doesn't exist",
        })
    })

    test("generates the model with its textures as data URLs", async () => {
        writeVmf(packagePath, "instances/my_item/item_0.vmf")
        const result = await handlers["icon-maker-generate-model"](null, {
            itemId: "my_item",
            instanceKey: "0",
        })
        expect(result.success).toBe(true)
        expect(result.obj).toContain("mtllib item_0.mtl")
        expect(result.mtl).toContain("# beepee:alphatest")
        expect(result.textures).toEqual({
            "materials/metal/wall.png": `data:image/png;base64,${Buffer.from("png").toString("base64")}`,
        })
    })

    test("says why a model can't be made", async () => {
        expect(
            await handlers["icon-maker-generate-model"](null, {
                itemId: "nope",
                instanceKey: "0",
            }),
        ).toEqual({ success: false, error: "Item not found" })
        expect(
            await handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey: "7",
            }),
        ).toEqual({ success: false, error: "Instance not found" })
    })

    test("uses the models Make Model made instead of making them again", async () => {
        const vmfs = [0, 1].map((i) =>
            writeVmf(packagePath, `instances/my_item/item_${i}.vmf`),
        )
        mockItems[0].instances[1] = { Name: "instances/my_item/item_1.vmf" }
        // Make Model's folder: two variants made together share an MTL
        const made = path.join(packagePath, ".bpee/my_item/models")
        fs.mkdirSync(path.join(made, "materials/metal"), { recursive: true })
        fs.writeFileSync(path.join(made, "materials/metal/wall.png"), "wall")
        fs.writeFileSync(path.join(made, "materials/metal/floor.png"), "floor")
        const mtl = [
            "# Materials shared by all variants",
            "",
            "newmtl metal/wall",
            "map_Kd materials/metal/wall.png",
            "",
            "newmtl metal/floor",
            "map_Kd materials/metal/floor.png",
            "",
        ].join("\n")
        const models = vmfs.map((vmfPath, i) => {
            const objPath = path.join(made, `my_item_${i}.obj`)
            const mtlPath = path.join(made, `my_item_${i}.mtl`)
            const material = i ? "metal/floor" : "metal/wall"
            fs.writeFileSync(
                objPath,
                `mtllib my_item_${i}.mtl\nusemtl ${material}\nv 0 0 0\n`,
            )
            fs.writeFileSync(mtlPath, mtl)
            return { vmfPath, objPath, mtlPath }
        })
        keepMadeModels(mockItems[0], models, {
            textureStyle: "cartoon",
            devTextures: false,
        })

        const generate = (instanceKey) =>
            handlers["icon-maker-generate-model"](null, {
                itemId: "my_item",
                instanceKey,
            })
        const second = await generate("1")
        expect(second.obj).toContain("usemtl metal/floor")
        // Its own material and texture only
        expect(second.mtl).toContain("newmtl metal/floor")
        expect(second.mtl).not.toContain("metal/wall")
        expect(Object.keys(second.textures)).toEqual([
            "materials/metal/floor.png",
        ])
        const all = await handlers["icon-maker-generate-all"](null, {
            itemId: "my_item",
        })
        expect(all.made).toBe(0)
        expect(convertVmfToObj).not.toHaveBeenCalled()

        // Make Model's next models replace its files: these were copied
        fs.rmSync(made, { recursive: true, force: true })
        expect(Object.keys((await generate("0")).textures)).toEqual([
            "materials/metal/wall.png",
        ])
        expect(convertVmfToObj).not.toHaveBeenCalled()
    })

    test("saves the icon, replacing the one made before", async () => {
        const png = Buffer.from("icon").toString("base64")
        const first = await handlers["icon-maker-save-icon"](null, {
            itemId: "my_item",
            png,
        })
        await new Promise((resolve) => setTimeout(resolve, 5))
        const second = await handlers["icon-maker-save-icon"](null, {
            itemId: "my_item",
            png,
        })
        expect(second.success).toBe(true)
        expect(second.fileName).toMatch(/^icon_\d+\.png$/)
        expect(fs.readFileSync(second.filePath, "utf8")).toBe("icon")
        expect(fs.existsSync(first.filePath)).toBe(false)
        expect(path.dirname(second.filePath)).toBe(
            path.join(packagePath, ".bpee", "my_item", "icon"),
        )
    })
})
