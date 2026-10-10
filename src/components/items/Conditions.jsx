import { useState, useEffect, useMemo } from "react"
import {
    Box,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    List,
    ListItem,
    ListItemText,
    ListItemButton,
    Chip,
    Stack,
    Paper,
    Alert,
} from "@mui/material"
import {
    Add,
    Info,
    Error,
    Warning,
    AccountTree,
    PlayArrow,
    FileCopy,
} from "@mui/icons-material"
import {
    DndContext,
    closestCenter,
    pointerWithin,
    rectIntersection,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay,
} from "@dnd-kit/core"
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { everyBlock, fallbackOf, getAllBlockErrors } from "./blocks/validation"
import { BLOCK_DEFINITIONS } from "./blocks/definitions"
import SortableBlock from "./blocks/SortableBlock"
import { newRandomOption } from "./blocks/RandomBlock"
import { newSeed, withNewSeeds } from "./blocks/tests"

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
    const [activeId, setActiveId] = useState(null)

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

    // Helper function to find a block recursively
    const findBlockRecursive = (blockList, blockId) => {
        for (const block of blockList) {
            if (block.id === blockId) {
                return block
            }

            // Check child containers
            if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                const childContainers =
                    BLOCK_DEFINITIONS[block.type].childContainers || []
                for (const container of childContainers) {
                    if (block[container] && Array.isArray(block[container])) {
                        const found = findBlockRecursive(
                            block[container],
                            blockId,
                        )
                        if (found) return found
                    }
                }
            }
        }
        return null
    }

    // Helper function to delete a block recursively
    const deleteBlockRecursive = (blockList, blockId) => {
        return blockList.filter((block) => {
            if (block.id === blockId) return false

            // Also check child containers
            if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                const childContainers =
                    BLOCK_DEFINITIONS[block.type].childContainers || []
                for (const container of childContainers) {
                    if (block[container]) {
                        block[container] = deleteBlockRecursive(
                            block[container],
                            blockId,
                        )
                    }
                }
            }
            return true
        })
    }

    // Duplicate block
    const handleDuplicateBlock = (blockId) => {
        const blockToDuplicate = findBlockRecursive(blocks, blockId)
        if (!blockToDuplicate) return

        const clonedBlock = cloneBlockWithNewIds(blockToDuplicate)

        // Add the duplicated block right after the original block
        const addDuplicateToSameLevel = (blockList) => {
            const newBlockList = []
            for (let i = 0; i < blockList.length; i++) {
                const block = blockList[i]
                newBlockList.push(block)

                // If this is the block we want to duplicate, add the clone after it
                if (block.id === blockId) {
                    newBlockList.push(clonedBlock)
                } else if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                    // Check child containers recursively
                    const childContainers =
                        BLOCK_DEFINITIONS[block.type].childContainers || []
                    for (const container of childContainers) {
                        if (
                            block[container] &&
                            Array.isArray(block[container])
                        ) {
                            const foundInChildren = findBlockRecursive(
                                block[container],
                                blockId,
                            )
                            if (foundInChildren) {
                                block[container] = addDuplicateToSameLevel(
                                    block[container],
                                )
                            }
                        }
                    }
                }
            }
            return newBlockList
        }

        const updatedBlocks = addDuplicateToSameLevel(blocks)
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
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
            // Reduce activation delay for more responsive dragging
            activationConstraint: {
                distance: 8, // Only start dragging after moving 8px
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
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

        const updatedBlocks = [...blocks, newBlock]
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
        setAddDialogOpen(false)
    }

    const handleDeleteBlock = (blockId) => {
        const deleteBlockRecursive = (blockList) => {
            return blockList.filter((block) => {
                if (block.id === blockId) return false

                // Also check child containers
                if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                    const childContainers =
                        BLOCK_DEFINITIONS[block.type].childContainers || []
                    for (const container of childContainers) {
                        if (block[container]) {
                            block[container] = deleteBlockRecursive(
                                block[container],
                            )
                        }
                    }
                }
                return true
            })
        }

        const updatedBlocks = deleteBlockRecursive(blocks)
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
    }

    const handleUpdateBlock = (blockId, updatedBlock) => {
        const updateBlockRecursive = (blockList) => {
            return blockList.map((block) => {
                if (block.id === blockId) {
                    return updatedBlock
                }

                // Also check child containers
                if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                    const childContainers =
                        BLOCK_DEFINITIONS[block.type].childContainers || []
                    childContainers.forEach((container) => {
                        if (block[container]) {
                            block[container] = updateBlockRecursive(
                                block[container],
                            )
                        }
                    })
                }
                return block
            })
        }

        const updatedBlocks = updateBlockRecursive(blocks)
        setBlocks(updatedBlocks)
        onUpdateConditions(updatedBlocks)
    }

    const handleAddChildBlock = (parentBlockId, containerKey) => {
        // This function is kept for compatibility but won't be used
        // since we're using drag-and-drop instead of "Add Action" buttons
    }

    const handleDragStart = (event) => {
        setActiveId(event.active.id)
    }

    const handleDragEnd = (event) => {
        const { active, over } = event
        setActiveId(null)

        if (!over) return

        // Check if we're dropping into a droppable zone (IF block, If-Else block, or Switch case container)
        if (
            over.id &&
            (over.id.includes("-then") ||
                over.id.includes("-else") ||
                over.id.includes("-cases"))
        ) {
            const parentBlockId = over.id
                .replace("-then", "")
                .replace("-else", "")
                .replace("-cases", "")
            const draggedBlockId = active.id
            // A raw block is a whole condition: it stays at the top
            const dragged = findBlockRecursive(blocks, draggedBlockId)
            if (dragged?.type === "rawVbsp") return
            let containerType = "then"
            if (over.id.includes("-else")) {
                containerType = "else"
            } else if (over.id.includes("-cases")) {
                containerType = "cases"
            }

            // Find and remove the dragged block from wherever it currently is
            const findAndRemoveBlock = (blockList) => {
                for (let i = 0; i < blockList.length; i++) {
                    const block = blockList[i]

                    // Check if this is the block we're looking for
                    if (block.id === draggedBlockId) {
                        const removedBlock = blockList.splice(i, 1)[0]
                        return removedBlock
                    }

                    // Check child containers
                    if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                        const childContainers =
                            BLOCK_DEFINITIONS[block.type].childContainers || []
                        for (const container of childContainers) {
                            if (
                                block[container] &&
                                Array.isArray(block[container])
                            ) {
                                const found = findAndRemoveBlock(
                                    block[container],
                                )
                                if (found) return found
                            }
                        }
                    }
                }
                return null
            }

            // Add block to the target block
            const addBlockToContainer = (blockList, blockToAdd) => {
                return blockList.map((block) => {
                    if (block.id === parentBlockId) {
                        if (containerType === "then") {
                            return {
                                ...block,
                                thenBlocks: [
                                    ...(block.thenBlocks || []),
                                    blockToAdd,
                                ],
                            }
                        } else if (containerType === "else") {
                            return {
                                ...block,
                                elseBlocks: [
                                    ...(block.elseBlocks || []),
                                    blockToAdd,
                                ],
                            }
                        } else if (containerType === "cases") {
                            return {
                                ...block,
                                cases: [...(block.cases || []), blockToAdd],
                            }
                        }
                    }

                    // Check child containers
                    if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                        const childContainers =
                            BLOCK_DEFINITIONS[block.type].childContainers || []
                        for (const container of childContainers) {
                            if (block[container]) {
                                block[container] = addBlockToContainer(
                                    block[container],
                                    blockToAdd,
                                )
                            }
                        }
                    }
                    return block
                })
            }

            // First, find and remove the block from a copy
            const blocksCopy = JSON.parse(JSON.stringify(blocks)) // Deep copy
            const draggedBlock = findAndRemoveBlock(blocksCopy)

            if (draggedBlock) {
                // Then add it to the target block
                const updatedBlocks = addBlockToContainer(
                    blocksCopy,
                    draggedBlock,
                )
                setBlocks(updatedBlocks)
                onUpdateConditions(updatedBlocks)
            }
        }
        // Regular reordering within the same level
        else if (active.id !== over.id) {
            const oldIndex = blocks.findIndex((b) => b.id === active.id)
            const newIndex = blocks.findIndex((b) => b.id === over.id)

            if (oldIndex !== -1 && newIndex !== -1) {
                const updatedBlocks = arrayMove(blocks, oldIndex, newIndex)
                setBlocks(updatedBlocks)
                onUpdateConditions(updatedBlocks)
            }
        }
    }

    // Helper function to get all block IDs (including nested ones)
    const getAllBlockIds = (blockList) => {
        const ids = []
        blockList.forEach((block) => {
            ids.push(block.id)
            // Also include child blocks
            if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
                const childContainers =
                    BLOCK_DEFINITIONS[block.type].childContainers || []
                childContainers.forEach((container) => {
                    if (block[container]) {
                        ids.push(...getAllBlockIds(block[container]))
                    }
                })
            }
        })
        return ids
    }

    const categories = ["Logic", "Actions"]

    const getCategoryIcon = (category) => {
        switch (category) {
            case "Logic":
                return <AccountTree />
            case "Actions":
                return <PlayArrow />
            default:
                return <Info />
        }
    }

    return (
        <Box>
            <Box
                sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    mb: 2,
                }}>
                <Typography variant="h6">Conditions</Typography>
                <Box sx={{ display: "flex", gap: 1 }}>
                    <Button
                        variant="contained"
                        startIcon={<Add />}
                        disabled={Boolean(formData.conditionsError)}
                        onClick={() => setAddDialogOpen(true)}>
                        Add Block
                    </Button>
                    <Button
                        variant="outlined"
                        startIcon={<FileCopy />}
                        disabled={Boolean(formData.conditionsError)}
                        onClick={() => {
                            loadPrefabs()
                            setPrefabDialogOpen(true)
                        }}>
                        Add Prefab
                    </Button>
                </Box>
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
                                    detected. Click on the error badges to see
                                    details.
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

            {/* Blocks List */}
            {blocks.length > 0 ? (
                <DndContext
                    sensors={sensors}
                    collisionDetection={(args) => {
                        // First, check if we're over a droppable zone (higher priority)
                        const pointerIntersections = pointerWithin(args)
                        const dropZoneIntersections =
                            pointerIntersections.filter((intersection) => {
                                return (
                                    intersection.id &&
                                    (intersection.id.includes("-then") ||
                                        intersection.id.includes("-else") ||
                                        intersection.id.includes("-cases"))
                                )
                            })

                        if (dropZoneIntersections.length > 0) {
                            return dropZoneIntersections
                        }

                        // Otherwise, use rectangle intersection for better responsiveness
                        const rectIntersections = rectIntersection(args)
                        if (rectIntersections.length > 0) {
                            return rectIntersections
                        }

                        // Fallback to closest center
                        return closestCenter(args)
                    }}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}>
                    <SortableContext
                        items={getAllBlockIds(blocks)}
                        strategy={verticalListSortingStrategy}>
                        {blocks.map((block) => (
                            <SortableBlock
                                key={block.id}
                                block={block}
                                onUpdateBlock={handleUpdateBlock}
                                onDeleteBlock={handleDeleteBlock}
                                onAddChildBlock={handleAddChildBlock}
                                availableInstances={availableInstances}
                                availableVariables={availableVariables}
                                formData={blockData}
                                editingNames={editingNames}
                                blocks={blocks}
                                depth={0}
                                onDuplicateBlock={handleDuplicateBlock}
                            />
                        ))}
                    </SortableContext>

                    {/* Drag Overlay for better visual feedback */}
                    <DragOverlay>
                        {activeId ? (
                            <Box
                                sx={{
                                    opacity: 0.8,
                                    transform: "rotate(-2deg)",
                                    boxShadow: "0 8px 25px rgba(0, 0, 0, 0.4)",
                                    borderRadius: 2,
                                    border: "2px solid #d2b019ff",
                                    pointerEvents: "none",
                                }}>
                                {(() => {
                                    // Find the active block
                                    const findBlock = (blockList) => {
                                        for (const block of blockList) {
                                            if (block.id === activeId)
                                                return block

                                            // Check child containers
                                            if (
                                                BLOCK_DEFINITIONS[block.type]
                                                    ?.canContainChildren
                                            ) {
                                                const childContainers =
                                                    BLOCK_DEFINITIONS[
                                                        block.type
                                                    ].childContainers || []
                                                for (const container of childContainers) {
                                                    if (
                                                        block[container] &&
                                                        Array.isArray(
                                                            block[container],
                                                        )
                                                    ) {
                                                        const found = findBlock(
                                                            block[container],
                                                        )
                                                        if (found) return found
                                                    }
                                                }
                                            }
                                        }
                                        return null
                                    }

                                    const activeBlock = findBlock(blocks)
                                    return activeBlock ? (
                                        <Paper
                                            sx={{
                                                p: 2,
                                                backgroundColor: "#2a2d30",
                                                borderLeft: `4px solid ${
                                                    activeBlock.type === "if" ||
                                                    activeBlock.type ===
                                                        "ifElse" ||
                                                    activeBlock.type ===
                                                        "switchCase"
                                                        ? "#FF9800"
                                                        : activeBlock.type ===
                                                            "case"
                                                          ? "#E65100"
                                                          : "#9C27B0"
                                                }`,
                                            }}>
                                            <Typography
                                                variant="body2"
                                                sx={{ fontWeight: 600 }}>
                                                {activeBlock.displayName ||
                                                    activeBlock.type}
                                            </Typography>
                                        </Paper>
                                    ) : null
                                })()}
                            </Box>
                        ) : null}
                    </DragOverlay>
                </DndContext>
            ) : (
                <Paper
                    sx={{
                        p: 4,
                        textAlign: "center",
                        backgroundColor: "#2a2d30",
                        borderRadius: 2,
                        border: "2px dashed",
                        borderColor: "#555",
                    }}>
                    <Box sx={{ mb: 2 }}>
                        <AccountTree
                            sx={{
                                fontSize: 60,
                                color: "text.secondary",
                                mb: 2,
                            }}
                        />
                    </Box>
                    <Typography
                        variant="h6"
                        color="text.secondary"
                        gutterBottom>
                        No blocks configured
                    </Typography>
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mb: 3 }}>
                        Click "Add Block" to start building your conditional
                        logic
                    </Typography>
                    <Button
                        variant="outlined"
                        startIcon={<Add />}
                        disabled={Boolean(formData.conditionsError)}
                        onClick={() => setAddDialogOpen(true)}>
                        Create Your First Block
                    </Button>
                </Paper>
            )}

            {/* Add Block Dialog */}
            <Dialog
                open={addDialogOpen}
                onClose={() => setAddDialogOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{
                    sx: { borderRadius: 3 },
                }}>
                <DialogTitle sx={{ pb: 1 }}>
                    <Typography variant="h6" sx={{ fontWeight: 600 }}>
                        Add Block
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        Choose a block type to add to your configuration
                    </Typography>
                </DialogTitle>
                <DialogContent>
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
                            {categories.map((category) => (
                                <Chip
                                    key={category}
                                    label={category}
                                    icon={getCategoryIcon(category)}
                                    onClick={() =>
                                        setSelectedCategory(category)
                                    }
                                    color={
                                        selectedCategory === category
                                            ? "primary"
                                            : "default"
                                    }
                                    variant={
                                        selectedCategory === category
                                            ? "filled"
                                            : "outlined"
                                    }
                                    sx={{
                                        borderRadius: 2,
                                        backgroundColor:
                                            selectedCategory === category
                                                ? "#d2b019ff"
                                                : "#3a3a3a",
                                        color:
                                            selectedCategory === category
                                                ? "#000"
                                                : "#c3c7c9ff",
                                        "&:hover": {
                                            transform: "translateY(-1px)",
                                            boxShadow: 2,
                                            backgroundColor:
                                                selectedCategory === category
                                                    ? "#e6c34d"
                                                    : "#555",
                                        },
                                        transition: "all 0.2s ease-in-out",
                                    }}
                                />
                            ))}
                        </Stack>
                    </Box>

                    <List sx={{ pt: 0 }}>
                        {Object.entries(BLOCK_DEFINITIONS)
                            .filter(
                                ([key, block]) =>
                                    block.category === selectedCategory &&
                                    !block.hidden,
                            )
                            .map(([key, block]) => (
                                <ListItem
                                    key={key}
                                    disablePadding
                                    sx={{ mb: 1 }}>
                                    <ListItemButton
                                        onClick={() => handleAddBlock(key)}
                                        sx={{
                                            borderRadius: 2,
                                            border: "1px solid",
                                            borderColor: "#555",
                                            backgroundColor: "#2a2d30",
                                            "&:hover": {
                                                borderColor: "#d2b019ff",
                                                backgroundColor:
                                                    "rgba(210, 176, 25, 0.1)",
                                            },
                                            transition: "all 0.2s ease-in-out",
                                        }}>
                                        <ListItemText
                                            primary={
                                                <Box
                                                    sx={{
                                                        display: "flex",
                                                        alignItems: "center",
                                                        gap: 1,
                                                    }}>
                                                    {getCategoryIcon(
                                                        block.category,
                                                    )}
                                                    {block.displayName}
                                                </Box>
                                            }
                                            secondary={block.description}
                                        />
                                    </ListItemButton>
                                </ListItem>
                            ))}
                    </List>
                </DialogContent>
                <DialogActions sx={{ p: 3, pt: 1 }}>
                    <Button
                        onClick={() => setAddDialogOpen(false)}
                        variant="outlined">
                        Cancel
                    </Button>
                </DialogActions>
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
