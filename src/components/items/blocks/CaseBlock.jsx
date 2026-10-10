import {
    Box,
    Typography,
    TextField,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
    Grid,
} from "@mui/material"
import { DroppableZone } from "./parts"
import { BLOCK_DEFINITIONS } from "./definitions"

/** A Case of a Switch Case block: its value, and its actions */
function CaseBlock({
    block,
    onUpdateProperty,
    availableVariables,
    formData,
    blocks,
    renderChildren,
}) {
    const handleUpdateProperty = onUpdateProperty
    // Helper function to find parent switch block
    const findParentSwitch = (caseBlockId, allBlocks) => {
        const searchInBlock = (blockList) => {
            for (const block of blockList) {
                if (block.type === "switchCase" && block.cases) {
                    const hasCase = block.cases.some(
                        (caseBlock) => caseBlock.id === caseBlockId,
                    )
                    if (hasCase) {
                        return block
                    }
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
                            const found = searchInBlock(block[container])
                            if (found) return found
                        }
                    }
                }
            }
            return null
        }

        return searchInBlock(allBlocks)
    }

    return (
        <Box sx={{ p: 2 }}>
            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mb: 2,
                }}>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom>
                    Case: {block.value || "Default"}
                </Typography>
            </Box>

            {/* Case Value - gets the variable type from parent switch */}
            <Box sx={{ mt: 2 }}>
                <Grid container spacing={2}>
                    <Grid xs={12}>
                        {/* Dynamic value field based on parent switch variable type */}
                        {(() => {
                            // Find the parent switch block to get the variable type
                            const parentSwitch = findParentSwitch(
                                block.id,
                                blocks,
                            )
                            const switchVariable = parentSwitch?.variable
                            const fullVariableData =
                                availableVariables.find(
                                    (v) => v.fixupName === switchVariable,
                                ) ||
                                formData.variables?.find(
                                    (v) => v.fixupName === switchVariable,
                                )

                            if (!switchVariable) {
                                return (
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Case Value"
                                        value={block.value || ""}
                                        onChange={(e) =>
                                            handleUpdateProperty(
                                                "value",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Select variable in parent switch first"
                                        sx={{
                                            "& .MuiOutlinedInput-root": {
                                                minWidth: "200px",
                                            },
                                        }}
                                    />
                                )
                            }

                            if (fullVariableData?.type === "boolean") {
                                return (
                                    <FormControl fullWidth size="small">
                                        <InputLabel>Case Value</InputLabel>
                                        <Select
                                            value={block.value || "1"}
                                            onChange={(e) =>
                                                handleUpdateProperty(
                                                    "value",
                                                    e.target.value,
                                                )
                                            }
                                            label="Case Value"
                                            sx={{
                                                "& .MuiOutlinedInput-root": {
                                                    minWidth: "200px",
                                                },
                                            }}>
                                            <MenuItem value="1">True</MenuItem>
                                            <MenuItem value="0">False</MenuItem>
                                        </Select>
                                    </FormControl>
                                )
                            } else if (
                                fullVariableData?.type === "enum" &&
                                fullVariableData?.enumValues
                            ) {
                                return (
                                    <FormControl fullWidth size="small">
                                        <InputLabel>Case Value</InputLabel>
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
                                                    e.target.value,
                                                )
                                            }
                                            label="Case Value"
                                            sx={{
                                                "& .MuiOutlinedInput-root": {
                                                    minWidth: "200px",
                                                },
                                            }}>
                                            {Object.entries(
                                                fullVariableData.enumValues,
                                            ).map(([value, label]) => (
                                                <MenuItem
                                                    key={value}
                                                    value={value}>
                                                    {label}
                                                </MenuItem>
                                            ))}
                                        </Select>
                                    </FormControl>
                                )
                            } else {
                                return (
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Case Value"
                                        type={
                                            fullVariableData?.type === "number"
                                                ? "number"
                                                : "text"
                                        }
                                        value={block.value || ""}
                                        onChange={(e) =>
                                            handleUpdateProperty(
                                                "value",
                                                e.target.value,
                                            )
                                        }
                                        inputProps={{
                                            min:
                                                fullVariableData?.type ===
                                                "number"
                                                    ? 0
                                                    : undefined,
                                            step:
                                                fullVariableData?.type ===
                                                "number"
                                                    ? 1
                                                    : undefined,
                                        }}
                                        sx={{
                                            "& .MuiOutlinedInput-root": {
                                                minWidth: "200px",
                                            },
                                        }}
                                    />
                                )
                            }
                        })()}
                    </Grid>
                </Grid>
            </Box>

            <Box sx={{ mt: 2 }}>
                <DroppableZone
                    id={`${block.id}-then`}
                    isEmpty={!block.thenBlocks || block.thenBlocks.length === 0}
                    label="Drop action blocks here (you can add multiple)">
                    {renderChildren(block.thenBlocks)}
                </DroppableZone>
            </Box>
        </Box>
    )
}

export default CaseBlock
