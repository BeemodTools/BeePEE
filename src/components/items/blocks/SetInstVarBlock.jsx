import { Box, Typography, TextField, Stack } from "@mui/material"
import { FixupField } from "./parts"

function SetInstVarBlock({ block, onUpdateProperty, fixups = [] }) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Change Fixup Variable
            </Typography>

            <Stack spacing={2}>
                <FixupField
                    label="Variable"
                    placeholder="$variable_name"
                    value={block.variable}
                    fixups={fixups}
                    onChange={(value) => onUpdateProperty("variable", value)}
                />

                <TextField
                    fullWidth
                    size="small"
                    label="New Value"
                    placeholder="Enter new value"
                    value={block.newValue || ""}
                    onChange={(e) =>
                        onUpdateProperty("newValue", e.target.value)
                    }
                />
            </Stack>

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}>
                Sets the instance variable to a new value when this condition
                runs
            </Typography>
        </Box>
    )
}

export default SetInstVarBlock
