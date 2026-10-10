import { Box, Switch } from "@mui/material"
import { BlockCard, WellLabel } from "./card"
import { FAINT } from "./look"
import TestSlot from "./TestSlot"
import { conditionOf, withCondition } from "./tests"
import { BlockWell } from "./wells"

/**
 * An If block: the test in its slot (And, Or and Not have tests in them),
 * the actions for when it's true and, with Else on (an If Else block), the
 * ones for when it isn't. Else off keeps its actions, for when it's on again.
 */
function IfBlock({
    block,
    card,
    update,
    issues,
    availableVariables,
    formData,
    renderChildren,
}) {
    const hasElse = block.type === "ifElse"
    const kept = block.elseBlocks?.length ?? 0
    const setElse = (on) =>
        update({
            ...block,
            type: on ? "ifElse" : "if",
            displayName: on ? "If Else Block" : "If Block",
            elseBlocks: block.elseBlocks ?? [],
        })

    return (
        <BlockCard {...card}>
            <WellLabel label="Test" />
            <TestSlot
                ifId={block.id}
                condition={conditionOf(block)}
                ctx={{ availableVariables, formData }}
                onChange={(next) => update(withCondition(block, next))}
                problem={
                    issues.find((issue) => issue.field === "test")?.message
                }
            />
            <BlockWell
                owner={block.id}
                container="thenBlocks"
                label="Then"
                blocks={block.thenBlocks ?? []}
                renderChildren={renderChildren}
            />
            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    pt: 0.5,
                    pl: 0.5,
                }}>
                <Switch
                    size="small"
                    checked={hasElse}
                    onChange={(e) => setElse(e.target.checked)}
                    slotProps={{ input: { "aria-label": "Else" } }}
                />
                <WellLabel
                    label="Else"
                    count={hasElse ? kept : undefined}
                    sx={{ pt: 0 }}
                />
                {!hasElse && (
                    <Box sx={{ fontSize: 12, color: FAINT }}>
                        {kept > 0
                            ? `Off · ${kept} ${kept === 1 ? "action" : "actions"} kept for later`
                            : "Actions for when the test isn't true"}
                    </Box>
                )}
            </Box>
            {hasElse && (
                <BlockWell
                    owner={block.id}
                    container="elseBlocks"
                    name="Else"
                    blocks={block.elseBlocks ?? []}
                    renderChildren={renderChildren}
                />
            )}
        </BlockCard>
    )
}

export default IfBlock
