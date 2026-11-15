import { useState, useEffect, useMemo, useRef } from "react"
import {
    Box,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    IconButton,
    List,
    ListItem,
    ListItemText,
    ListItemButton,
    Chip,
    Stack,
    Tab,
    Tabs,
    Alert,
} from "@mui/material"
import {
    Add,
    Close,
    Error,
    Warning,
    LibraryAdd,
    Rule,
} from "@mui/icons-material"
import {
    DndContext,
    KeyboardSensor,
    MeasuringStrategy,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay,
} from "@dnd-kit/core"
import { everyBlock, fallbackOf, getAllBlockErrors } from "./blocks/validation"
import { BLOCK_DEFINITIONS } from "./blocks/definitions"
import SortableBlock, { BlockView } from "./blocks/SortableBlock"
import { TestCardView } from "./blocks/TestSlot"
import { TypeTile } from "./blocks/card"
import { BlockWell } from "./blocks/wells"
import {
    DragState,
    dropReason,
    innermostWell,
    placement,
} from "./blocks/dragging"
import {
    findBlock,
    insertAfter,
    moveBlock,
    removeBlock,
    updateBlock,
} from "./blocks/blockTree"
import { BORDER, DIM, FAINT } from "./blocks/look"
import { newRandomOption } from "./blocks/RandomBlock"
import {
    conditionOf,
    insertTestAt,
    newSeed,
    pathWithout,
    removeTestAt,
    setTestAt,
    testAt,
    withCondition,
    withNewSeeds,
} from "./blocks/tests"

/** The Add Block dialog's tabs, and the sections of Actions' list */
const ADD_TABS = ["Logic", "Actions"]
const addable = (category) =>
    Object.entries(BLOCK_DEFINITIONS).filter(
        ([, definition]) =>
            definition.category === category && !definition.hidden,
    )

/**
 * A dragged test moved to a well of tests: an If's slot, an And's or Or's
 * tests (at an index), or a Not's. In the same If, the wells after it in
 * its And or Or move up once it's out.
 */
function moveTest(blocks, from, to, index) {
    const source = findBlock(blocks, from.ifId)
    const test = testAt(conditionOf(source), from.path)
    const put = (root, path) =>
        to.single
            ? setTestAt(root, path, test)
            : insertTestAt(root, path, index, test)
    if (from.ifId === to.ifId) {
        const rest = removeTestAt(conditionOf(source), from.path)
        return updateBlock(blocks, from.ifId, (block) =>
            withCondition(block, put(rest, pathWithout(to.path, from.path))),
        )
    }
    const taken = updateBlock(blocks, from.ifId, (block) =>
        withCondition(block, removeTestAt(conditionOf(block), from.path)),
    )
    return updateBlock(taken, to.ifId, (block) =>
        withCondition(block, put(conditionOf(block), to.path)),
    )
}

