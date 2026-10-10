import {
    Box,
    Typography,
    TextField,
    IconButton,
    Chip,
    Tooltip,
    Paper,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
    Grid,
} from "@mui/material"
import {
    Add,
    DragIndicator,
    Delete,
    CheckCircle,
    Category,
    Functions,
    AccountTree,
    SwapHoriz,
    AddCircleOutline,
    Code,
    SwapVert,
    Hive,
    HelpOutline,
    FileCopy,
    Tune,
    Casino,
    Numbers,
    Calculate,
    ReportProblem,
} from "@mui/icons-material"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { validateBlock } from "./validation"
import { ErrorBadge, DroppableZone } from "./parts"
import { BLOCK_DEFINITIONS } from "./definitions"
import IfBlock from "./IfBlock"
import RandomBlock from "./RandomBlock"
import RandomNumberBlock from "./RandomNumberBlock"
import MathBlock from "./MathBlock"
import ShowErrorBlock from "./ShowErrorBlock"
import ChangeInstanceBlock from "./ChangeInstanceBlock"
import AddOverlayBlock from "./AddOverlayBlock"
import AddGlobalInstanceBlock from "./AddGlobalInstanceBlock"
import OffsetInstanceBlock from "./OffsetInstanceBlock"
import DebugBlock from "./DebugBlock"
import SetInstVarBlock from "./SetInstVarBlock"
import GetConfigBlock from "./GetConfigBlock"
import RawVbspBlock from "./RawVbspBlock"
import RandomSelectionBlock from "./RandomSelectionBlock"
import CaseBlock from "./CaseBlock"
import SwitchCaseBlock from "./SwitchCaseBlock"

