// What the Puzzle Maker shows to turn or move an item: its rotation handle,
// from Portal 2's files, on a floor voxel with the item's editor model
import { useEffect, useMemo, useState } from "react"
import { Canvas } from "@react-three/fiber"
import {
    Bounds,
    GizmoHelper,
    GizmoViewport,
    OrbitControls,
} from "@react-three/drei"
import * as THREE from "three"
import { Box, CircularProgress, Typography } from "@mui/material"
import { buildObjModel, disposeModel } from "../../utils/objModel"

/** What each handle lets you do in the Puzzle Maker */
export const HANDLE_HINTS = {
    HANDLE_NONE: "Can't be turned or moved within its voxel.",
    HANDLE_4_DIRECTIONS: "Turns to face 4 directions, like pedestal buttons.",
    HANDLE_5_POSITIONS:
        "Moves to the middle or one of 4 sides of its voxel, like lasers.",
    HANDLE_6_POSITIONS:
        "Moves to one of 4 sides, or across the middle either way, like fizzlers.",
    HANDLE_8_POSITIONS: "Turns to 8 positions, like light strips.",
    HANDLE_36_DIRECTIONS: "Turns in 10° steps, like turrets.",
    HANDLE_CATAPULT: "Aims at a target, like faith plates.",
}

// Editor models sit on the floor of their voxel, 64 below its middle
const FLOOR = -64
// Like the Puzzle Maker: see-through handles, unlit (their material's
// self-lit), white with dark grey edges from their texture, on white tiles
// with a grey 32-unit grid, in a light grey room
const HANDLE_OPACITY = 0.6
const BACKGROUND = "#cfd1d1"
const TILE = "#f4f4f4"
const FINE_LINE = 0xcfcfcf
const VOXEL_LINE = 0x8e8e8e
// Floor voxels around the item's (rings reach past its own)
const FLOOR_VOXELS = 3
// Hammer's axis colours: X red, Y green, Z blue
const AXIS_COLORS = ["#e0453a", "#3fa34d", "#3a6fe0"]

/** A handle part (Hammer units, z up) as a three.js mesh on the floor */
function handleMesh(part, material) {
    const p = part.positions
    const positions = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) {
        positions[i] = p[i]
        positions[i + 1] = FLOOR + 0.5 + p[i + 2]
        positions[i + 2] = -p[i + 1]
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    if (part.uvs) {
        geometry.setAttribute(
            "uv",
            new THREE.BufferAttribute(new Float32Array(part.uvs), 2),
        )
    }
    geometry.setIndex(part.indices)
    geometry.computeVertexNormals()
    return new THREE.Mesh(geometry, material)
}

/** The floor: white tiles with the editor's 32- and 128-unit lines */
function Floor() {
    const size = 128 * FLOOR_VOXELS
    const grids = useMemo(() => {
        const fine = new THREE.GridHelper(size, size / 32, FINE_LINE, FINE_LINE)
        fine.position.y = FLOOR + 0.1
        const voxels = new THREE.GridHelper(
            size,
            FLOOR_VOXELS,
            VOXEL_LINE,
            VOXEL_LINE,
        )
        voxels.position.y = FLOOR + 0.2
        return [fine, voxels]
    }, [size])
    useEffect(
        () => () =>
            grids.forEach((grid) => {
                grid.geometry.dispose()
                grid.material.dispose()
            }),
        [grids],
    )
    return (
        <group>
            <mesh position={[0, FLOOR - 8, 0]}>
                <boxGeometry args={[size, 16, size]} />
                {/* Flat white, like the editor's, whatever the lighting */}
                <meshBasicMaterial color={TILE} />
            </mesh>
            {grids.map((grid, i) => (
                <primitive key={i} object={grid} />
            ))}
        </group>
    )
}

function Handle({ handle }) {
    const group = useMemo(() => {
        let map = null
        if (handle.texture) {
            map = new THREE.TextureLoader().load(handle.texture)
            map.colorSpace = THREE.SRGBColorSpace
        }
        const material = new THREE.MeshBasicMaterial({
            map,
            // Without the texture, its fill's white
            color: "#ffffff",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: HANDLE_OPACITY,
            // The item shows through it, and it through itself
            depthWrite: false,
        })
        const g = new THREE.Group()
        for (const part of handle.parts) g.add(handleMesh(part, material))
        return g
    }, [handle])
    useEffect(() => () => disposeModel(group), [group])
    return <primitive object={group} />
}

