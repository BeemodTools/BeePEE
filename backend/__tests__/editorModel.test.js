const fs = require("fs")
const os = require("os")
const path = require("path")
const {
    lighten,
    makeEditorModel,
    readObj,
    mergeCorners,
    modelSize,
    packageEditorModels,
} = require("../utils/editorModel")

/** An OBJ position line in BeePEE's Three.js frame, from Source's axes */
const v = ([x, y, z]) => `v ${x} ${z} ${-y}`

/** The "v" lines of an OBJ as numbers */
const positions = (obj) =>
    obj
        .split("\n")
        .filter((line) => line.startsWith("v "))
        .map((line) => line.split(" ").slice(1).map(Number))

/** How many different v/vt/vn corners an OBJ's faces use (studiomdl's vertices) */
const corners = (obj) =>
    new Set(
        obj
            .split("\n")
            .filter((line) => line.startsWith("f "))
            .flatMap((line) => line.split(" ").slice(1)),
    ).size

/**
 * A square on the floor, two triangles with a vt and vn for each corner
 * @param {string} uv - The second triangle's UV at the corner they share
 */
const square = (uv = "0 0") =>
    [
        "mtllib square.mtl",
        v([0, 0, 0]),
        v([64, 0, 0]),
        v([64, 64, 0]),
        v([0, 64, 0]),
        "usemtl metal",
        ...["0 0", "1 0", "1 1"].flatMap((corner) => [
            `vt ${corner}`,
            "vn 0 1 0",
        ]),
        "f 1/1/1 2/2/2 3/3/3",
        ...[uv, "1 1", "0 1"].flatMap((corner) => [`vt ${corner}`, "vn 0 1 0"]),
        "f 1/4/4 3/5/5 4/6/6",
    ].join("\n")

describe("editor models: corners", () => {
    test("shares the corners that are the same, as studiomdl needs", async () => {
        const { studiomdlObj, previewObj, counts } =
            await makeEditorModel(square())
        expect(counts).toEqual({ source: 6, merged: 4, vertices: 4 })
        expect(corners(studiomdlObj)).toBe(4)
        expect(corners(previewObj)).toBe(4)
        expect(studiomdlObj).toContain("mtllib square.mtl")
        expect(studiomdlObj).toContain("usemtl metal")
    })

    test("keeps corners apart where their UV or material differs", () => {
        expect(mergeCorners(readObj(square("0.5 0"))).positions).toHaveLength(5)

        const twoMaterials = square().replace(
            "f 1/4/4",
            "usemtl glass\nf 1/4/4",
        )
        const mesh = mergeCorners(readObj(twoMaterials))
        expect(mesh.positions).toHaveLength(6)
        expect(mesh.materials).toEqual(["metal", "glass"])
    })

    test("gives studiomdl Source's axes turned back the 90 degrees it turns them", async () => {
        const obj = [
            v([10, 20, 30]),
            v([74, 20, 30]),
            v([10, 84, 30]),
            "vn 0 0 -1",
            "f 1//1 2//1 3//1",
        ].join("\n")
        const { studiomdlObj, previewObj } = await makeEditorModel(obj)
        // studiomdl turns (x, y) into (-y, x)
        expect(positions(studiomdlObj)).toContainEqual([20, -10, 30])
        expect(positions(previewObj)).toContainEqual([10, 30, -20])
        // Normals the same way: Three.js's -Z is Source's +Y, then (y, -x, z)
        expect(studiomdlObj).toContain("vn 1 0 0")
    })
})

