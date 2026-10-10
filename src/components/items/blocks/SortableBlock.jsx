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
} from "@mui/icons-material"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { validateBlock } from "./validation"
import { ErrorBadge, DroppableZone } from "./parts"
import { BLOCK_DEFINITIONS } from "./definitions"
import IfBlock, { TestKindSwitch, ConfigTest } from "./IfBlock"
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
                return (
                    <>
                        <IfBlock
                            block={block}
                            onUpdateProperty={handleUpdateProperty}
                            onUpdateBlock={(next) =>
                                onUpdateBlock(block.id, next)
                            }
                            availableVariables={availableVariables}
                            formData={formData}
                        />
                        {/* THEN Section */}
                        <Box sx={{ p: 2, pt: 0 }}>
                            <Typography
                                variant="subtitle2"
                                color="text.secondary"
                                gutterBottom
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 1,
                                }}>
                                <CheckCircle fontSize="small" />
                                Actions ({block.thenBlocks?.length || 0})
                                <Chip
                                    label="Multiple actions allowed"
                                    size="small"
                                    variant="outlined"
                                    sx={{
                                        ml: 1,
                                        fontSize: "0.7rem",
                                        backgroundColor:
                                            "rgba(210, 176, 25, 0.1)",
                                        borderColor: "#d2b019ff",
                                        color: "#d2b019ff",
                                    }}
                                />
                            </Typography>
                            <DroppableZone
                                id={`${block.id}-then`}
                                isEmpty={
                                    !block.thenBlocks ||
                                    block.thenBlocks.length === 0
                                }
                                label="Drop action blocks here (you can add multiple)">
                                {renderChildren(block.thenBlocks)}
                            </DroppableZone>
                        </Box>
                    </>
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

            case "ifElse":
                return (
                    <Box sx={{ p: 2 }}>
                        <Typography
                            variant="subtitle2"
                            color="text.secondary"
                            gutterBottom>
                            If-Else Condition
                        </Typography>
                        <TestKindSwitch
                            block={block}
                            onUpdateBlock={(next) =>
                                onUpdateBlock(block.id, next)
                            }
                        />

                        {/* If-Else Condition Configuration - Same as IF Block */}
                        <Box sx={{ mt: 2, mb: 3 }}>
                            {block.test === "config" ? (
                                <ConfigTest
                                    block={block}
                                    onUpdateProperty={handleUpdateProperty}
                                    onUpdateBlock={(next) =>
                                        onUpdateBlock(block.id, next)
                                    }
                                    availableVariables={availableVariables}
                                    formData={formData}
                                />
                            ) : (
                                <Grid container spacing={2} alignItems="center">
                                    <Grid xs={4}>
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Variable</InputLabel>
                                            <Select
                                                value={block.variable || ""}
                                                onChange={(e) =>
                                                    handleUpdateProperty(
                                                        "variable",
                                                        e.target.value,
                                                    )
                                                }
                                                label="Variable"
                                                sx={{
                                                    "& .MuiOutlinedInput-root":
                                                        {
                                                            height: 40,
                                                            minHeight: 40,
                                                            maxHeight: 40,
                                                        },
                                                    "& .MuiSelect-select": {
                                                        height: "20px !important",
                                                        lineHeight:
                                                            "20px !important",
                                                        paddingTop:
                                                            "10px !important",
                                                        paddingBottom:
                                                            "10px !important",
                                                        minWidth: "120px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                    },
                                                }}>
                                                {availableVariables.map(
                                                    (variable) => (
                                                        <MenuItem
                                                            key={
                                                                variable.fixupName
                                                            }
                                                            value={
                                                                variable.fixupName
                                                            }>
                                                            <Box
                                                                sx={{
                                                                    display:
                                                                        "flex",
                                                                    alignItems:
                                                                        "center",
                                                                    gap: 1,
                                                                    py: 0.5,
                                                                }}>
                                                                {variable.isSystemVariable ? (
                                                                    <Hive
                                                                        fontSize="small"
                                                                        sx={{
                                                                            color: "#FFC107",
                                                                        }}
                                                                    />
                                                                ) : (
                                                                    <Code fontSize="small" />
                                                                )}
                                                                {
                                                                    variable.displayName
                                                                }
                                                            </Box>
                                                        </MenuItem>
                                                    ),
                                                )}
                                            </Select>
                                        </FormControl>
                                    </Grid>
                                    <Grid xs={4}>
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Operator</InputLabel>
                                            <Select
                                                value={block.operator || "=="}
                                                onChange={(e) =>
                                                    handleUpdateProperty(
                                                        "operator",
                                                        e.target.value,
                                                    )
                                                }
                                                label="Operator"
                                                sx={{
                                                    "& .MuiOutlinedInput-root":
                                                        {
                                                            height: 40,
                                                            minHeight: 40,
                                                            maxHeight: 40,
                                                        },
                                                    "& .MuiSelect-select": {
                                                        height: "20px !important",
                                                        lineHeight:
                                                            "20px !important",
                                                        paddingTop:
                                                            "10px !important",
                                                        paddingBottom:
                                                            "10px !important",
                                                        minWidth: "80px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent:
                                                            "center",
                                                    },
                                                }}>
                                                {(() => {
                                                    const selectedVariable =
                                                        availableVariables.find(
                                                            (v) =>
                                                                v.fixupName ===
                                                                block.variable,
                                                        )
                                                    const fullVariableData =
                                                        availableVariables.find(
                                                            (v) =>
                                                                v.fixupName ===
                                                                block.variable,
                                                        ) ||
                                                        formData.variables?.find(
                                                            (v) =>
                                                                v.fixupName ===
                                                                block.variable,
                                                        )

                                                    // For boolean and enum types, only show == and !=
                                                    if (
                                                        fullVariableData?.type ===
                                                            "boolean" ||
                                                        fullVariableData?.type ===
                                                            "enum"
                                                    ) {
                                                        return [
                                                            <MenuItem
                                                                key="eq"
                                                                value="==">
                                                                =
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="ne"
                                                                value="!=">
                                                                !=
                                                            </MenuItem>,
                                                        ]
                                                    }

                                                    // For number types, show all operators
                                                    if (
                                                        fullVariableData?.type ===
                                                        "number"
                                                    ) {
                                                        return [
                                                            <MenuItem
                                                                key="eq"
                                                                value="==">
                                                                =
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="ne"
                                                                value="!=">
                                                                !=
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="gt"
                                                                value=">">
                                                                &gt;
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="lt"
                                                                value="<">
                                                                &lt;
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="gte"
                                                                value=">=">
                                                                &gt;=
                                                            </MenuItem>,
                                                            <MenuItem
                                                                key="lte"
                                                                value="<=">
                                                                &lt;=
                                                            </MenuItem>,
                                                        ]
                                                    }

                                                    // Default fallback - show basic operators when no variable is selected
                                                    return [
                                                        <MenuItem
                                                            key="eq"
                                                            value="==">
                                                            =
                                                        </MenuItem>,
                                                        <MenuItem
                                                            key="ne"
                                                            value="!=">
                                                            !=
                                                        </MenuItem>,
                                                    ]
                                                })()}
                                            </Select>
                                        </FormControl>
                                    </Grid>
                                    <Grid xs={4}>
                                        {/* Dynamic value field based on variable type */}
                                        {(() => {
                                            const selectedVariable =
                                                availableVariables.find(
                                                    (v) =>
                                                        v.fixupName ===
                                                        block.variable,
                                                )
                                            if (!selectedVariable) {
                                                return (
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Value"
                                                        value={
                                                            block.value || ""
                                                        }
                                                        onChange={(e) =>
                                                            handleUpdateProperty(
                                                                "value",
                                                                e.target.value,
                                                            )
                                                        }
                                                        sx={{
                                                            "& .MuiOutlinedInput-root":
                                                                {
                                                                    height: 40,
                                                                    minHeight: 40,
                                                                    maxHeight: 40,
                                                                },
                                                            "& .MuiInputBase-input":
                                                                {
                                                                    height: "20px !important",
                                                                    lineHeight:
                                                                        "20px !important",
                                                                    paddingTop:
                                                                        "10px !important",
                                                                    paddingBottom:
                                                                        "10px !important",
                                                                    minWidth:
                                                                        "100px",
                                                                    display:
                                                                        "flex",
                                                                    alignItems:
                                                                        "center",
                                                                },
                                                        }}
                                                    />
                                                )
                                            }

                                            // Find the full variable data from formData to get type and enum values
                                            const fullVariableData =
                                                availableVariables.find(
                                                    (v) =>
                                                        v.fixupName ===
                                                        block.variable,
                                                ) ||
                                                formData.variables?.find(
                                                    (v) =>
                                                        v.fixupName ===
                                                        block.variable,
                                                )

                                            if (
                                                fullVariableData?.type ===
                                                "boolean"
                                            ) {
                                                return (
                                                    <FormControl
                                                        fullWidth
                                                        size="small">
                                                        <InputLabel>
                                                            Value
                                                        </InputLabel>
                                                        <Select
                                                            value={
                                                                block.value ||
                                                                "1"
                                                            }
                                                            onChange={(e) =>
                                                                handleUpdateProperty(
                                                                    "value",
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            label="Value"
                                                            sx={{
                                                                "& .MuiOutlinedInput-root":
                                                                    {
                                                                        height: 40,
                                                                        minHeight: 40,
                                                                        maxHeight: 40,
                                                                    },
                                                                "& .MuiSelect-select":
                                                                    {
                                                                        height: "20px !important",
                                                                        lineHeight:
                                                                            "20px !important",
                                                                        paddingTop:
                                                                            "10px !important",
                                                                        paddingBottom:
                                                                            "10px !important",
                                                                        minWidth:
                                                                            "100px",
                                                                        display:
                                                                            "flex",
                                                                        alignItems:
                                                                            "center",
                                                                    },
                                                            }}>
                                                            <MenuItem value="1">
                                                                True
                                                            </MenuItem>
                                                            <MenuItem value="0">
                                                                False
                                                            </MenuItem>
                                                        </Select>
                                                    </FormControl>
                                                )
                                            } else if (
                                                fullVariableData?.type ===
                                                    "enum" &&
                                                fullVariableData?.enumValues
                                            ) {
                                                return (
                                                    <FormControl
                                                        fullWidth
                                                        size="small">
                                                        <InputLabel>
                                                            Value
                                                        </InputLabel>
                                                        <Select
                                                            value={
                                                                block.value ||
                                                                Object.keys(
                                                                    fullVariableData.enumValues,
                                                                )[0]
                                                            }
                                                            onChange={(e) =>
                                                                handleUpdateProperty(
                                                                    "value",
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            label="Value"
                                                            sx={{
                                                                "& .MuiOutlinedInput-root":
                                                                    {
                                                                        height: 40,
                                                                        minHeight: 40,
                                                                        maxHeight: 40,
                                                                    },
                                                                "& .MuiSelect-select":
                                                                    {
                                                                        height: "20px !important",
                                                                        lineHeight:
                                                                            "20px !important",
                                                                        paddingTop:
                                                                            "10px !important",
                                                                        paddingBottom:
                                                                            "10px !important",
                                                                        minWidth:
                                                                            "100px",
                                                                        display:
                                                                            "flex",
                                                                        alignItems:
                                                                            "center",
                                                                    },
                                                            }}>
                                                            {Object.entries(
                                                                fullVariableData.enumValues,
                                                            ).map(
                                                                ([
                                                                    key,
                                                                    value,
                                                                ]) => (
                                                                    <MenuItem
                                                                        key={
                                                                            key
                                                                        }
                                                                        value={
                                                                            key
                                                                        }>
                                                                        <Box
                                                                            sx={{
                                                                                display:
                                                                                    "flex",
                                                                                alignItems:
                                                                                    "center",
                                                                                gap: 1,
                                                                                py: 0.5,
                                                                            }}>
                                                                            <Typography
                                                                                variant="body2"
                                                                                sx={{
                                                                                    fontWeight: 500,
                                                                                }}>
                                                                                {
                                                                                    key
                                                                                }
                                                                            </Typography>
                                                                            <Typography
                                                                                variant="caption"
                                                                                color="text.secondary">
                                                                                (
                                                                                {
                                                                                    value
                                                                                }

                                                                                )
                                                                            </Typography>
                                                                        </Box>
                                                                    </MenuItem>
                                                                ),
                                                            )}
                                                        </Select>
                                                    </FormControl>
                                                )
                                            } else {
                                                return (
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Value"
                                                        type={
                                                            fullVariableData?.type ===
                                                            "number"
                                                                ? "number"
                                                                : "text"
                                                        }
                                                        value={
                                                            block.value || ""
                                                        }
                                                        onChange={(e) =>
                                                            handleUpdateProperty(
                                                                "value",
                                                                e.target.value,
                                                            )
                                                        }
                                                        sx={{
                                                            "& .MuiOutlinedInput-root":
                                                                {
                                                                    height: 40,
                                                                    minHeight: 40,
                                                                    maxHeight: 40,
                                                                },
                                                            "& .MuiInputBase-input":
                                                                {
                                                                    height: "20px !important",
                                                                    lineHeight:
                                                                        "20px !important",
                                                                    paddingTop:
                                                                        "10px !important",
                                                                    paddingBottom:
                                                                        "10px !important",
                                                                    minWidth:
                                                                        "100px",
                                                                    display:
                                                                        "flex",
                                                                    alignItems:
                                                                        "center",
                                                                },
                                                        }}
                                                    />
                                                )
                                            }
                                        })()}
                                    </Grid>
                                </Grid>
                            )}
                        </Box>

                        {/* Then Blocks */}
                        <Box sx={{ mt: 2 }}>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, mb: 1 }}>
                                Then:
                            </Typography>
                            <DroppableZone
                                id={`${block.id}-then`}
                                isEmpty={
                                    !block.thenBlocks ||
                                    block.thenBlocks.length === 0
                                }
                                label="Drop blocks here for THEN">
                                {renderChildren(block.thenBlocks)}
                            </DroppableZone>
                        </Box>

                        {/* Else Blocks */}
                        <Box sx={{ mt: 2 }}>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, mb: 1 }}>
                                Else:
                            </Typography>
                            <DroppableZone
                                id={`${block.id}-else`}
                                isEmpty={
                                    !block.elseBlocks ||
                                    block.elseBlocks.length === 0
                                }
                                label="Drop blocks here for ELSE">
                                {renderChildren(block.elseBlocks)}
                            </DroppableZone>
                        </Box>
                    </Box>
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
