import { Box, FormControlLabel, Switch, Typography } from "@mui/material"
import { Cancel, CheckCircle, Rule } from "@mui/icons-material"
import { DroppableZone } from "./parts"
import TestSlot from "./TestSlot"
import { conditionOf, withCondition } from "./tests"

/** A section's heading: If, Then, Else */
const HEADING = { mt: 2, mb: 1, display: "flex", alignItems: "center", gap: 1 }

/**
 * An If block: the test in its slot (And, Or and Not have tests in them),
 * the actions for when it's true and, with Else on (an If Else block), the
 * ones for when it isn't. Else off keeps its actions, for when it's on again.
 */
function IfBlock({
    block,
    onUpdateBlock,
    availableVariables,
    formData,
    renderChildren,
}) {
    const hasElse = block.type === "ifElse"
    const kept = block.elseBlocks?.length ?? 0
    const setElse = (on) =>
        onUpdateBlock({
            ...block,
            type: on ? "ifElse" : "if",
            displayName: on ? "If Else Block" : "If Block",
            elseBlocks: block.elseBlocks ?? [],
        })

    return (
        <Box sx={{ p: 2 }}>
            <Typography
                variant="subtitle2"
                color="text.secondary"
                sx={{ ...HEADING, mt: 0 }}>
                <Rule fontSize="small" />
                If
            </Typography>
            <TestSlot
                test={conditionOf(block)}
                ctx={{ availableVariables, formData }}
                onChange={(next) => onUpdateBlock(withCondition(block, next))}
            />

            <Typography variant="subtitle2" color="text.secondary" sx={HEADING}>
                <CheckCircle fontSize="small" />
                Then ({block.thenBlocks?.length || 0})
            </Typography>
            <DroppableZone
                id={`${block.id}-then`}
                isEmpty={!block.thenBlocks?.length}
                label="Drop the actions for when the test is true here">
                {renderChildren(block.thenBlocks)}
            </DroppableZone>

            <FormControlLabel
                sx={{ mt: 1.5 }}
                control={
                    <Switch
                        size="small"
                        checked={hasElse}
                        onChange={(e) => setElse(e.target.checked)}
                    />
                }
                label={
                    <Typography variant="body2">
                        Else: actions for when it isn't true
                        {!hasElse && kept > 0
                            ? ` (its ${kept} ${kept === 1 ? "action comes" : "actions come"} back when it's on)`
                            : ""}
                    </Typography>
                }
            />
            {hasElse && (
                <>
                    <Typography
                        variant="subtitle2"
                        color="text.secondary"
                        sx={{ ...HEADING, mt: 1 }}>
                        <Cancel fontSize="small" />
                        Else ({kept})
                    </Typography>
                    <DroppableZone
                        id={`${block.id}-else`}
                        isEmpty={kept === 0}
                        label="Drop the actions for when the test isn't true here">
                        {renderChildren(block.elseBlocks)}
                    </DroppableZone>
                </>
            )}
        </Box>
    )
}

export default IfBlock
