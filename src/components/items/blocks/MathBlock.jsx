import {
    Box,
    FormControl,
    InputLabel,
    MenuItem,
    Select,
    Stack,
    TextField,
    Typography,
} from "@mui/material"
import { FixupField } from "./parts"

/**
 * A Math block: a fixup set to a formula of others (BEE2's Operation), the
 * fixups in it read as numbers
 */
function MathBlock({ block, onUpdateProperty, formData }) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Set Fixup to a Formula
            </Typography>
            <Stack spacing={2}>
                <FixupField
                    label="Fixup to Set"
                    placeholder="$fast_speed"
                    value={block.variable}
                    fixups={formData?.instanceFixups}
                    onChange={(value) => onUpdateProperty("variable", value)}
                />
                <TextField
                    size="small"
                    label="Formula"
                    placeholder="$speed * 2"
                    value={block.formula ?? ""}
                    onChange={(e) =>
                        onUpdateProperty("formula", e.target.value)
                    }
                    InputProps={{ sx: { fontFamily: "monospace" } }}
                />
                <FormControl size="small" sx={{ width: 300 }}>
                    <InputLabel>Its Fixups Are</InputLabel>
                    <Select
                        value={block.numbers === "int" ? "int" : "float"}
                        label="Its Fixups Are"
                        onChange={(e) =>
                            onUpdateProperty("numbers", e.target.value)
                        }>
                        <MenuItem value="float">
                            Numbers (results like 6.0)
                        </MenuItem>
                        <MenuItem value="int">
                            Whole numbers (results like 6)
                        </MenuItem>
                    </Select>
                </FormControl>
            </Stack>
            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}>
                Use fixups like $speed, numbers, + - * / // (whole division) %
                ** and ( ). Comparisons (&lt; &gt; == !=) give 1 or 0. With
                whole numbers, a fixup that isn't one stops the compile.
            </Typography>
        </Box>
    )
}

export default MathBlock