function Conditions({ item, formData, onUpdateConditions, editingNames = {} }) {
    const [addDialogOpen, setAddDialogOpen] = useState(false)
    const [blocks, setBlocks] = useState([])
    // The package's config groups (Package Config), for Get Config blocks:
    // read again when that window saves them
    const [configGroups, setConfigGroups] = useState(null)
    useEffect(() => {
        if (!item?.id) return undefined
        const read = async () => {
            try {
                const result = await window.package.getConfigGroups(item.id)
                if (!result?.success) throw new Error(result?.error)
                setConfigGroups(result.groups)
            } catch (error) {
                console.error(
                    `Failed to read the config groups of item "${item.name}"'s package:`,
                    error,
                )
                setConfigGroups([])
            }
        }
        read()
        return window.package.onConfigGroupsChanged?.(read)
    }, [item?.id])
    // The fixups the item's instances use ($names in their VMFs), for the
    // fixup fields: the instances it has in the editor (and ones added but
    // not saved yet), read again when they change or the window's back in
    // front (after editing one in Hammer). Not the ones Add Global Instance
    // blocks add: BEE2 adds those once per map, without the item's fixups.
    const [instanceFixups, setInstanceFixups] = useState([])
    const instanceSources = useMemo(() => {
        const key = (name) =>
            String(name ?? "")
                .replace(/\\/g, "/")
                .toLowerCase()
        const globals = new Set(
            everyBlock(blocks)
                .filter((block) => block?.type === "addGlobalEnt")
                .map((block) => key(block.instanceName)),
        )
        const all = Object.values(formData.instances ?? {}).filter(
            (instance) =>
                instance &&
                !instance._toRemove &&
                !globals.has(key(instance.Name)),
        )
        return JSON.stringify({
            names: all
                .filter((instance) => !instance._pending && instance.Name)
                .map((instance) => instance.Name),
            files: all
                .filter((instance) => instance._pending && instance._filePath)
                .map((instance) => instance._filePath),
        })
    }, [formData.instances, blocks])
    useEffect(() => {
        if (!item?.id) return undefined
        const { names, files } = JSON.parse(instanceSources)
        // A read for instances the item had before doesn't count
        let current = true
        const read = async () => {
            try {
                const result = await window.package.getInstanceFixups?.(
                    item.id,
                    names,
                    files,
                )
                if (!result?.success) throw new Error(result?.error)
                if (current) setInstanceFixups(result.fixups)
            } catch (error) {
                console.error(
                    `Failed to read the fixups of item "${item.name}"'s instances:`,
                    error,
                )
            }
        }
        read()
        window.addEventListener("focus", read)
        return () => {
            current = false
            window.removeEventListener("focus", read)
        }
    }, [item?.id, instanceSources])
    // The package's items, for Item in the Map tests
    const [packageItems, setPackageItems] = useState([])
    useEffect(() => {
        let current = true
        window.package
            .getCurrentItems?.()
            .then((items) => {
                if (current && Array.isArray(items)) {
                    setPackageItems(
                        items.map((each) => ({ id: each.id, name: each.name })),
                    )
                }
            })
            .catch((error) =>
                console.error("Failed to read the package's items:", error),
            )
        return () => {
            current = false
        }
    }, [])
    // What blocks are checked against: the item's, with the config groups,
    // its instances' fixups and the package's items
    const blockData = useMemo(
        () => ({ ...formData, configGroups, instanceFixups, packageItems }),
        [formData, configGroups, instanceFixups, packageItems],
    )
    // Get Config blocks reading the package's own widgets fall back to their
    // slots' defaults (fallbackOf): kept the same when Package Config's
    // change, or the block's slot does. All the blocks at once, as an update
    // of each would undo the others'.
    useEffect(() => {
        if (!Array.isArray(configGroups)) return
        let changed = false
        const withFallbacks = (list = []) =>
            list.map((block) => {
                if (!block || typeof block !== "object") return block
                let next = block
                if (block.type === "getConfig") {
                    const fallback = fallbackOf(block, { configGroups })
                    if (
                        fallback !== null &&
                        String(block.default ?? "") !== fallback
                    ) {
                        next = { ...block, default: fallback }
                        changed = true
                    }
                }
                for (const key of BLOCK_DEFINITIONS[block.type]
                    ?.childContainers ?? []) {
                    if (Array.isArray(block[key])) {
                        next = { ...next, [key]: withFallbacks(block[key]) }
                    }
                }
                return next
            })
        const updated = withFallbacks(blocks)
        if (!changed) return
        setBlocks(updated)
        onUpdateConditions(updated)
    }, [blocks, configGroups])
    const [selectedCategory, setSelectedCategory] = useState("Logic")
    // What's dragged, and where it would land (see blocks/dragging.js)
    const [drag, setDrag] = useState({ active: null, target: null })
    const dragTarget = useRef(null)
    const dragStart = useRef(null)

    // Prefab state
    const [prefabDialogOpen, setPrefabDialogOpen] = useState(false)
    const [prefabs, setPrefabs] = useState(null)
    const [selectedPrefabCategory, setSelectedPrefabCategory] = useState(0)
    const [loadingPrefabs, setLoadingPrefabs] = useState(false)

    // Generate unique ID for blocks
    const generateUniqueId = () => {
        return Date.now().toString(36) + Math.random().toString(36).substr(2)
    }

    // Load prefabs when dialog opens
    const loadPrefabs = async () => {
        if (prefabs) return // Already loaded
        setLoadingPrefabs(true)
        try {
            const result = await window.package.getVbspPrefabs()
            if (result.success) {
                setPrefabs(result.prefabs)
            } else {
                console.error("Failed to load prefabs:", result.error)
            }
        } catch (error) {
            console.error("Failed to load prefabs:", error)
        }
        setLoadingPrefabs(false)
    }

    // Helper function to recursively clone prefab block with new IDs
    const clonePrefabBlock = (block) => {
        const newBlock = {
            ...block,
            id: `${block.type}_${generateUniqueId()}`,
        }

        // Clone cases array for switchCase
        if (block.cases && Array.isArray(block.cases)) {
            newBlock.cases = block.cases.map((caseBlock) =>
                clonePrefabBlock(caseBlock),
            )
        }

        // Clone thenBlocks
        if (block.thenBlocks && Array.isArray(block.thenBlocks)) {
            newBlock.thenBlocks = block.thenBlocks.map((childBlock) =>
                clonePrefabBlock(childBlock),
            )
        }

        // Clone elseBlocks
        if (block.elseBlocks && Array.isArray(block.elseBlocks)) {
            newBlock.elseBlocks = block.elseBlocks.map((childBlock) =>
                clonePrefabBlock(childBlock),
            )
        }

        return newBlock
    }

    // Apply a prefab - add its blocks to the current blocks
    const applyPrefab = (prefab) => {
        if (!prefab.blocks || prefab.blocks.length === 0) return

        // Clone each block with new IDs
        const newBlocks = prefab.blocks.map((block) => clonePrefabBlock(block))

        // Add the new blocks to the existing blocks
        const updatedBlocks = [...blocks, ...newBlocks]
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
        setPrefabDialogOpen(false)
    }

    // Deep clone a block with new IDs
    const cloneBlockWithNewIds = (block) => {
        const newBlock = {
            ...block,
            id: generateUniqueId(),
        }
        // Seeds of its own: a copy rolls apart from the original
        if (block.seed) newBlock.seed = newSeed()
        if (block.condition) newBlock.condition = withNewSeeds(block.condition)

        // Clone child containers
        if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
            const childContainers =
                BLOCK_DEFINITIONS[block.type].childContainers || []
            for (const container of childContainers) {
                if (block[container] && Array.isArray(block[container])) {
                    newBlock[container] = block[container].map((childBlock) =>
                        cloneBlockWithNewIds(childBlock),
                    )
                }
            }
        }

        return newBlock
    }

    // The blocks, changed (and saved with the item)
    const changeBlocks = (updatedBlocks) => {
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
    }

    // A copy of a block (and the blocks in it), right after it
    const handleDuplicateBlock = (blockId) => {
        const original = findBlock(blocks, blockId)
        if (!original) return
        changeBlocks(
            insertAfter(blocks, blockId, cloneBlockWithNewIds(original)),
        )
    }

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (event) => {
            // Only handle shortcuts when not typing in an input
            if (
                event.target.tagName === "INPUT" ||
                event.target.tagName === "TEXTAREA"
            ) {
                return
            }

            if (event.ctrlKey || event.metaKey) {
                switch (event.key) {
                    case "d":
                        // Duplicate - for now, duplicate the first block as an example
                        // In a real implementation, you'd track which block is selected
                        if (blocks.length > 0) {
                            event.preventDefault()
                            handleDuplicateBlock(blocks[0].id)
                        }
                        break
                }
            }
        }

        document.addEventListener("keydown", handleKeyDown)
        return () => document.removeEventListener("keydown", handleKeyDown)
    }, [blocks, handleDuplicateBlock])

    const sensors = useSensors(
        useSensor(PointerSensor, {
            // Only start dragging after moving 8px
            activationConstraint: { distance: 8 },
        }),
        useSensor(KeyboardSensor),
    )

    // Get available instances from formData
    const availableInstances = formData?.instances
        ? Object.entries(formData.instances)
              .filter(([index, instance]) => !instance._toRemove)
              .map(([index, instance]) => ({
                  ...instance,
                  index,
              }))
        : []

    // BEE2 system variables - these are built-in and always available
    const bee2SystemVariables = [
        {
            displayName: "Connection Count",
            fixupName: "$connectioncount",
            type: "number",
            description:
                "Number of items connected to this item's input. Use to detect if item has connections (0 = no connections).",
            isSystemVariable: true,
        },
        {
            displayName: "Rotation",
            fixupName: "$rotation",
            type: "number",
            description: "Rotation of the item in degrees",
            isSystemVariable: true,
        },
        {
            displayName: "Angle",
            fixupName: "$angle",
            type: "number",
            description: "Simplified rotation angle",
            isSystemVariable: true,
        },
        {
            displayName: "Is Coop",
            fixupName: "$is_coop",
            type: "boolean",
            description: "True in cooperative maps",
            isSystemVariable: true,
        },
        {
            displayName: "Is Preview",
            fixupName: "$is_preview",
            type: "boolean",
            description: "True if preview mode is active (only when testing)",
            isSystemVariable: true,
        },
        {
            displayName: "Portal Gun On/Off",
            fixupName: "$portalgun_onoff",
            type: "boolean",
            description: "Tells compiler to add portalgun manager script",
            isSystemVariable: true,
        },
        {
            displayName: "Needs Portal Manager",
            fixupName: "$needs_portalman",
            type: "boolean",
            description: "Forces portal manager logic (even in coop)",
            isSystemVariable: true,
        },
        {
            displayName: "Dual Portal",
            fixupName: "$dual_portal",
            type: "boolean",
            description: "True if the player gets both portals",
            isSystemVariable: true,
        },
        {
            displayName: "Color",
            fixupName: "$color",
            type: "enum",
            enumValues: {
                white: "White",
                black: "Black",
            },
            description: "Current color theme (white or black)",
            isSystemVariable: true,
        },
    ]

    // Get available variables from formData (user-added variables only)
    const userVariables = formData.variables
        ? Array.isArray(formData.variables)
            ? formData.variables.map((variable) => ({
                  displayName: variable.displayName || variable.fixupName,
                  fixupName: variable.fixupName,
                  type: variable.type,
                  enumValues: variable.enumValues,
                  description: variable.description,
                  isSystemVariable: false,
              }))
            : // If it's an object, convert to array
              Object.values(formData.variables).map((variable) => ({
                  displayName: variable.displayName || variable.fixupName,
                  fixupName: variable.fixupName,
                  type: variable.type,
                  enumValues: variable.enumValues,
                  description: variable.description,
                  isSystemVariable: false,
              }))
        : []

    // Combine user variables with BEE2 system variables (BEE2 variables come last)
    const availableVariables = [...userVariables, ...bee2SystemVariables]

    // The item's blocks (its VBSP config's conditions are raw blocks)
    useEffect(() => {
        setBlocks(Array.isArray(formData.blocks) ? formData.blocks : [])
    }, [formData.blocks])

    const handleAddBlock = (blockType) => {
        const blockDef = BLOCK_DEFINITIONS[blockType]
        const newBlock = {
            id: `block_${Date.now()}`,
            type: blockType,
            displayName: blockDef.displayName,
            ...(blockType === "getConfig"
                ? {
                      variable: "",
                      group: "",
                      widget: "",
                      timer: "",
                      matchVariable: "$timer_delay",
                      default: "",
                  }
                : {}),
            // Initialize child containers if the block can contain children
            ...(blockDef.canContainChildren && blockDef.childContainers
                ? blockDef.childContainers.reduce((acc, container) => {
                      acc[container] = []
                      return acc
                  }, {})
                : {}),
            // An empty test slot
            ...(blockType === "if" ? { condition: null } : {}),
            ...(blockType === "random"
                ? {
                      chance: "100",
                      seed: newSeed(),
                      options: [newRandomOption(), newRandomOption()],
                  }
                : {}),
            ...(blockType === "randomNumber"
                ? {
                      variable: "",
                      min: "0",
                      max: "10",
                      decimal: false,
                      seed: newSeed(),
                  }
                : {}),
            ...(blockType === "operation"
                ? { variable: "", formula: "", numbers: "float" }
                : {}),
            ...(blockType === "error" ? { message: "" } : {}),
        }

        changeBlocks([...blocks, newBlock])
        setAddDialogOpen(false)
    }

    const handleDeleteBlock = (blockId) =>
        changeBlocks(removeBlock(blocks, blockId))

    const handleUpdateBlock = (blockId, updatedBlock) =>
        changeBlocks(updateBlock(blocks, blockId, () => updatedBlock))

    // Dragging: where it would land is the innermost well under the cursor
    // that takes it, at the cursor's height (see blocks/dragging.js)
    const endDrag = () => {
        dragTarget.current = null
        dragStart.current = null
        setDrag({ active: null, target: null })
    }

    const handleDragStart = ({ active, activatorEvent }) => {
        dragStart.current =
            activatorEvent && "clientY" in activatorEvent
                ? activatorEvent.clientY
                : null
        dragTarget.current = null
        setDrag({ active: active.data.current, target: null })
    }

    const handleDragMove = ({ active, over, delta }) => {
        let target = null
        if (over) {
            const well = over.data.current
            const y =
                dragStart.current !== null
                    ? dragStart.current + delta.y
                    : (active.rect.current.translated?.top ?? 0) + 24
            const { index, line } = placement(over.id, y, active.id)
            target = {
                id: over.id,
                well,
                index,
                line: well.single ? null : line,
                reason: dropReason(well, active.data.current),
            }
        }
        const last = dragTarget.current
        if (
            last?.id === target?.id &&
            last?.index === target?.index &&
            last?.line === target?.line
        ) {
            return
        }
        dragTarget.current = target
        setDrag({ active: active.data.current, target })
    }

    const handleDragEnd = ({ active }) => {
        const target = dragTarget.current
        const dragged = active.data.current
        endDrag()
        if (!target || target.reason) return
        if (dragged.kind === "block") {
            changeBlocks(
                moveBlock(blocks, active.id, {
                    owner: target.well.owner,
                    container: target.well.container,
                    index: target.index,
                }),
            )
        } else if (dragged.kind === "test") {
            changeBlocks(moveTest(blocks, dragged, target.well, target.index))
        }
    }

    // What the dragged card's copy shows: its header
    const lifted = (() => {
        const active = drag.active
        if (active?.kind === "block") {
            return (
                <BlockView
                    block={findBlock(blocks, active.block.id) ?? active.block}
                    lifted
                    availableInstances={availableInstances}
                    availableVariables={availableVariables}
                    formData={blockData}
                    editingNames={editingNames}
                    blocks={blocks}
                />
            )
        }
        if (active?.kind === "test") {
            const owner = findBlock(blocks, active.ifId)
            const test = owner && testAt(conditionOf(owner), active.path)
            if (!test) return null
            return (
                <TestCardView
                    slot={{
                        ifId: active.ifId,
                        root: conditionOf(owner),
                        onChange: () => {},
                        ctx: { availableVariables, formData: blockData },
                    }}
                    path={active.path}
                    test={test}
                    lifted
                />
            )
        }
        return null
    })()

    return (
        <Box>
            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mb: 2,
                }}>
                <Typography sx={{ flex: 1, fontSize: 20, fontWeight: 500 }}>
                    Conditions
                </Typography>
                <Button
                    variant="contained"
                    startIcon={<Add />}
                    disabled={Boolean(formData.conditionsError)}
                    onClick={() => setAddDialogOpen(true)}
                    sx={{ fontWeight: 600, color: "#1d1e1f" }}>
                    Add Block
                </Button>
                <Button
                    variant="outlined"
                    startIcon={<LibraryAdd />}
                    disabled={Boolean(formData.conditionsError)}
                    onClick={() => {
                        loadPrefabs()
                        setPrefabDialogOpen(true)
                    }}
                    sx={{
                        fontWeight: 600,
                        borderColor: "rgba(210, 176, 25, 0.5)",
                    }}>
                    Add Prefab
                </Button>
            </Box>

            {formData.conditionsError && (
                <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>
                    {formData.conditionsError}
                </Alert>
            )}

            {blocks.some((block) => block.type === "rawVbsp") && (
                <Alert severity="info" sx={{ mb: 3, borderRadius: 2 }}>
                    Raw VBSP blocks are conditions from the item's
                    vbsp_config.cfg that BeePEE has no blocks for. They're
                    written back exactly as they were, and you can move or
                    delete them.
                </Alert>
            )}

            {/* Error Summary */}
            {(() => {
                const allErrors = getAllBlockErrors(
                    blocks,
                    blocks,
                    availableVariables,
                    blockData,
                )
                if (allErrors.length === 0) return null

                const totalErrors = allErrors.reduce(
                    (sum, block) =>
                        sum +
                        block.errors.filter((e) => e.type === "error").length,
                    0,
                )
                const totalWarnings = allErrors.reduce(
                    (sum, block) =>
                        sum +
                        block.errors.filter((e) => e.type === "warning").length,
                    0,
                )

                return (
                    <Alert
                        severity={totalErrors > 0 ? "error" : "warning"}
                        sx={{
                            mb: 3,
                            borderRadius: 2,
                            "& .MuiAlert-message": {
                                width: "100%",
                            },
                        }}>
                        <Box
                            sx={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                width: "100%",
                            }}>
                            <Box>
                                <Typography
                                    variant="subtitle2"
                                    sx={{ fontWeight: 600, mb: 0.5 }}>
                                    Configuration Issues Found
                                </Typography>
                                <Typography variant="body2">
                                    {totalErrors > 0 &&
                                        `${totalErrors} error${totalErrors !== 1 ? "s" : ""}`}
                                    {totalErrors > 0 &&
                                        totalWarnings > 0 &&
                                        ", "}
                                    {totalWarnings > 0 &&
                                        `${totalWarnings} warning${totalWarnings !== 1 ? "s" : ""}`}{" "}
                                    detected. Hover a block's badges to see
                                    them.
                                </Typography>
                            </Box>
                            <Box
                                sx={{
                                    display: "flex",
                                    gap: 1,
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                }}>
                                {totalErrors > 0 && (
                                    <Chip
                                        icon={<Error fontSize="small" />}
                                        label={`${totalErrors} Error${totalErrors !== 1 ? "s" : ""}`}
                                        size="small"
                                        color="error"
                                        variant="filled"
                                    />
                                )}
                                {totalWarnings > 0 && (
                                    <Chip
                                        icon={<Warning fontSize="small" />}
                                        label={`${totalWarnings} Warning${totalWarnings !== 1 ? "s" : ""}`}
                                        size="small"
                                        color="warning"
                                        variant="filled"
                                    />
                                )}
                            </Box>
                        </Box>
                    </Alert>
                )
            })()}

            {/* The blocks: dragged by their handles, to where the gold line
                shows in the well under the cursor */}
            {blocks.length > 0 ? (
                <DndContext
                    sensors={sensors}
                    collisionDetection={innermostWell}
                    measuring={{
                        droppable: { strategy: MeasuringStrategy.Always },
                    }}
                    onDragStart={handleDragStart}
                    // A move's event has the well it was over before it,
                    // so a new well's comes with onDragOver
                    onDragMove={handleDragMove}
                    onDragOver={handleDragMove}
                    onDragEnd={handleDragEnd}
                    onDragCancel={endDrag}>
                    <DragState.Provider value={drag}>
                        <BlockWell
                            root
                            owner="root"
                            container="blocks"
                            blocks={blocks}
                            renderChildren={(list) =>
                                list.map((block) => (
                                    <SortableBlock
                                        key={block.id}
                                        block={block}
                                        onUpdateBlock={handleUpdateBlock}
                                        onDeleteBlock={handleDeleteBlock}
                                        onDuplicateBlock={handleDuplicateBlock}
                                        availableInstances={availableInstances}
                                        availableVariables={availableVariables}
                                        formData={blockData}
                                        editingNames={editingNames}
                                        blocks={blocks}
                                    />
                                ))
                            }
                        />
                    </DragState.Provider>
                    <DragOverlay dropAnimation={null}>{lifted}</DragOverlay>
                </DndContext>
            ) : (
                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 2,
                        p: 4,
                        textAlign: "center",
                    }}>
                    <Rule
                        sx={{
                            fontSize: 48,
                            color: "text.secondary",
                            opacity: 0.5,
                        }}
                    />
                    <Typography variant="h6" color="text.secondary">
                        No Conditions Yet
                    </Typography>
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mb: 2 }}>
                        Add your first block using the buttons above
                    </Typography>
                    <Button
                        variant="contained"
                        startIcon={<Add />}
                        disabled={Boolean(formData.conditionsError)}
                        onClick={() => setAddDialogOpen(true)}>
                        Add First Block
                    </Button>
                </Box>
            )}

            {/* Add Block: Logic and Actions, actions by what they change */}
            <Dialog
                open={addDialogOpen}
                onClose={() => setAddDialogOpen(false)}
                maxWidth={false}
                PaperProps={{ sx: { width: 464, borderRadius: "12px" } }}>
                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        pt: 2,
                        pr: 2,
                        pb: 1,
                        pl: 3,
                    }}>
                    <Typography sx={{ flex: 1, fontSize: 20, fontWeight: 500 }}>
                        Add Block
                    </Typography>
                    <IconButton
                        aria-label="Close"
                        onClick={() => setAddDialogOpen(false)}
                        sx={{ color: DIM }}>
                        <Close sx={{ fontSize: 20 }} />
                    </IconButton>
                </Box>
                <Tabs
                    value={selectedCategory}
                    onChange={(event, next) => setSelectedCategory(next)}
                    sx={{
                        px: 2,
                        minHeight: 48,
                        borderBottom: `1px solid ${BORDER}`,
                        "& .MuiTabs-indicator": { height: 2, borderRadius: 0 },
                    }}>
                    {ADD_TABS.map((tab) => (
                        <Tab
                            key={tab}
                            value={tab}
                            label={
                                <Box sx={{ display: "flex", gap: 1 }}>
                                    {tab}
                                    <Box
                                        component="span"
                                        sx={{ fontWeight: 400, opacity: 0.7 }}>
                                        {addable(tab).length}
                                    </Box>
                                </Box>
                            }
                            sx={{
                                minHeight: 48,
                                px: 2,
                                fontSize: 14,
                                color: DIM,
                            }}
                        />
                    ))}
                </Tabs>
                <Box
                    sx={{
                        p: 1,
                        display: "flex",
                        flexDirection: "column",
                        maxHeight: "60vh",
                        overflowY: "auto",
                    }}>
                    {addable(selectedCategory).map(
                        ([type, definition], i, all) => (
                            <Box key={type}>
                                {definition.section &&
                                    definition.section !==
                                        all[i - 1]?.[1].section && (
                                        <Typography
                                            sx={{
                                                px: 1.5,
                                                pt: i === 0 ? 1 : 1.5,
                                                pb: 0.5,
                                                fontSize: 12,
                                                fontWeight: 600,
                                                letterSpacing: "0.5px",
                                                textTransform: "uppercase",
                                                color: FAINT,
                                            }}>
                                            {definition.section}
                                        </Typography>
                                    )}
                                <ListItemButton
                                    onClick={() => handleAddBlock(type)}
                                    sx={{
                                        gap: 1.5,
                                        py: 1,
                                        px: 1.5,
                                        borderRadius: "8px",
                                        "&:hover": {
                                            bgcolor:
                                                "rgba(255, 255, 255, 0.06)",
                                        },
                                    }}>
                                    <TypeTile
                                        kind={definition.kind}
                                        icon={definition.icon}
                                        size={32}
                                    />
                                    <ListItemText
                                        primary={definition.name}
                                        secondary={definition.summary}
                                        sx={{ my: 0 }}
                                        slotProps={{
                                            primary: {
                                                fontSize: 14,
                                                fontWeight: 600,
                                            },
                                            secondary: {
                                                fontSize: 12,
                                                lineHeight: "16px",
                                                color: DIM,
                                            },
                                        }}
                                    />
                                </ListItemButton>
                            </Box>
                        ),
                    )}
                </Box>
                <Box
                    sx={{
                        display: "flex",
                        justifyContent: "flex-end",
                        pt: 1,
                        px: 2,
                        pb: 2,
                        borderTop: `1px solid ${BORDER}`,
                    }}>
                    <Button onClick={() => setAddDialogOpen(false)}>
                        Cancel
                    </Button>
                </Box>
            </Dialog>

            {/* Add Prefab Dialog */}
            <Dialog
                open={prefabDialogOpen}
                onClose={() => setPrefabDialogOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{
                    sx: { borderRadius: 3 },
                }}>
                <DialogTitle sx={{ pb: 1 }} component="div">
                    <Typography
                        variant="h6"
                        component="div"
                        sx={{ fontWeight: 600 }}>
                        Add Prefab
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        Choose a pre-built condition template to add
                    </Typography>
                </DialogTitle>
                <DialogContent>
                    {loadingPrefabs ? (
                        <Box
                            sx={{
                                display: "flex",
                                justifyContent: "center",
                                py: 4,
                            }}>
                            <Typography color="text.secondary">
                                Loading prefabs...
                            </Typography>
                        </Box>
                    ) : prefabs ? (
                        <>
                            <Box sx={{ mb: 3 }}>
                                <Typography
                                    variant="subtitle2"
                                    gutterBottom
                                    sx={{ mb: 2 }}>
                                    Select Category
                                </Typography>
                                <Stack
                                    direction="row"
                                    spacing={1}
                                    sx={{ flexWrap: "wrap", gap: 1 }}>
                                    {prefabs.categories.map(
                                        (category, index) => (
                                            <Chip
                                                key={category.name}
                                                label={category.name}
                                                onClick={() =>
                                                    setSelectedPrefabCategory(
                                                        index,
                                                    )
                                                }
                                                color={
                                                    selectedPrefabCategory ===
                                                    index
                                                        ? "primary"
                                                        : "default"
                                                }
                                                variant={
                                                    selectedPrefabCategory ===
                                                    index
                                                        ? "filled"
                                                        : "outlined"
                                                }
                                                sx={{
                                                    borderRadius: 2,
                                                    backgroundColor:
                                                        selectedPrefabCategory ===
                                                        index
                                                            ? "#d2b019ff"
                                                            : "#3a3a3a",
                                                    color:
                                                        selectedPrefabCategory ===
                                                        index
                                                            ? "#000"
                                                            : "#c3c7c9ff",
                                                    "&:hover": {
                                                        transform:
                                                            "translateY(-1px)",
                                                        boxShadow: 2,
                                                        backgroundColor:
                                                            selectedPrefabCategory ===
                                                            index
                                                                ? "#e6c34d"
                                                                : "#555",
                                                    },
                                                    transition:
                                                        "all 0.2s ease-in-out",
                                                }}
                                            />
                                        ),
                                    )}
                                </Stack>
                            </Box>

                            {prefabs.categories[selectedPrefabCategory] && (
                                <>
                                    <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{ mb: 2 }}>
                                        {
                                            prefabs.categories[
                                                selectedPrefabCategory
                                            ].description
                                        }
                                    </Typography>
                                    <List sx={{ pt: 0 }}>
                                        {prefabs.categories[
                                            selectedPrefabCategory
                                        ].prefabs.map((prefab) => (
                                            <ListItem
                                                key={prefab.id}
                                                disablePadding
                                                sx={{ mb: 1 }}>
                                                <ListItemButton
                                                    onClick={() =>
                                                        applyPrefab(prefab)
                                                    }
                                                    sx={{
                                                        borderRadius: 2,
                                                        border: "1px solid",
                                                        borderColor: "#555",
                                                        backgroundColor:
                                                            "#2a2d30",
                                                        "&:hover": {
                                                            borderColor:
                                                                "#d2b019ff",
                                                            backgroundColor:
                                                                "rgba(210, 176, 25, 0.1)",
                                                        },
                                                        transition:
                                                            "all 0.2s ease-in-out",
                                                    }}>
                                                    <ListItemText
                                                        primary={
                                                            <Typography
                                                                variant="subtitle2"
                                                                sx={{
                                                                    fontWeight: 600,
                                                                }}>
                                                                {prefab.name}
                                                            </Typography>
                                                        }
                                                        secondary={
                                                            <Typography
                                                                variant="body2"
                                                                color="text.secondary">
                                                                {
                                                                    prefab.description
                                                                }
                                                            </Typography>
                                                        }
                                                    />
                                                </ListItemButton>
                                            </ListItem>
                                        ))}
                                    </List>
                                </>
                            )}
                        </>
                    ) : (
                        <Box sx={{ py: 4, textAlign: "center" }}>
                            <Typography color="error">
                                Failed to load prefabs
                            </Typography>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ p: 3, pt: 1 }}>
                    <Button
                        onClick={() => setPrefabDialogOpen(false)}
                        variant="outlined">
                        Cancel
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    )
}

export default Conditions