describe("editor models: simplifying", () => {
    /** A flat grid on the floor, with UVs across it */
    function grid(cells) {
        const lines = ["usemtl floor"]
        for (let y = 0; y <= cells; y++) {
            for (let x = 0; x <= cells; x++) {
                lines.push(v([x * 8, y * 8, 0]), `vt ${x / cells} ${y / cells}`)
            }
        }
        const at = (x, y) => y * (cells + 1) + x + 1
        for (let y = 0; y < cells; y++) {
            for (let x = 0; x < cells; x++) {
                const [a, b, c, d] = [
                    at(x, y),
                    at(x + 1, y),
                    at(x + 1, y + 1),
                    at(x, y + 1),
                ]
                lines.push(
                    `f ${a}/${a} ${b}/${b} ${c}/${c}`,
                    `f ${a}/${a} ${c}/${c} ${d}/${d}`,
                )
            }
        }
        return lines.join("\n")
    }

    /** A ball of radius 100 */
    function ball(segments, rings) {
        const lines = [v([0, 0, 100])]
        for (let ring = 1; ring < rings; ring++) {
            const pitch = (Math.PI * ring) / rings
            for (let segment = 0; segment < segments; segment++) {
                const yaw = (2 * Math.PI * segment) / segments
                lines.push(
                    v([
                        100 * Math.sin(pitch) * Math.cos(yaw),
                        100 * Math.sin(pitch) * Math.sin(yaw),
                        100 * Math.cos(pitch),
                    ]),
                )
            }
        }
        lines.push(v([0, 0, -100]))
        const at = (ring, segment) =>
            ring === 0
                ? 1
                : ring === rings
                  ? 2 + (rings - 1) * segments
                  : 2 + (ring - 1) * segments + (segment % segments)
        for (let ring = 0; ring < rings; ring++) {
            for (let segment = 0; segment < segments; segment++) {
                const [a, b, c, d] = [
                    at(ring, segment),
                    at(ring + 1, segment),
                    at(ring + 1, segment + 1),
                    at(ring, segment + 1),
                ]
                if (ring > 0) lines.push(`f ${a} ${b} ${d}`)
                if (ring < rings - 1) lines.push(`f ${b} ${c} ${d}`)
            }
        }
        return lines.join("\n")
    }

    test("leaves a model under the cap as it is, to keep its shape", async () => {
        const flat = await makeEditorModel(grid(10), { maxVertices: 200 })
        expect(flat.counts.vertices).toBe(121)

        const round = await makeEditorModel(ball(48, 24))
        expect(round.counts.vertices).toBe(23 * 48 + 2)
    })

    test("simplifies a model over the cap until it fits", async () => {
        const { studiomdlObj, counts } = await makeEditorModel(grid(60), {
            maxVertices: 500,
        })
        expect(counts.merged).toBe(61 * 61)
        expect(counts.vertices).toBeLessThanOrEqual(500)
        expect(counts.vertices).toBeGreaterThan(400)
        expect(corners(studiomdlObj)).toBe(counts.vertices)
        // Still the same floor: all of it, flat
        const points = positions(studiomdlObj)
        expect(points.every(([, , z]) => z === 0)).toBe(true)
        expect(Math.max(...points.map(([x]) => x))).toBe(480)
    })

    test("stops where simplifying more would change its shape by over the max error", async () => {
        const { counts } = await makeEditorModel(ball(48, 24), {
            maxVertices: 50,
            maxError: 0.5,
        })
        expect(counts.vertices).toBeGreaterThan(500)

        const loose = await makeEditorModel(ball(48, 24), {
            maxVertices: 50,
            maxError: 60,
        })
        expect(loose.counts.vertices).toBeLessThanOrEqual(50)
    })
})