function SortableBlock({
    block,
    onUpdateBlock,
    onDeleteBlock,
    onAddChildBlock,
    availableInstances,
    availableVariables,
    formData,
    editingNames = {},
    depth = 0,
    blocks = [],
    onDuplicateBlock,
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: block.id })

    // Get validation errors for this block
    const blockErrors = validateBlock(
        block,
        blocks,
        availableVariables,
        formData,
    )
    const hasErrors = blockErrors.length > 0
    const hasErrorType = blockErrors.some((e) => e.type === "error")

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.8 : 1,
    }

    const handleUpdateProperty = (property, value) => {
        onUpdateBlock(block.id, { ...block, [property]: value })
    }

    // The blocks in one of this block's containers
    const renderChildren = (list = []) =>
        list.map((child) => (
            <SortableBlock
                key={child.id}
                block={child}
                onUpdateBlock={onUpdateBlock}
                onDeleteBlock={onDeleteBlock}
                onAddChildBlock={onAddChildBlock}
                availableInstances={availableInstances}
                availableVariables={availableVariables}
                formData={formData}
                editingNames={editingNames}
                blocks={blocks}
                depth={depth + 1}
                onDuplicateBlock={onDuplicateBlock}
            />
        ))

    const handleAddChild = (containerKey) => {
        onAddChildBlock(block.id, containerKey)
    }

    const getBlockIcon = (blockType) => {
        switch (blockType) {
            case "if":
                return <AccountTree fontSize="small" />
            case "switchCase":
                return <Category fontSize="small" />
            case "case":
                return <Code fontSize="small" />
            case "changeInstance":
                return <SwapHoriz fontSize="small" />
            case "randomSelection":
                return <Hive fontSize="small" />
            case "addOverlay":
                return <AddCircleOutline fontSize="small" />
            case "addGlobalEnt":
                return <Add fontSize="small" />
            case "ifElse":
                return <AccountTree fontSize="small" />
            case "offsetInstance":
                return <Category fontSize="small" />
            case "mapInstVar":
                return <Functions fontSize="small" />
            case "debug":
                return <Category fontSize="small" />
            case "setInstVar":
                return <SwapVert fontSize="small" />
            case "getConfig":
                return <Tune fontSize="small" />
            case "random":
                return <Casino fontSize="small" />
            case "randomNumber":
                return <Numbers fontSize="small" />
            case "operation":
                return <Calculate fontSize="small" />
            case "error":
                return <ReportProblem fontSize="small" />
            default:
                return <Category fontSize="small" />
        }
    }

    const getBlockColor = (blockType) => {
        // Logic blocks use orange color family
        const logicColors = {
            if: "#FF9800", // Orange - If condition
            ifElse: "#FF9800", // Orange - If-Else condition
            switchCase: "#FF9800", // Orange - Switch logic
            random: "#FF9800", // Orange - Random pick
            case: "#E65100", // Darker orange - Case in Switch
        }

        // Action/Result blocks use purple color family
        const actionColors = {
            changeInstance: "#9C27B0", // Purple - Change action
            addOverlay: "#9C27B0", // Purple - Add action
            addGlobalEnt: "#9C27B0", // Purple - Add global entity action
            mapInstVar: "#9C27B0", // Purple - Map action
            offsetInstance: "#9C27B0", // Purple - Offset action
            debug: "#9C27B0", // Purple - Debug action
            setInstVar: "#9C27B0", // Purple - Change fixup action
            getConfig: "#9C27B0", // Purple - Get config action
            randomNumber: "#9C27B0", // Purple - Random number action
            operation: "#9C27B0", // Purple - Math action
            error: "#9C27B0", // Purple - Show error action
        }

        // Conditions kept as the VBSP config has them
        const rawColors = {
            rawVbsp: "#607D8B",
        }

        return (
            logicColors[blockType] ||
            actionColors[blockType] ||
            rawColors[blockType] ||
            "#555"
        )
    }

    const renderBlockContent = () => {
        const handleUpdateProperty = (property, value) => {
            onUpdateBlock(block.id, { ...block, [property]: value })
        }

        switch (block.type) {
            case "if":
            case "ifElse":
                return (
                    <IfBlock
                        block={block}
                        onUpdateBlock={(next) => onUpdateBlock(block.id, next)}
                        availableVariables={availableVariables}
                        formData={formData}
                        renderChildren={renderChildren}
                    />
                )

            case "random":
                return (
                    <RandomBlock
                        block={block}
                        onUpdateBlock={(next) => onUpdateBlock(block.id, next)}
                        renderChildren={renderChildren}
                    />
                )

            case "randomNumber":
                return (
                    <RandomNumberBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        formData={formData}
                    />
                )

            case "operation":
                return (
                    <MathBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        formData={formData}
                    />
                )

            case "error":
                return (
                    <ShowErrorBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                    />
                )

            case "changeInstance":
                return (
                    <ChangeInstanceBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableInstances={availableInstances}
                        editingNames={editingNames}
                    />
                )

            case "randomSelection":
                return <RandomSelectionBlock block={block} />

            case "addOverlay":
                return (
                    <AddOverlayBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableInstances={availableInstances}
                        editingNames={editingNames}
                    />
                )

            case "addGlobalEnt":
                return (
                    <AddGlobalInstanceBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableInstances={availableInstances}
                        editingNames={editingNames}
                    />
                )

            case "offsetInstance":
                return (
                    <OffsetInstanceBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                    />
                )

            case "debug":
                return (
                    <DebugBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableVariables={availableVariables}
                    />
                )

            case "setInstVar":
                return (
                    <SetInstVarBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        fixups={formData?.instanceFixups}
                    />
                )

            case "getConfig":
                return (
                    <GetConfigBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        onUpdateBlock={(next) => onUpdateBlock(block.id, next)}
                        availableVariables={availableVariables}
                        formData={formData}
                    />
                )

            case "case":
                return (
                    <CaseBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableVariables={availableVariables}
                        formData={formData}
                        blocks={blocks}
                        renderChildren={renderChildren}
                    />
                )

            case "switchCase":
                return (
                    <SwitchCaseBlock
                        block={block}
                        onUpdateProperty={handleUpdateProperty}
                        availableVariables={availableVariables}
                        renderChildren={renderChildren}
                    />
                )

            case "rawVbsp":
                return <RawVbspBlock block={block} />

            default:
                return (
                    <Box sx={{ p: 2 }}>
                        <Typography variant="body2" color="text.secondary">
                            Unknown block type: {block.type}
                        </Typography>
                    </Box>
                )
        }
    }

    // Get background color based on nesting depth and block type
    const getNestedBackgroundColor = () => {
        if (hasErrors) {
            return hasErrorType ? "#2d1b1b" : "#2d2a1b"
        }

        // Different background shades for nesting levels
        const baseColors = {
            0: "#2a2d30", // Top level - darkest
            1: "#2e3136", // First nested - slightly lighter
            2: "#32353a", // Second nested - even lighter
            3: "#36393e", // Third nested - lightest
        }

        return baseColors[Math.min(depth, 3)] || baseColors[3]
    }

    const getHoverBackgroundColor = () => {
        if (hasErrors) {
            return hasErrorType ? "#3d2b2b" : "#3d3a2b"
        }

        const hoverColors = {
            0: "#323639",
            1: "#363a3f",
            2: "#3a3e43",
            3: "#3e4247",
        }

        return hoverColors[Math.min(depth, 3)] || hoverColors[3]
    }

    return (
        <Box
            sx={{
                // Add visual connection lines for nested blocks
                ...(depth > 0 && {
                    position: "relative",
                    "&::before": {
                        content: '""',
                        position: "absolute",
                        left: -4,
                        top: 0,
                        width: 2,
                        height: "100%",
                        backgroundColor: "rgba(255, 255, 255, 0.1)",
                        borderRadius: 1,
                    },
                }),
            }}>
            <Paper
                ref={setNodeRef}
                style={style}
                elevation={isDragging ? 6 : depth === 0 ? 2 : 1}
                sx={{
                    backgroundColor: getNestedBackgroundColor(),
                    borderLeft: hasErrors
                        ? `4px solid ${hasErrorType ? "#f44336" : "#ff9800"}`
                        : `4px solid ${getBlockColor(block.type)}`,
                    borderRadius: 2,
                    cursor: isDragging ? "grabbing" : "auto",
                    mb: depth === 0 ? 3 : 2, // More spacing between blocks
                    ml: depth * 3, // Increased indentation for better visual hierarchy
                    mr: depth > 0 ? 2 : 0, // Add right margin for nested blocks
                    transition: "all 0.2s ease-in-out",
                    "&:hover": {
                        elevation: depth === 0 ? 4 : 2,
                        borderLeftWidth: 6,
                        backgroundColor: getHoverBackgroundColor(),
                        transform: "translateX(2px)", // Subtle shift on hover
                    },
                    position: "relative",
                    overflow: "hidden",
                    // Add subtle inner shadow for depth
                    ...(depth > 0 && {
                        boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.2)",
                    }),
                    // Enhanced error styling
                    ...(hasErrors && {
                        boxShadow: `
                         ${depth > 0 ? "inset 0 1px 2px rgba(0, 0, 0, 0.2)," : ""}
                         0 0 0 1px ${hasErrorType ? "rgba(244, 67, 54, 0.4)" : "rgba(255, 152, 0, 0.4)"},
                         0 2px 8px ${hasErrorType ? "rgba(244, 67, 54, 0.2)" : "rgba(255, 152, 0, 0.2)"}
                     `,
                    }),
                }}>
                {/* Depth indicator for nested blocks */}
                {depth > 0 && (
                    <Box
                        sx={{
                            position: "absolute",
                            top: 4,
                            left: 8,
                            display: "flex",
                            alignItems: "center",
                            gap: 0.5,
                            zIndex: 5,
                            opacity: 0.6,
                        }}>
                        {Array.from({ length: depth }, (_, i) => (
                            <Box
                                key={i}
                                sx={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: "50%",
                                    backgroundColor: "rgba(255, 255, 255, 0.3)",
                                }}
                            />
                        ))}
                        <Typography
                            variant="caption"
                            sx={{
                                fontSize: "0.6rem",
                                color: "rgba(255, 255, 255, 0.4)",
                                fontWeight: 500,
                            }}>
                            Level {depth}
                        </Typography>
                    </Box>
                )}

                {/* Block controls */}
                <Box
                    sx={{
                        position: "absolute",
                        top: 8,
                        right: 8,
                        display: "flex",
                        gap: 1,
                        zIndex: 10,
                    }}>
                    {/* Error Badge */}
                    {hasErrors && (
                        <ErrorBadge errors={blockErrors} size="small" />
                    )}

                    <Box
                        {...attributes}
                        {...listeners}
                        sx={{
                            cursor: isDragging ? "grabbing" : "grab",
                            display: "flex",
                            alignItems: "center",
                            color: "#888",
                            backgroundColor: "#3a3a3a",
                            borderRadius: 1,
                            p: 0.5,
                            "&:hover": {
                                backgroundColor: "#555",
                            },
                        }}>
                        <DragIndicator fontSize="small" />
                    </Box>

                    <Tooltip title="Duplicate this block">
                        <IconButton
                            size="small"
                            sx={{
                                backgroundColor: "#3a3a3a",
                                color: "#4CAF50",
                                "&:hover": {
                                    backgroundColor: "#4CAF50",
                                    color: "#fff",
                                },
                            }}
                            onClick={() => onDuplicateBlock(block.id)}>
                            <FileCopy fontSize="small" />
                        </IconButton>
                    </Tooltip>

                    <Tooltip
                        title={
                            BLOCK_DEFINITIONS[block.type]?.description ||
                            "No description available"
                        }>
                        <IconButton
                            size="small"
                            sx={{
                                backgroundColor: "#3a3a3a",
                                color: "#2196F3",
                                "&:hover": {
                                    backgroundColor: "#2196F3",
                                    color: "#fff",
                                },
                            }}>
                            <HelpOutline fontSize="small" />
                        </IconButton>
                    </Tooltip>

                    <Tooltip title="Delete this block">
                        <IconButton
                            size="small"
                            color="error"
                            sx={{
                                backgroundColor: "#3a3a3a",
                                "&:hover": {
                                    backgroundColor: "#d32f2f",
                                    color: "#fff",
                                },
                            }}
                            onClick={() => onDeleteBlock(block.id)}>
                            <Delete fontSize="small" />
                        </IconButton>
                    </Tooltip>
                </Box>

                {/* Content */}
                {renderBlockContent()}
            </Paper>
        </Box>
    )
}

export default SortableBlock
