/**
 * Finds the triangles of an editor model that aren't its outside, like the top
 * of a ceiling, which blocks the view into the chamber in the Puzzle Maker (its
 * own walls don't show from outside). The outside is what hides the room, and
 * can't be seen from inside it: from the model's own space, where a player fits.
 *
 * Going away from the surface the model is on, the room starts where there's
 * first space for a player, and ends at what's over that. So a roof over the
 * floor shows its bottom, and a ceiling that hangs a bit under the real one
 * does too.
 */

/** The Puzzle Maker's squares */
const VOXEL = 128

/** How much space there has to be for it to be the room (a player is 72 high) */
const ROOM_HEIGHT = 96

/** How much of the room there has to be behind something for it to hide it */
const HIDDEN_ROOM = 100

/** How far apart the points it's looked at from are, and about how many */
const EYE_STEP = 16
const MAX_EYES = 1000

/** How close what's in front of a point has to be to not hide it, in units */
const SLACK = 0.25

/** Triangles in boxes in boxes, to find the ones on a line quickly */
class TriangleTree {
    constructor(points, triangles, isUsed) {
        this.points = points
        this.triangles = triangles
        const count = triangles.length / 3
        const bounds = new Float64Array(count * 6)
        const items = []
        for (let t = 0; t < count; t++) {
            if (!isUsed(t)) continue
            items.push(t)
            for (let axis = 0; axis < 3; axis++) {
                const [p, q, r] = [0, 1, 2].map(
                    (i) => points[triangles[t * 3 + i] * 3 + axis],
                )
                bounds[t * 6 + axis] = Math.min(p, q, r)
                bounds[t * 6 + 3 + axis] = Math.max(p, q, r)
            }
        }
        // Each box's bounds (x, y, z of its low and high corners), then either
        // its triangles (from where, how many) or where its second half is;
        // the first half is right after it
        this.bounds = new Float64Array(count * 12)
        this.starts = new Int32Array(count * 2)
        this.counts = new Int32Array(count * 2)
        this.seconds = new Int32Array(count * 2)
        this.boxes = 0
        this.items = new Int32Array(items.length)
        this.filled = 0
        if (items.length) this.build(items, bounds)
        this.left = new Int32Array(256)
    }

    build(items, bounds) {
        const box = this.boxes++
        const low = [Infinity, Infinity, Infinity]
        const high = [-Infinity, -Infinity, -Infinity]
        for (const t of items) {
            for (let axis = 0; axis < 3; axis++) {
                low[axis] = Math.min(low[axis], bounds[t * 6 + axis])
                high[axis] = Math.max(high[axis], bounds[t * 6 + 3 + axis])
            }
        }
        this.bounds.set([...low, ...high], box * 6)
        if (items.length <= 4) {
            this.starts[box] = this.filled
            this.counts[box] = items.length
            this.items.set(items, this.filled)
            this.filled += items.length
            return
        }
        const sizes = high.map((value, i) => value - low[i])
        const axis = sizes.indexOf(Math.max(...sizes))
        const middle = (t) => bounds[t * 6 + axis] + bounds[t * 6 + 3 + axis]
        items.sort((s, t) => middle(s) - middle(t))
        const half = items.length >> 1
        this.build(items.slice(0, half), bounds)
        this.seconds[box] = this.boxes
        this.build(items.slice(half), bounds)
    }

    /**
     * How far along a line it goes through a triangle
     * @returns {number} 1 is at the line's end; NaN when it doesn't
     */
    hit(t, from, along) {
        const { points, triangles } = this
        const a = triangles[t * 3] * 3
        const b = triangles[t * 3 + 1] * 3
        const c = triangles[t * 3 + 2] * 3
        const e1x = points[b] - points[a]
        const e1y = points[b + 1] - points[a + 1]
        const e1z = points[b + 2] - points[a + 2]
        const e2x = points[c] - points[a]
        const e2y = points[c + 1] - points[a + 1]
        const e2z = points[c + 2] - points[a + 2]
        const px = along[1] * e2z - along[2] * e2y
        const py = along[2] * e2x - along[0] * e2z
        const pz = along[0] * e2y - along[1] * e2x
        const det = e1x * px + e1y * py + e1z * pz
        this.isFront = det > 0
        if (Math.abs(det) < 1e-9) return NaN
        const tx = from[0] - points[a]
        const ty = from[1] - points[a + 1]
        const tz = from[2] - points[a + 2]
        const u = (tx * px + ty * py + tz * pz) / det
        if (u < 0 || u > 1) return NaN
        const qx = ty * e1z - tz * e1y
        const qy = tz * e1x - tx * e1z
        const qz = tx * e1y - ty * e1x
        const v = (along[0] * qx + along[1] * qy + along[2] * qz) / det
        if (v < 0 || u + v > 1) return NaN
        return (e2x * qx + e2y * qy + e2z * qz) / det
    }

