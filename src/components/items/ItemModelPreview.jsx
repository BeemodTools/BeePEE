// The item's editor model on the floor, with which way its axes point
import { useEffect, useMemo, useState } from "react"
import { Canvas } from "@react-three/fiber"
import {
    Bounds,
    GizmoHelper,
    GizmoViewport,
    Line,
    OrbitControls,
} from "@react-three/drei"
import * as THREE from "three"
import { Box } from "@mui/material"
import { buildObjModel, disposeModel } from "../../utils/objModel"

const VOXEL = 128
// Editor models sit on the floor of their voxel, 64 below its middle
const FLOOR = -VOXEL / 2
const FLOOR_VOXELS = 3
// Light, like the Puzzle Maker: some models are nearly black
const BACKGROUND = "#cfd1d1"
const FINE_LINE = 0xbdbfbf
const VOXEL_LINE = 0x8e8e8e
// Hammer's axis colours: X red, Y green, Z blue
const AXIS_COLORS = ["#e0453a", "#3fa34d", "#3a6fe0"]
// Where they point in the scene: Hammer's Y is its -z, and Z its y
const AXIS_ENDS = [
    [40, 0, 0],
    [0, 0, -40],
    [0, 40, 0],
]

/** The Puzzle Maker's 32- and 128-unit lines */
function Floor() {
    const grids = useMemo(() => {
        const size = VOXEL * FLOOR_VOXELS
        const fine = new THREE.GridHelper(size, size / 32, FINE_LINE, FINE_LINE)
        fine.position.y = FLOOR
        const voxels = new THREE.GridHelper(
            size,
            FLOOR_VOXELS,
            VOXEL_LINE,
            VOXEL_LINE,
        )
        voxels.position.y = FLOOR + 0.1
        return [fine, voxels]
    }, [])
    useEffect(
        () => () =>
            grids.forEach((grid) => {
                grid.geometry.dispose()
                grid.material.dispose()
            }),
        [grids],
    )
    return grids.map((grid, i) => <primitive key={i} object={grid} />)
}

/** The axes on the floor under the item's origin; they show through its model */
function Axes() {
    return AXIS_ENDS.map((end, i) => (
        <Line
            key={i}
            position={[0, FLOOR, 0]}
            points={[[0, 0, 0], end]}
            color={AXIS_COLORS[i]}
            lineWidth={3}
            depthTest={false}
            transparent
            renderOrder={1}
        />
    ))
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
 * @param {{ itemId: string }} props
 */
export default function ItemModelPreview({ itemId }) {
    const [loaded, setLoaded] = useState({ itemId: null, model: null })

    useEffect(() => {
        if (!itemId) return
        let cancelled = false
        window.package
            ?.getItemModel?.(itemId)
            .catch(() => null)
            .then((model) => {
                if (!cancelled) setLoaded({ itemId, model })
            })
        return () => {
            cancelled = true
        }
    }, [itemId])

    const model = loaded.itemId === itemId ? loaded.model : null

    return (
        <Box
            sx={{
                height: 220,
                borderRadius: 1,
                overflow: "hidden",
                border: "1px solid #3a3a3a",
                backgroundColor: BACKGROUND,
            }}>
            <Canvas
                camera={{
                    fov: 35,
                    near: 1,
                    far: 5000,
                    position: [170, 150, 230],
                }}>
                <ambientLight intensity={0.8} />
                <directionalLight position={[200, 400, 300]} intensity={1.6} />
                <directionalLight
                    position={[-300, 200, -200]}
                    intensity={0.5}
                />
                <Floor />
                {/* Framed on the item's voxel, model and axes */}
                <Bounds fit clip observe margin={1.1} maxDuration={0}>
                    <mesh
                        position={[0, FLOOR, 0]}
                        rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[VOXEL, VOXEL]} />
                        <meshBasicMaterial visible={false} />
                    </mesh>
                    {model && <ItemModel model={model} />}
                    <Axes />
                </Bounds>
                {/* Which way's which, in Hammer's terms (z up) */}
                <GizmoHelper alignment="bottom-left" margin={[36, 36]}>
                    {/* Turned so its Y and Z are Hammer's (the scene's -z and
                        y); clicking an axis would turn the view by the
                        unturned ones */}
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
        </Box>
    )
}
