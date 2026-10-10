import {
    Box,
    Button,
    IconButton,
    InputAdornment,
    Stack,
    TextField,
    Tooltip,
    Typography,
} from "@mui/material"
import { Add, Close } from "@mui/icons-material"
import { DroppableZone } from "./parts"
import { newSeed } from "./tests"

/** A new option of a Random block: a weight, and its actions */
export const newRandomOption = () => ({
    id: `option_${Date.now()}_${newSeed()}`,
    type: "randomOption",
    displayName: "Option",
    weight: "1",
    thenBlocks: [],
})

/** An option's weight, as the backend writes it (blank: 1) */
const weightOf = (option) => {
    const weight = Math.round(Number(option.weight))
    return String(option.weight ?? "").trim() && Number.isFinite(weight)
        ? Math.max(0, weight)
        : 1
}

/**
 * A Random block: the actions of one of its options, picked at random by
 * their weights (BEE2's random). Each placement of the item gets a pick of
 * its own; Chance is how often one runs at all.
 */
function RandomBlock({ block, onUpdateBlock, renderChildren }) {
    const options = block.options ?? []
    const update = (next) => onUpdateBlock({ ...block, ...next })
    const setOption = (id, next) =>
        update({
            options: options.map((option) =>
                option.id === id ? { ...option, ...next } : option,
            ),
        })
    const chance = Number(block.chance ?? 100)
    const total = options.reduce((sum, option) => sum + weightOf(option), 0)
    const shareOf = (option) =>
        total > 0 && Number.isFinite(chance)
            ? Math.round(
                  (Math.min(100, Math.max(0, chance)) * weightOf(option)) /
                      total,
              )
            : 0

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Run One Option, Picked at Random
            </Typography>
            <TextField
                size="small"
                type="number"
                label="Chance One Runs"
                value={block.chance ?? "100"}
                onChange={(e) => update({ chance: e.target.value })}
                InputProps={{
                    endAdornment: (
                        <InputAdornment position="end">%</InputAdornment>
                    ),
                }}
                inputProps={{ min: 0, max: 100 }}
                sx={{ width: 170, mb: 2 }}
            />
            <Stack spacing={1.5}>
                {options.map((option, i) => (
                    <Box
                        key={option.id}
                        sx={{
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 1,
                            p: 1.5,
                        }}>
                        <Box
                            sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1.5,
                                mb: 1,
                            }}>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600 }}>
                                Option {i + 1}
                            </Typography>
                            <TextField
                                size="small"
                                type="number"
                                label="Weight"
                                value={option.weight ?? "1"}
                                onChange={(e) =>
                                    setOption(option.id, {
                                        weight: e.target.value,
                                    })
                                }
                                inputProps={{ min: 0, step: 1 }}
                                sx={{ width: 100 }}
                            />
                            <Typography
                                variant="caption"
                                color="text.secondary">
                                About {shareOf(option)}% of placements
                            </Typography>
                            <Box sx={{ flex: 1 }} />
                            {options.length > 1 && (
                                <Tooltip title="Remove this option">
                                    <IconButton
                                        size="small"
                                        onClick={() =>
                                            update({
                                                options: options.filter(
                                                    (each) =>
                                                        each.id !== option.id,
                                                ),
                                            })
                                        }>
                                        <Close fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            )}
                        </Box>
                        <DroppableZone
                            id={`${option.id}-then`}
                            isEmpty={!option.thenBlocks?.length}
                            label="Drop this option's actions here (none: nothing happens)">
                            {renderChildren(option.thenBlocks)}
                        </DroppableZone>
                    </Box>
                ))}
            </Stack>
            <Button
                size="small"
                startIcon={<Add />}
                onClick={() =>
                    update({ options: [...options, newRandomOption()] })
                }
                sx={{ mt: 1.5 }}>
                Add Option
            </Button>
        </Box>
    )
}

export default RandomBlock