    /**
     * Go through the triangles on a line
     * @param {(triangle: number, at: number, isFront: boolean) => boolean} onHit -
     *   true to stop there
     */
    cast(from, along, end, onHit) {
        const { bounds, left } = this
        const [x, y, z] = from
        // A bit off when it's 0, to divide by
        const perX = 1 / (along[0] || 1e-12)
        const perY = 1 / (along[1] || 1e-12)
        const perZ = 1 / (along[2] || 1e-12)
        let count = 0
        if (this.boxes) left[count++] = 0
        while (count) {
            const box = left[--count]
            const at = box * 6
            const x1 = (bounds[at] - x) * perX
            const x2 = (bounds[at + 3] - x) * perX
            const y1 = (bounds[at + 1] - y) * perY
            const y2 = (bounds[at + 4] - y) * perY
            const z1 = (bounds[at + 2] - z) * perZ
            const z2 = (bounds[at + 5] - z) * perZ
            let near = x1 < x2 ? x1 : x2
            let far = x1 < x2 ? x2 : x1
            near = Math.max(near, y1 < y2 ? y1 : y2, z1 < z2 ? z1 : z2, 0)
            far = Math.min(far, y1 < y2 ? y2 : y1, z1 < z2 ? z2 : z1, end)
            if (near > far + 1e-9) continue
            const items = this.counts[box]
            if (!items) {
                left[count++] = this.seconds[box]
                left[count++] = box + 1
                continue
            }
            const start = this.starts[box]
            for (let i = start; i < start + items; i++) {
                const t = this.items[i]
                const hitAt = this.hit(t, from, along)
                if (
                    hitAt >= 0 &&
                    hitAt <= end &&
                    onHit(t, hitAt, this.isFront)
                ) {
                    return
                }
            }
        }
    }
}

const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1]

/** The squares a model is in, as where they start and end on an axis */
function squaresOf(low, high) {
    const from = Math.floor((low + VOXEL / 2 + 8) / VOXEL) * VOXEL - VOXEL / 2
    const to = Math.ceil((high + VOXEL / 2 - 8) / VOXEL) * VOXEL - VOXEL / 2
    if (to > from) return [from, to]
    // It's just at a square's edge
    const middle = (low + high) / 2
    const start = Math.floor((middle + VOXEL / 2) / VOXEL) * VOXEL - VOXEL / 2
    return [start, start + VOXEL]
}

/**
 * The room in a model's space
 * @param {TriangleTree} tree - Of what can't be seen through
 * @param {number[][]} squares - The ones it's in, on the x and y axes
 * @returns {{eyes: number[][], start: number, end: number}} The points it's
 *   looked at from, and the heights the room starts and ends at
 */
