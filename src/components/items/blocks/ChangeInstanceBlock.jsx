import {
    Box,
    Typography,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
} from "@mui/material"
import { Category } from "@mui/icons-material"

function ChangeInstanceBlock({
    block,
    onUpdateProperty,
    availableInstances,
    editingNames,
}) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Change Instance To
            </Typography>
            <Box sx={{ mt: 2 }}>
                <FormControl fullWidth size="small">
                    <InputLabel>Instance</InputLabel>
                    <Select
                        value={block.instanceName || ""}
                        onChange={(e) =>
                            onUpdateProperty("instanceName", e.target.value)
                        }
                        label="Instance"
                        sx={{
                            "& .MuiOutlinedInput-root": {
                                height: 40,
                                minHeight: 40,
                                maxHeight: 40,
                            },
                            "& .MuiSelect-select": {
                                height: "20px !important",
                                lineHeight: "20px !important",
                                paddingTop: "10px !important",
                                paddingBottom: "10px !important",
                                minWidth: "150px",
                                display: "flex",
                                alignItems: "center",
                            },
                        }}>
                        {availableInstances.map((instance, index) => (
                            <MenuItem key={index} value={instance.Name}>
                                <Box
                                    sx={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 1,
                                        py: 0.5,
                                    }}>
                                    <Category fontSize="small" />
                                    <Typography variant="body2">
                                        {editingNames[instance.index] !==
                                        undefined
                                            ? editingNames[instance.index]
                                            : instance.displayName ||
                                              `Instance ${index}`}
                                    </Typography>
                                </Box>
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            </Box>
        </Box>
    )
}

export default ChangeInstanceBlock
