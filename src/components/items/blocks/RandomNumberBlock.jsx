import {
    Box,
    FormControlLabel,
    Stack,
    Switch,
    TextField,
    Typography,
} from "@mui/material"
import { FixupField } from "./parts"

/**
 * A Random Number block: a fixup set to a random number from one number to
 * another (BEE2's RandomNum). Each placement of the item gets its own.
 */
function RandomNumberBlock({ block, onUpdateProperty, formData }) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Set Fixup to a Random Number
            </Typography>
            <Stack spacing={2}>
                <FixupField
                    label="Fixup to Set"
                    placeholder="$item_random"
                    value={block.variable}
                    fixups={formData?.instanceFixups}
                    onChange={(value) => onUpdateProperty("variable", value)}
                />
                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                    <TextField
                        size="small"
                        type="number"
                        label="From"
                        value={block.min ?? "0"}
                        onChange={(e) =>
                            onUpdateProperty("min", e.target.value)
                        }
                        sx={{ width: 120 }}
                    />
                    <TextField
                        size="small"
                        type="number"
                        label="To"
                        value={block.max ?? "10"}
                        onChange={(e) =>
                            onUpdateProperty("max", e.target.value)
                        }
                        sx={{ width: 120 }}
                    />
                    <FormControlLabel
                        control={
                            <Switch
                                size="small"
                                checked={Boolean(block.decimal)}
                                onChange={(e) =>
                                    onUpdateProperty(
                                        "decimal",
                                        e.target.checked,
                                    )
                                }
                            />
                        }
                        label={
                            <Typography variant="body2">Decimals</Typography>
                        }
                    />
                </Box>
            </Stack>
            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}>
                From and to are included. A whole number, unless Decimals is on.
                Each placement of the item gets its own, the same each time the
                map compiles.
            </Typography>
        </Box>
    )
}

export default RandomNumberBlock