function roomIn(tree, low, high, squares, surface) {
    // All of its squares, or just itself when it fills them: what's at their
    // edge faces out of them
    const ranges = squares.map(([from, to], axis) => {
        const fills = high[axis] - low[axis] >= (to - from) * 0.75
        return fills
            ? [Math.max(from, low[axis]) + 2, Math.min(to, high[axis]) - 2]
            : [from + 2, to - 2]
    })
    const top = Math.max(high[2], surface) + VOXEL
    const along = (from, to, step) => {
        if (to <= from) return [(from + to) / 2]
        const count = Math.max(2, Math.ceil((to - from) / step) + 1)
        return Array.from(
            { length: count },
            (_, i) => from + ((to - from) * i) / (count - 1),
        )
    }

    const columns = []
    for (const x of along(...ranges[0], EYE_STEP)) {
        for (const y of along(...ranges[1], EYE_STEP)) {
            const from = [x + 0.137, y + 0.071, surface + 0.5]
            const hits = []
            tree.cast(from, [0, 0, 1], top - from[2], (_t, at, isFront) => {
                hits.push({ z: from[2] + at, isFront })
            })
            hits.sort((a, b) => a.z - b.z)
            // Where the room starts and ends over this point. A front that's
            // hit is where something solid starts, and a back is where it ends.
            let start = from[2]
            let room = null
            for (const { z, isFront } of hits) {
                if (!isFront) {
                    start = z
                } else if (start !== null) {
                    if (z - start >= ROOM_HEIGHT) {
                        room = { start, end: z }
                        break
                    }
                    start = null
                }
            }
            if (!room && start !== null) room = { start, end: Infinity }
            if (room) columns.push({ x: from[0], y: from[1], ...room })
        }
    }
    if (!columns.length) return { eyes: [], start: top, end: top }

    // A hole in a roof isn't where the room goes on
    const start = median(columns.map((column) => column.start))
    const end = Math.min(top, median(columns.map((column) => column.end)))
    const eyes = []
    for (const column of columns) {
        const bottom = Math.max(column.start, start) + 4
        const limit = Math.min(column.end, end) - 4
        if (limit < bottom) continue
        for (const z of along(bottom, limit, EYE_STEP)) {
            eyes.push([column.x, column.y, z])
        }
    }
    // Evenly from all of them, in an order that goes all over
    const count = Math.min(MAX_EYES, eyes.length)
    const picked = Array.from(
        { length: count },
        (_, i) => eyes[Math.floor(((i + 0.5) * eyes.length) / count)],
    )
    let stride = Math.max(1, Math.floor(count * 0.618))
    const divisor = (a, b) => (b ? divisor(b, a % b) : a)
    while (divisor(stride, count) !== 1) stride++
    const mixed = picked.map((_, i) => picked[(i * stride) % count])
    return { eyes: mixed, start, end }
}

/**
 * Whether there's enough of the room on a line that starts in something solid
 * @param {number[][]} room - Where it starts and ends on each axis
 */
function reachesRoom(tree, from, along, room) {
    // How far it's in the room's box
    let near = 0
    let far = Infinity
    for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(along[axis]) < 1e-9) {
            const [low, high] = room[axis]
            if (from[axis] < low || from[axis] > high) return false
            continue
        }
        const ends = room[axis].map((end) => (end - from[axis]) / along[axis])
        near = Math.max(near, Math.min(...ends))
        far = Math.min(far, Math.max(...ends))
    }
    if (far - near < HIDDEN_ROOM) return false

    const hits = []
    // A bit further, for what ends at the room's edge
    tree.cast(from, along, far + 1, (_t, at, isFront) => {
        hits.push({ at, isFront })
    })
    hits.sort((a, b) => a.at - b.at)
    // A lone side isn't of something solid
    let start = hits.length && !hits[0].isFront ? null : 0
    for (const { at, isFront } of hits) {
        if (!isFront) {
            start = at
        } else if (start !== null) {
            if (at - Math.max(start, near) >= HIDDEN_ROOM) return true
            start = null
        }
    }
    return start !== null && far - Math.max(start, near) >= HIDDEN_ROOM
}

/** Points all over a triangle, as how much of each corner they are */
function samplesOf(longest) {
    // One is enough for a tiny one
    const fewest = longest < 8 ? 1 : longest < 24 ? 2 : 3
    const steps = Math.min(10, Math.max(fewest, Math.ceil(longest / 32)))
    const samples = []
    for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps - i; j++) {
            const u = (i + 1 / 3) / steps
            const v = (j + 1 / 3) / steps
            samples.push([1 - u - v, u, v])
        }
    }
    return samples
}

/**
 * Where something behind a chamber's surface can be seen through the opening
 * the model makes in it. The rest of the surface is solid: it hides the
 * outside of what's in the opening.
 * @param {Float64Array} points - x, y and z of each vertex
 * @param {number} surface - The z of the surface; the room is above it
 * @returns {{isBehind: (triangle: number) => boolean, isOpen: (x: number, y: number, z: number, forward: number[]) => boolean}}
 *   isBehind: whether a triangle is all behind it; isOpen: whether a point
 *   that's not in front of it can be seen from a direction
 */