describe("editor models: what can't be seen", () => {
    // It looks at them from hundreds of sides
    jest.setTimeout(60000)

    /** The triangles of a box around the origin, facing out */
    const box = (half, material) => {
        const at = (i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]
        const sides = [
            [0, 4, 6, 2],
            [1, 3, 7, 5],
            [0, 1, 5, 4],
            [2, 6, 7, 3],
            [0, 2, 3, 1],
            [4, 5, 7, 6],
        ]
        return {
            material,
            positions: Array.from({ length: 8 }, (_, i) =>
                at(i).map((side) => (side ? half : -half)),
            ),
            triangles: sides.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]),
        }
    }

    /** A mesh like mergeCorners', of boxes */
    const meshOf = (...boxes) => {
        const mesh = {
            materials: boxes.map(({ material }) => material),
            material: [],
            positions: [],
            uvs: [],
            normals: [],
            bones: [],
            triangles: [],
        }
        boxes.forEach(({ positions, triangles }, material) => {
            const first = mesh.positions.length
            mesh.triangles.push(...triangles.map((i) => first + i))
            for (const position of positions) {
                mesh.material.push(material)
                mesh.positions.push(position)
                mesh.uvs.push([0, 0])
                mesh.normals.push(null)
            }
        })
        return mesh
    }

    /** How many triangles of each material are left of a mesh */
    const left = ({ materials, material, triangles }) =>
        Object.fromEntries(
            materials.map((name, i) => [
                name,
                triangles.filter((vertex) => material[vertex] === i).length / 3,
            ]),
        )

    // The boxes have 16 vertices: over these goals, so they're lightened, but
    // they fit without simplifying once what can't be seen is gone
    const inside = meshOf(box(64, "outer"), box(32, "inner"))

    test("leaves out what's inside something closed", async () => {
        const mesh = await lighten(inside, { maxVertices: 8 })
        expect(left(mesh)).toEqual({ outer: 12, inner: 0 })
    })

    test("keeps what shows through glass", async () => {
        const { findSeen } = require("../utils/unseenTriangles")
        const seen = await findSeen(inside, (triangle) => triangle < 12)
        expect([...seen]).toEqual(Array(24).fill(1))
    })

    test("keeps what's inside something open, and the bottom", async () => {
        const open = meshOf(box(64, "outer"), box(32, "inner"))
        open.triangles.splice(5 * 6, 6)
        const { findSeen } = require("../utils/unseenTriangles")
        const seen = [...(await findSeen(open, () => false))]
        expect(seen.slice(0, 10)).toEqual(Array(10).fill(1))
        // The inner box's top
        expect(seen.slice(-2)).toEqual([1, 1])
    })

    /** A box's triangles, moved, at these heights */
    const boxAt = (half, low, high, material) => {
        const made = box(half, material)
        made.positions = made.positions.map(([x, y, z]) => [
            x,
            y,
            z < 0 ? low : high,
        ])
        return made
    }
    const insideOnly = async (...boxes) =>
        left(await lighten(meshOf(...boxes), { insideOnly: true }))

    /** Which sides are left of boxes made with boxAt, by which way they face */
    const sidesLeft = async (...boxes) => {
        const names = ["-x", "+x", "-y", "+y", "-z", "+z"]
        const sides = boxes.flatMap((made) =>
            names.map((name, i) => ({
                ...made,
                material: made.material + name,
                triangles: made.triangles.slice(i * 6, i * 6 + 6),
            })),
        )
        return Object.entries(await insideOnly(...sides))
            .filter(([, count]) => count)
            .map(([name]) => name)
    }
    const moved = (made, x, y) => ({
        ...made,
        positions: made.positions.map((p) => [p[0] + x, p[1] + y, p[2]]),
    })

    test("can leave out what's only seen from outside the chamber", async () => {
        // In the surface (at -64)
        expect(await sidesLeft(boxAt(192, -192, -64, "wall"))).toEqual([
            "wall+z",
        ])
        // Hung under a ceiling, with no space for a player behind it
        const ceiling = await sidesLeft(boxAt(192, 12, 180, "ceiling"))
        expect(ceiling).toContain("ceiling+z")
        expect(ceiling).not.toContain("ceiling-z")
        // A roof over the floor
        expect(await sidesLeft(boxAt(192, 320, 448, "roof"))).toEqual([
            "roof-z",
        ])
    })

    test("a hole in a roof doesn't show its top", async () => {
        const roof = []
        for (const x of [-128, 0, 128]) {
            for (const y of [-128, 0, 128]) {
                if (x || y)
                    roof.push(moved(boxAt(64, 320, 448, `${x},${y} `), x, y))
            }
        }
        const left = await sidesLeft(...roof)
        expect(left.filter((name) => name.endsWith("+z"))).toEqual([])
        expect(left.filter((name) => name.endsWith("-z"))).toHaveLength(8)
        // And the sides of the hole
        expect(left).toContain("128,0 -x")
        expect(left).not.toContain("128,0 +x")
    })

    test("keeps the sides of a prop", async () => {
        expect(await sidesLeft(boxAt(32, -64, -40, "button"))).toEqual(
            ["-x", "+x", "-y", "+y", "+z"].map((side) => `button${side}`),
        )
    })

    test("keeps the sides of a block that fills its square", async () => {
        for (const top of [-40, 64]) {
            expect(await sidesLeft(boxAt(64, -64, top, "block"))).toEqual(
                ["-x", "+x", "-y", "+y", "+z"].map((side) => `block${side}`),
            )
        }
    })

    test("leaves out the back of a wall at a square's edge", async () => {
        const wall = boxAt(64, -64, 64, "wall")
        wall.positions = wall.positions.map(([x, y, z]) => [
            x < 0 ? -64 : -58,
            y,
            z,
        ])
        const left = await sidesLeft(wall)
        expect(left).toContain("wall+x")
        expect(left).not.toContain("wall-x")
    })

    test("keeps what's seen from the chamber through an opening", async () => {
        const shaft = boxAt(60, -192, -64, "shaft")
        // Seen from inside it, and without a top
        shaft.triangles = shaft.triangles.slice(0, 30).reverse()
        const outside = boxAt(68, -200, -64, "outside")
        outside.triangles = outside.triangles.slice(0, 30)
        expect(await insideOnly(shaft, outside)).toEqual({
            shaft: 10,
            outside: 0,
        })
        // One without a floor too
        shaft.triangles = shaft.triangles.slice(6)
        expect(await insideOnly(shaft)).toEqual({ shaft: 8 })
    })

    test("keeps all of a model that's all outside", async () => {
        const backwards = boxAt(64, -192, -128, "back")
        backwards.triangles = backwards.triangles.slice(24, 30)
        expect(await insideOnly(backwards)).toEqual({ back: 2 })
    })

    test("keeps all of a model that's light enough", async () => {
        expect(await lighten(inside)).toBe(inside)
    })
})

