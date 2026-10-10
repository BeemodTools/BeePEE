import { Box, IconButton, Tooltip } from "@mui/material"
import { Close } from "@mui/icons-material"
import { AddButton, BlockCard, WellLabel } from "./card"
import { TextInput } from "./fields"
import { DIM, ERROR, FAINT } from "./look"
import { newSeed } from "./tests"
import { BlockWell } from "./wells"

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
function RandomBlock({ block, card, update, errors, renderChildren }) {
    const options = block.options ?? []
    const change = (next) => update({ ...block, ...next })
    const setOption = (id, next) =>
        change({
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
        <BlockCard
            {...card}
            fields={
                <TextInput
                    label="Chance one runs"
                    type="number"
                    value={block.chance ?? "100"}
                    onChange={(value) => change({ chance: value })}
                    end="%"
                    width={152}
                    error={errors.has("chance")}
                    inputProps={{ min: 0, max: 100 }}
                />
            }>
            <WellLabel label="Options" count={options.length} />
            {options.map((option, i) => (
                <BlockWell
                    key={option.id}
                    owner={option.id}
                    container="thenBlocks"
                    name={`Option ${i + 1}`}
                    empty="No actions: nothing happens. Drop actions here."
                    blocks={option.thenBlocks ?? []}
                    renderChildren={renderChildren}
                    header={
                        <Box
                            sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1.5,
                                pt: 1,
                                pl: 0.5,
                            }}>
                            <Box
                                sx={{
                                    minWidth: 64,
                                    fontSize: 14,
                                    fontWeight: 600,
                                }}>
                                Option {i + 1}
                            </Box>
                            <TextInput
                                label="Weight"
                                type="number"
                                value={option.weight ?? "1"}
                                onChange={(value) =>
                                    setOption(option.id, { weight: value })
                                }
                                width={80}
                                error={
                                    errors.has("options") &&
                                    !/^\d+$/.test(
                                        String(option.weight ?? "1").trim(),
                                    )
                                }
                                inputProps={{ min: 0, step: 1 }}
                            />
                            <Box sx={{ flex: 1, fontSize: 12, color: DIM }}>
                                About {shareOf(option)}% of placements
                            </Box>
                            {options.length > 1 && (
                                <Tooltip title="Remove Option">
                                    <IconButton
                                        onClick={() =>
                                            change({
                                                options: options.filter(
                                                    (each) =>
                                                        each.id !== option.id,
                                                ),
                                            })
                                        }
                                        sx={{
                                            width: 28,
                                            height: 28,
                                            borderRadius: "6px",
                                            color: FAINT,
                                            "&:hover": {
                                                bgcolor:
                                                    "rgba(244, 67, 54, 0.12)",
                                                color: ERROR.main,
                                            },
                                        }}>
                                        <Close sx={{ fontSize: 18 }} />
                                    </IconButton>
                                </Tooltip>
                            )}
                        </Box>
                    }
                />
            ))}
            <AddButton
                onClick={() =>
                    change({ options: [...options, newRandomOption()] })
                }>
                Add Option
            </AddButton>
        </BlockCard>
    )
}

export default RandomBlock