function openingIn(points, triangles, surface) {
    const z = (corner) => points[triangles[corner] * 3 + 2]
    const reachesBehind = (t) =>
        Math.min(z(t * 3), z(t * 3 + 1), z(t * 3 + 2)) < surface - 0.5
    const isBehind = (t) =>
        reachesBehind(t) &&
        Math.max(z(t * 3), z(t * 3 + 1), z(t * 3 + 2)) <= surface + 0.5
    const behind = []
    for (let t = 0; t < triangles.length / 3; t++) {
        if (!reachesBehind(t)) continue
        behind.push(
            [0, 1, 2].map((i) => {
                const vertex = triangles[t * 3 + i] * 3
                return [points[vertex], points[vertex + 1]]
            }),
        )
    }
    if (!behind.length) return { isBehind, isOpen: () => true }

    // A map of the surface, from where the model is behind it
    const low = [Infinity, Infinity]
    const high = [-Infinity, -Infinity]
    for (const point of behind.flat()) {
        for (let axis = 0; axis < 2; axis++) {
            low[axis] = Math.min(low[axis], point[axis])
            high[axis] = Math.max(high[axis], point[axis])
        }
    }
    const margin = 2
    const cell = Math.max(
        1,
        (high[0] - low[0]) / 1000,
        (high[1] - low[1]) / 1000,
    )
    const column = (x) => Math.floor((x - low[0]) / cell) + margin
    const row = (y) => Math.floor((y - low[1]) / cell) + margin
    const width = column(high[0]) + margin + 1
    const height = row(high[1]) + margin + 1
    const SOLID = 0
    const MODEL = 1
    const OUTSIDE = 2
    let map = new Uint8Array(width * height)
    for (const [a, b, c] of behind) {
        // Points closer than a cell, all over it
        const size = Math.max(
            Math.hypot(b[0] - a[0], b[1] - a[1]),
            Math.hypot(c[0] - a[0], c[1] - a[1]),
            Math.hypot(c[0] - b[0], c[1] - b[1]),
        )
        const steps = Math.max(1, Math.ceil((size / cell) * 1.5))
        for (let i = 0; i <= steps; i++) {
            for (let j = 0; j <= steps - i; j++) {
                const u = i / steps
                const v = j / steps
                const x = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])
                const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])
                map[row(y) * width + column(x)] = MODEL
            }
        }
    }
    // What the model surrounds is open too, like a shaft without a floor
    const left = [0]
    map[0] = OUTSIDE
    while (left.length) {
        const at = left.pop()
        const x = at % width
        for (const [next, inside] of [
            [at - 1, x > 0],
            [at + 1, x < width - 1],
            [at - width, at >= width],
            [at + width, at < width * (height - 1)],
        ]) {
            if (!inside || map[next] !== SOLID) continue
            map[next] = OUTSIDE
            left.push(next)
        }
    }
    // Not its rim, which the outside of the model is at
    for (let ring = 0; ring < 2; ring++) {
        const before = map
        map = before.slice()
        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                const at = y * width + x
                for (const row of [at - width, at, at + width]) {
                    if (
                        before[row - 1] === OUTSIDE ||
                        before[row] === OUTSIDE ||
                        before[row + 1] === OUTSIDE
                    ) {
                        map[at] = OUTSIDE
                    }
                }
            }
        }
    }

    const isOpen = (px, py, pz, forward) => {
        const rise = Math.max(0, surface - pz) / forward[2]
        const x = column(px + forward[0] * rise)
        const y = row(py + forward[1] * rise)
        if (x < 0 || y < 0 || x >= width || y >= height) return false
        return map[y * width + x] !== OUTSIDE
    }
    return { isBehind, isOpen }
}

/**
 * Which triangles of a mesh aren't its outside
 * @param {{positions: number[][], triangles: number[]}} mesh - Its triangles
 *   wind counter-clockwise, seen from their front
 * @param {(triangle: number) => boolean} isSeeThrough - Whether what's behind
 *   a triangle shows through it. Both of its sides count.
 * @param {number} surface - The z of the surface it's on; the chamber is over it
 * @returns {Promise<Uint8Array>} 1 for each that isn't
 */
