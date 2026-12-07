/**
 * Finds the triangles of a model that can't be seen from outside it, like
 * the inside of a closed pipe. The model is drawn (its depth only) from all
 * around, from below too, and a triangle that's in front in any of those views
 * is one that's seen. When it's close, it counts as seen.
 */

/** How many directions it's looked at from */
const VIEWS = 600

/** The size of a view, in pixels, and the most pixels between checked points */
const SIZE = 1024
const CHECK_STEP = 6

/** How far behind what's in front still counts as seen, in pixels */
const SLACK = 1.5

/** Directions that are spread evenly over a sphere */
function directions(count) {
    const golden = Math.PI * (3 - Math.sqrt(5))
    return Array.from({ length: count }, (_, i) => {
        const z = 1 - (2 * i + 1) / count
        const radius = Math.sqrt(1 - z * z)
        return [radius * Math.cos(golden * i), radius * Math.sin(golden * i), z]
    })
}

/** Draw a triangle's depth where it's the nearest */
function drawDepth(depth, ax, ay, az, bx, by, bz, cx, cy, cz, area) {
    const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5))
    const maxX = Math.min(SIZE - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
    const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5))
    const maxY = Math.min(SIZE - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    if (minX > maxX || minY > maxY) return
    // How its depth and its edges change by a pixel
    const bStepX = (cy - ay) / area
    const bStepY = (ax - cx) / area
    const cStepX = (ay - by) / area
    const cStepY = (bx - ax) / area
    const zStepX = bStepX * (bz - az) + cStepX * (cz - az)
    for (let y = minY; y <= maxY; y++) {
        const px = minX + 0.5 - ax
        const py = y + 0.5 - ay
        let b = px * bStepX + py * bStepY
        let c = px * cStepX + py * cStepY
        let z = az + b * (bz - az) + c * (cz - az)
        for (let i = y * SIZE + minX; i <= y * SIZE + maxX; i++) {
            if (b >= 0 && c >= 0 && b + c <= 1 && z > depth[i]) depth[i] = z
            b += bStepX
            c += cStepX
            z += zStepX
        }
    }
}

/** Whether a point isn't behind all that's drawn around it */
function inFront(depth, x, y, z) {
    const centerX = Math.floor(x)
    const centerY = Math.floor(y)
    for (let py = centerY - 1; py <= centerY + 1; py++) {
        for (let px = centerX - 1; px <= centerX + 1; px++) {
            if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) return true
            if (z + SLACK >= depth[py * SIZE + px]) return true
        }
    }
    return false
}

/**
 * Which triangles of a mesh can be seen from outside it
 * @param {{positions: number[][], triangles: number[]}} mesh - Its triangles
 *   wind counter-clockwise, seen from their front
 * @param {(triangle: number) => boolean} isSeeThrough - Whether what's behind
 *   a triangle shows through it. Both of its sides count.
 * @returns {Promise<Uint8Array>} 1 for each that's seen
 */
async function findSeen({ positions, triangles }, isSeeThrough) {
    const count = triangles.length / 3
    const seen = new Uint8Array(count)
    if (count === 0) return seen
    const seeThrough = Uint8Array.from({ length: count }, (_, triangle) =>
        isSeeThrough(triangle) ? 1 : 0,
    )
    const points = Float64Array.from(positions.flat())

    // The sphere that's in view
    const used = new Set(triangles)
    const low = [Infinity, Infinity, Infinity]
    const high = [-Infinity, -Infinity, -Infinity]
    for (const vertex of used) {
        for (let axis = 0; axis < 3; axis++) {
            const value = points[vertex * 3 + axis]
            low[axis] = Math.min(low[axis], value)
            high[axis] = Math.max(high[axis], value)
        }
    }
    const center = low.map((value, axis) => (value + high[axis]) / 2)
    const radius = Math.hypot(...high.map((value, i) => value - center[i]))
    const scale = (SIZE - 4) / 2 / Math.max(radius, 1e-6)

    const depth = new Float32Array(SIZE * SIZE)
    const screen = new Float64Array(points.length)
    let lastPause = Date.now()
    for (const forward of directions(VIEWS)) {
        // Where every point is in this view; nearer is a larger depth
        const flat = Math.hypot(forward[0], forward[1])
        const right =
            flat > 1e-6 ? [-forward[1] / flat, forward[0] / flat, 0] : [1, 0, 0]
        const up = [
            forward[1] * right[2] - forward[2] * right[1],
            forward[2] * right[0] - forward[0] * right[2],
            forward[0] * right[1] - forward[1] * right[0],
        ]
        for (let i = 0; i < points.length; i += 3) {
            const x = points[i] - center[0]
            const y = points[i + 1] - center[1]
            const z = points[i + 2] - center[2]
            screen[i] =
                SIZE / 2 + scale * (x * right[0] + y * right[1] + z * right[2])
            screen[i + 1] =
                SIZE / 2 + scale * (x * up[0] + y * up[1] + z * up[2])
            screen[i + 2] =
                scale * (x * forward[0] + y * forward[1] + z * forward[2])
        }

        depth.fill(-Infinity)
        for (let triangle = 0; triangle < count; triangle++) {
            if (seeThrough[triangle]) continue
            const a = triangles[triangle * 3] * 3
            const b = triangles[triangle * 3 + 1] * 3
            const c = triangles[triangle * 3 + 2] * 3
            const area =
                (screen[b] - screen[a]) * (screen[c + 1] - screen[a + 1]) -
                (screen[c] - screen[a]) * (screen[b + 1] - screen[a + 1])
            // The game doesn't draw its back
            if (area <= 1e-9) continue
            drawDepth(
                depth,
                screen[a],
                screen[a + 1],
                screen[a + 2],
                screen[b],
                screen[b + 1],
                screen[b + 2],
                screen[c],
                screen[c + 1],
                screen[c + 2],
                area,
            )
        }

        for (let triangle = 0; triangle < count; triangle++) {
            if (seen[triangle]) continue
            const a = triangles[triangle * 3] * 3
            const b = triangles[triangle * 3 + 1] * 3
            const c = triangles[triangle * 3 + 2] * 3
            const abX = screen[b] - screen[a]
            const abY = screen[b + 1] - screen[a + 1]
            const acX = screen[c] - screen[a]
            const acY = screen[c + 1] - screen[a + 1]
            if (!seeThrough[triangle] && abX * acY - acX * abY <= 0) continue
            // Points all over it
            const size = Math.max(
                Math.hypot(abX, abY),
                Math.hypot(acX, acY),
                Math.hypot(acX - abX, acY - abY),
            )
            const steps = Math.max(2, Math.ceil(size / CHECK_STEP))
            for (let i = 0; i <= steps && !seen[triangle]; i++) {
                for (let j = 0; j <= steps - i; j++) {
                    const u = i / steps
                    const v = j / steps
                    const z =
                        screen[a + 2] +
                        u * (screen[b + 2] - screen[a + 2]) +
                        v * (screen[c + 2] - screen[a + 2])
                    const x = screen[a] + u * abX + v * acX
                    const y = screen[a + 1] + u * abY + v * acY
                    if (inFront(depth, x, y, z)) {
                        seen[triangle] = 1
                        break
                    }
                }
            }
        }

        // It takes seconds, in Electron's main process
        if (Date.now() - lastPause > 30) {
            await new Promise((resolve) => setImmediate(resolve))
            lastPause = Date.now()
        }
    }
    return seen
}

module.exports = { findSeen }
