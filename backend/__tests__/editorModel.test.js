const fs = require("fs")
const os = require("os")
const path = require("path")
const {
    makeEditorModel,
    readObj,
    mergeCorners,
    cullBehindSurface,
    modelSize,
    packageEditorModels,
} = require("../utils/editorModel")
const { itemFrame } = require("../utils/behindSurface")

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
        expect(counts).toEqual({
            source: 6,
            merged: 4,
            inFront: 4,
            vertices: 4,
        })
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
            v([11, 20, 30]),
            v([10, 21, 30]),
            "vn 0 0 -1",
            "f 1//1 2//1 3//1",
        ].join("\n")
        const { studiomdlObj, previewObj } = await makeEditorModel(obj)
        // studiomdl turns (x, y) into (-y, x)
        expect(positions(studiomdlObj)[0]).toEqual([20, -10, 30])
        expect(positions(previewObj)[0]).toEqual([10, 30, -20])
        // Normals the same way: Three.js's -Z is Source's +Y, then (y, -x, z)
        expect(studiomdlObj).toContain("vn 1 0 0")
    })
})

describe("editor models: behind the surface", () => {
    const frame = { surface: -64, embedded: [] }
    const mesh = (triangles) =>
        mergeCorners(
            readObj(
                triangles
                    .flatMap((triangle, i) => [
                        ...triangle.map(v),
                        `f ${i * 3 + 1} ${i * 3 + 2} ${i * 3 + 3}`,
                    ])
                    .join("\n"),
            ),
        )
    const kept = (triangles, itemFrame = frame) =>
        cullBehindSurface(mesh(triangles), itemFrame).triangles.length / 3

    test("keeps what's in front of the surface, or sticks out of it", () => {
        expect(
            kept([
                [
                    [0, 0, 0],
                    [10, 0, 0],
                    [0, 10, 0],
                ],
            ]),
        ).toBe(1)
        expect(
            kept([
                [
                    [0, 0, -64],
                    [10, 0, -64],
                    [0, 0, 32],
                ],
            ]),
        ).toBe(1)
    })

    test("leaves out what's behind it, or goes into it from the surface", () => {
        expect(
            kept([
                [
                    [0, 0, -70],
                    [10, 0, -70],
                    [0, 10, -90],
                ],
            ]),
        ).toBe(0)
        expect(
            kept([
                [
                    [0, 0, -64],
                    [10, 0, -64],
                    [0, 0, -100],
                ],
            ]),
        ).toBe(0)
    })

    test("leaves out faces on the surface that face into it", () => {
        // Counter-clockwise from above: facing up
        expect(
            kept([
                [
                    [0, 0, -64],
                    [10, 0, -64],
                    [0, 10, -64],
                ],
            ]),
        ).toBe(1)
        expect(
            kept([
                [
                    [0, 0, -64],
                    [0, 10, -64],
                    [10, 0, -64],
                ],
            ]),
        ).toBe(0)
    })

    test("keeps what's in the voxels the item embeds into", () => {
        const embedding = itemFrame({
            Exporting: { EmbeddedVoxels: { Voxel: { Pos: "0 0 0" } } },
        })
        const inVoxel = [
            [0, 0, -100],
            [10, 0, -100],
            [0, 10, -120],
        ]
        const pastIt = [
            [200, 0, -100],
            [210, 0, -100],
            [200, 10, -120],
        ]
        expect(kept([inVoxel, pastIt], embedding)).toBe(1)
        expect(kept([inVoxel, pastIt])).toBe(0)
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

    test("leaves a model under the cap as it is", async () => {
        const { counts } = await makeEditorModel(grid(10), { maxVertices: 200 })
        expect(counts.vertices).toBe(121)
    })

    test("simplifies a model over the cap until it fits", async () => {
        const { studiomdlObj, counts } = await makeEditorModel(grid(60), {
            maxVertices: 500,
        })
        expect(counts.inFront).toBe(61 * 61)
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
        expect(counts.inFront).toBe(23 * 48 + 2)
        expect(counts.vertices).toBeGreaterThan(500)

        const loose = await makeEditorModel(ball(48, 24), {
            maxVertices: 50,
            maxError: 60,
        })
        expect(loose.counts.vertices).toBeLessThanOrEqual(50)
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
            },
            {
                path: "bpee/thing/thing.mdl",
                vertices: 12000,
                bytes: 200,
                items: ["Thing"],
            },
        ])
        expect(vertices).toBe(12500)
        expect(bytes).toBe(230)
    })
})