function ItemModel({ model }) {
    const object = useMemo(() => {
        try {
            return buildObjModel(model)
        } catch (error) {
            console.error("Couldn't show the item's editor model:", error)
            return null
        }
    }, [model])
    useEffect(() => () => disposeModel(object), [object])
    return object ? <primitive object={object} /> : null
}

/**
 * @param {{ itemId: string, handle: string }} props
 */
export default function HandlePreview({ itemId, handle }) {
    const shown = Boolean(handle) && handle !== "HANDLE_NONE"
    // The handle (from Portal 2's files), or why it can't be shown
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(false)
    // The item's model, fetched once per item, apart from the handle:
    // switching handles doesn't change it, and with its textures it can be
    // megabytes (the editor opens with the default handle, then the item's)
    const [model, setModel] = useState({ itemId: null, model: null })

    useEffect(() => {
        if (!shown || !itemId || model.itemId === itemId) return
        let cancelled = false
        window.package
            ?.getHandlePreview?.(itemId, null, true)
            .then((result) => {
                if (!cancelled) setModel({ itemId, model: result?.model ?? null })
            })
            .catch(() => {
                if (!cancelled) setModel({ itemId, model: null })
            })
        return () => {
            cancelled = true
        }
    }, [itemId, shown, model.itemId])

    useEffect(() => {
        if (!shown) {
            setData(null)
            return
        }
        let cancelled = false
        setLoading(true)
        window.package
            ?.getHandlePreview?.(itemId, handle, false)
            .then((result) => {
                if (!cancelled && result) setData(result)
            })
            .catch((error) => {
                if (!cancelled)
                    setData({ success: false, error: error.message })
            })
            .finally(() => {
                if (!cancelled) setLoading(false)
            })
        return () => {
            cancelled = true
        }
    }, [itemId, handle, shown])

    const hint = HANDLE_HINTS[handle]
    const itemModel = model.itemId === itemId ? model.model : null
    const error = data?.error

    return (
        <Box>
            {hint && (
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: shown ? 1 : 0 }}>
                    {hint}
                </Typography>
            )}
            {shown && (
                <Box
                    sx={{
                        position: "relative",
                        height: 220,
                        borderRadius: 1,
                        overflow: "hidden",
                        border: "1px solid #3a3a3a",
                        backgroundColor: BACKGROUND,
                    }}>
                    {data?.handle && (
                        <Canvas
                            camera={{
                                fov: 35,
                                near: 1,
                                far: 5000,
                                position: [170, 150, 230],
                            }}>
                            <ambientLight intensity={0.8} />
                            <directionalLight
                                position={[200, 400, 300]}
                                intensity={1.6}
                            />
                            <directionalLight
                                position={[-300, 200, -200]}
                                intensity={0.5}
                            />
                            <Floor />
                            {/* Framed on the item and its handle */}
                            <Bounds
                                fit
                                clip
                                observe
                                margin={1.1}
                                maxDuration={0}>
                                {itemModel && <ItemModel model={itemModel} />}
                                <Handle handle={data.handle} />
                            </Bounds>
                            {/* Which way's which, in Hammer's terms (z up) */}
                            <GizmoHelper
                                alignment="bottom-left"
                                margin={[36, 36]}>
                                {/* Turned so its Y and Z are Hammer's (the
                                    scene's -z and y); clicking an axis
                                    would turn the view by the unturned ones */}
                                <GizmoViewport
                                    rotation={[-Math.PI / 2, 0, 0]}
                                    axisColors={AXIS_COLORS}
                                    labelColor="#ffffff"
                                    hideNegativeAxes
                                    disabled
                                    scale={26}
                                />
                            </GizmoHelper>
                            <OrbitControls
                                enablePan={false}
                                minDistance={60}
                                maxDistance={3000}
                                makeDefault
                            />
                        </Canvas>
                    )}
                    {(loading || error) && !data?.handle && (
                        <Box
                            sx={{
                                position: "absolute",
                                inset: 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                p: 2,
                                textAlign: "center",
                            }}>
                            {loading ? (
                                <CircularProgress size={24} />
                            ) : (
                                <Typography
                                    variant="body2"
                                    sx={{ color: "#555" }}>
                                    {error}
                                </Typography>
                            )}
                        </Box>
                    )}
                </Box>
            )}
        </Box>
    )
}