describe("editor models: animated", () => {
    test("stay joined the same where their bones meet", async () => {
        // A floor that two bones move half of each
        const obj = {
            positions: [],
            uvs: [],
            normals: [],
            bones: [],
            faces: [],
        }
        const cells = 40
        const at = (x, y) => [y * (cells + 1) + x, -1, -1]
        for (let y = 0; y <= cells; y++) {
            for (let x = 0; x <= cells; x++) {
                obj.positions.push([x * 8, y * 8, 0])
                obj.bones.push(x <= cells / 2 ? "left" : "right")
            }
        }
        for (let y = 0; y < cells; y++) {
            for (let x = 0; x < cells; x++) {
                const corners = [at(x, y), at(x + 1, y), at(x + 1, y + 1)]
                obj.faces.push({ material: "m", corners })
                obj.faces.push({
                    material: "m",
                    corners: [at(x, y), at(x + 1, y + 1), at(x, y + 1)],
                })
            }
        }
        const joints = ({ bones, positions, triangles }) => {
            const found = []
            for (let i = 0; i < triangles.length; i += 3) {
                const corners = triangles.slice(i, i + 3)
                if (new Set(corners.map((c) => bones[c])).size > 1)
                    found.push(corners.map((c) => positions[c]).join(" "))
            }
            return found.sort()
        }
        const whole = mergeCorners(obj)
        const light = await lighten(whole, { maxVertices: 300, moves: true })
        expect(new Set(light.triangles).size).toBeLessThanOrEqual(300)
        expect(joints(whole)).toHaveLength(cells * 2)
        expect(joints(light)).toEqual(joints(whole))
    })
})

describe("editor models: sizes", () => {
    let dir
    const write = (file, content) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), content)
    }
    const vvd = (vertices, size) => {
        const data = Buffer.alloc(size)
        data.write("IDSV", 0)
        data.writeInt32LE(vertices, 16)
        return data
    }

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-editor-models-"))
        const models = "resources/models/props_map_editor/bpee"
        write(`${models}/thing/thing.mdl`, Buffer.alloc(100))
        write(`${models}/thing/thing.vvd`, vvd(12000, 64))
        write(`${models}/thing/thing.dx90.vtx`, Buffer.alloc(36))
        write(`${models}/other/other.mdl`, Buffer.alloc(10))
        write(`${models}/other/other.vvd`, vvd(500, 20))
        write(
            "items/thing/editoritems.json",
            JSON.stringify({
                Item: {
                    Editor: {
                        SubType: [
                            {
                                Name: "Thing",
                                Model: { ModelName: "bpee/thing/thing.mdl" },
                            },
                            {
                                Name: "Thing",
                                Model: [
                                    { ModelName: "cube.3ds" },
                                    { ModelName: "BPEE/thing/thing.mdl" },
                                ],
                            },
                        ],
                    },
                },
            }),
        )
        write(
            "items/other/editoritems.json",
            JSON.stringify({
                item: {
                    editor: {
                        subtype: {
                            name: "Other",
                            model: { modelname: "bpee/other/other.3ds" },
                        },
                    },
                },
            }),
        )
    })

    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

    test("measures a compiled model: its vertices and the files the game loads", () => {
        const mdl = path.join(
            dir,
            "resources/models/props_map_editor/bpee/thing/thing.mdl",
        )
        expect(modelSize(mdl)).toEqual({ vertices: 12000, bytes: 200 })
        expect(modelSize(path.join(dir, "missing.mdl"))).toBeNull()
    })

    test("adds up the editor models a package's items use", () => {
        const { models, vertices, bytes } = packageEditorModels(dir)
        expect(models.sort((a, b) => a.path.localeCompare(b.path))).toEqual([
            {
                path: "bpee/other/other.mdl",
                vertices: 500,
                bytes: 30,
                items: ["Other"],
                folders: ["other"],
            },
            {
                path: "bpee/thing/thing.mdl",
                vertices: 12000,
                bytes: 200,
                items: ["Thing"],
                folders: ["thing"],
            },
        ])
        expect(vertices).toBe(12500)
        expect(bytes).toBe(230)
    })
})
