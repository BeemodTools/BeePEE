import {
    Box,
    Typography,
    Chip,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
} from "@mui/material"
import { Functions, Hive } from "@mui/icons-material"
import { DroppableZone } from "./parts"

/** A Switch Case block: the variable it switches on, and its cases */
function SwitchCaseBlock({
    block,
    onUpdateProperty,
    availableVariables,
    renderChildren,
}) {
    const handleUpdateProperty = onUpdateProperty
    return (
        <Box sx={{ p: 2 }}>
            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mb: 2,
                }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                    SWITCH
                </Typography>
                <Chip
                    label={`${block.cases?.length || 0} cases`}
                    size="small"
                    color="primary"
                    sx={{
                        backgroundColor: "#d2b019ff",
                        color: "#000",
                    }}
                />
            </Box>

            {/* Switch Method */}
            <Box sx={{ mb: 2 }}>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom
                    sx={{ mb: 1.5 }}>
                    Switch Method
                </Typography>
                <FormControl fullWidth size="small">
                    <InputLabel>Method</InputLabel>
                    <Select
                        value={block.method || "first"}
                        onChange={(e) =>
                            handleUpdateProperty("method", e.target.value)
                        }
                        label="Method">
                        <MenuItem value="first">first</MenuItem>
                        <MenuItem value="last">last</MenuItem>
                        <MenuItem value="random">random</MenuItem>
                        <MenuItem value="all">all</MenuItem>
                    </Select>
                </FormControl>
            </Box>

            {/* Switch Variable Selection */}
            <Box sx={{ mb: 2 }}>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom>
                    Switch Variable
                </Typography>
                <FormControl fullWidth size="small">
                    <InputLabel>Variable</InputLabel>
                    <Select
                        value={block.variable || ""}
                        onChange={(e) =>
                            handleUpdateProperty("variable", e.target.value)
                        }
                        label="Variable">
                        {availableVariables.map((variable, index) => (
                            <MenuItem key={index} value={variable.fixupName}>
                                <Box
                                    sx={{
                                        display: "flex",
                                        alignItems: "center",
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
                                        <Functions fontSize="small" />
                                    )}
                                    <Typography variant="body2">
                                        {variable.displayName}
                                    </Typography>
                                </Box>
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            </Box>

            <Box sx={{ mt: 2 }}>
                <DroppableZone
                    id={`${block.id}-cases`}
                    isEmpty={!block.cases || block.cases.length === 0}
                    label="Drop case blocks here (you can add multiple)">
                    {renderChildren(block.cases)}
                </DroppableZone>
            </Box>
        </Box>
    )
}

export default SwitchCaseBlock
