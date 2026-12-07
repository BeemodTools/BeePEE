// The rotation handle preview: reading .3ds files (the Puzzle Maker's handles
// are only in that format), and a handle type's model from Portal 2's files

const fs = require("fs")
const os = require("os")
const path = require("path")
const { objTo3ds } = require("../utils/objTo3ds")
const { read3ds } = require("../utils/read3ds")
const { loadHandleModel, HANDLE_FILES } = require("../utils/handleModels")

// A 1x1 square, a little below the surface like the handles' files
const SQUARE = [
    "v -0.5 -0.5 -0.3",
    "v 0.5 -0.5 -0.3",
    "v 0.5 0.5 -0.3",
    "v -0.5 0.5 -0.2",
    "f 1 2 3 4",
].join("\n")

describe("reading a .3ds file", () => {
    test("has its meshes' points and triangles", () => {
        const { meshes } = read3ds(objTo3ds(SQUARE))
        expect(meshes).toHaveLength(1)
        const [mesh] = meshes
        expect(mesh.positions.map((v) => Number(v.toFixed(3)))).toEqual([
            -0.5, -0.5, -0.3, 0.5, -0.5, -0.3, 0.5, 0.5, -0.3, -0.5, 0.5, -0.2,
        ])
        expect(mesh.faces).toEqual([0, 1, 2, 0, 2, 3])
    })

    test("isn't anything else", () => {
        expect(() => read3ds(Buffer.from("not a model at all"))).toThrow(
            "Not a .3ds file",
        )
    })
})

describe("a handle type's model", () => {
    let portal2

    beforeAll(() => {
        portal2 = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-handles-"))
        const folder = path.join(portal2, "portal2_dlc2/models/puzzlemaker")
        fs.mkdirSync(folder, { recursive: true })
        for (const name of ["handle6way", "rotation"]) {
            fs.writeFileSync(path.join(folder, `${name}.3ds`), objTo3ds(SQUARE))
        }
    })

    afterAll(() => {
        fs.rmSync(portal2, { recursive: true, force: true })
    })

    test("is its files', in Hammer units, on the surface", () => {
        const model = loadHandleModel("HANDLE_6_POSITIONS", portal2)
        expect(model.parts.map((part) => part.name)).toEqual(["handle6way"])
        const [x, y, z] = model.parts[0].positions
        expect([x, y]).toEqual([-64, -64])
        // The lowest point's at 0
        expect(z).toBeCloseTo(0)
        expect(model.parts[0].positions[11]).toBeCloseTo(12.8)
    })

    test("is none for no handle, and an error without Portal 2's file", () => {
        expect(loadHandleModel("HANDLE_NONE", portal2)).toBeNull()
        expect(loadHandleModel(undefined, portal2)).toBeNull()
        expect(() => loadHandleModel("HANDLE_CATAPULT", portal2)).toThrow(
            "handletarget.3ds",
        )
    })

    test("covers every handle the Rotation Handle menu offers", () => {
        for (const handle of [
            "HANDLE_4_DIRECTIONS",
            "HANDLE_5_POSITIONS",
            "HANDLE_6_POSITIONS",
            "HANDLE_8_POSITIONS",
            "HANDLE_36_DIRECTIONS",
        ]) {
            expect(HANDLE_FILES[handle]?.length).toBeGreaterThan(0)
        }
    })

})