async function findInside({ positions, triangles }, isSeeThrough, surface) {
    const count = triangles.length / 3
    const inside = new Uint8Array(count)
    if (count === 0) return inside
    const points = Float64Array.from(positions.flat())
    const low = [Infinity, Infinity, Infinity]
    const high = [-Infinity, -Infinity, -Infinity]
    for (const vertex of new Set(triangles)) {
        for (let axis = 0; axis < 3; axis++) {
            const value = points[vertex * 3 + axis]
            low[axis] = Math.min(low[axis], value)
            high[axis] = Math.max(high[axis], value)
        }
    }
    const seeThrough = Uint8Array.from({ length: count }, (_, triangle) =>
        isSeeThrough(triangle) ? 1 : 0,
    )
    const tree = new TriangleTree(points, triangles, (t) => !seeThrough[t])
    const squares = [0, 1].map((axis) => squaresOf(low[axis], high[axis]))
    const { eyes, start, end } = roomIn(tree, low, high, squares, surface)
    const room = [...squares, [start, end]]
    const isLow = high[2] < surface + ROOM_HEIGHT
    const opening = openingIn(points, triangles, surface)
    // What hid the last point from each, which likely hides the next too
    const blockers = new Int32Array(eyes.length).fill(-1)
    const corner = (t, i) => {
        const vertex = triangles[t * 3 + i] * 3
        return [points[vertex], points[vertex + 1], points[vertex + 2]]
    }

    const isHidden = (point, index, isBehind) => {
        const eye = eyes[index]
        const along = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]
        if (isBehind || point[2] < surface - 0.5) {
            const toEye = along.map((value) => -value)
            if (!opening.isOpen(...point, toEye)) return true
        }
        const end = 1 - SLACK / Math.max(SLACK, Math.hypot(...along))
        if (blockers[index] >= 0) {
            const at = tree.hit(blockers[index], eye, along)
            if (at >= 0 && at <= end && tree.isFront) return true
        }
        blockers[index] = -1
        tree.cast(eye, along, end, (t, _at, isFront) => {
            // The game doesn't draw its back
            if (!isFront) return false
            blockers[index] = t
            return true
        })
        return blockers[index] >= 0
    }

    const isInside = (t) => {
        const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)]
        const p = b.map((value, i) => value - a[i])
        const q = c.map((value, i) => value - a[i])
        const normal = [
            p[1] * q[2] - p[2] * q[1],
            p[2] * q[0] - p[0] * q[2],
            p[0] * q[1] - p[1] * q[0],
        ]
        const size = Math.hypot(...normal)
        const longest = Math.max(
            Math.hypot(...p),
            Math.hypot(...q),
            Math.hypot(...p.map((value, i) => value - q[i])),
        )
        const samples = samplesOf(longest).map((weights) =>
            [0, 1, 2].map(
                (i) =>
                    weights[0] * a[i] + weights[1] * b[i] + weights[2] * c[i],
            ),
        )
        const isBehind = opening.isBehind(t)

        // Only what hides the room is the outside: not the sides of a block,
        // of something low, or glass. Behind the surface, all of it does.
        // Looking down is for the edges of a roof.
        if (!isBehind) {
            if (seeThrough[t]) return true
            const inward = normal.map((value) => -value / Math.max(size, 1e-9))
            if (isLow && inward[2] < 0.7) return true
            const hiding = samples.filter((point) => {
                const from = point.map((value, i) => value + inward[i] * 0.1)
                return (
                    reachesRoom(tree, from, inward, room) ||
                    reachesRoom(tree, from, [0, 0, -1], room)
                )
            })
            if (hiding.length < samples.length / 2) return true
        }

        for (let index = 0; index < eyes.length; index++) {
            const eye = eyes[index]
            const over =
                (eye[0] - a[0]) * normal[0] +
                (eye[1] - a[1]) * normal[1] +
                (eye[2] - a[2]) * normal[2]
            if (!seeThrough[t] && over <= size * 1e-3) continue
            for (const point of samples) {
                if (!isHidden(point, index, isBehind)) return true
            }
        }
        return false
    }

    let lastPause = Date.now()
    for (let t = 0; t < count; t++) {
        if (isInside(t)) inside[t] = 1
        // It takes seconds, in Electron's main process
        if (Date.now() - lastPause > 30) {
            await new Promise((resolve) => setImmediate(resolve))
            lastPause = Date.now()
        }
    }
    return inside
}

module.exports = { findInside }
