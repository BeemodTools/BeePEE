import { Box } from "@mui/material"
import { useDroppable } from "@dnd-kit/core"
import {
    EmptyZone,
    InsertionLine,
    RejectedReason,
    WellLabel,
    wellLook,
} from "./card"
import { useDragState, wellId } from "./dragging"
import { PAGE } from "./look"

/**
 * A well of blocks (a block's Then, Else or Cases, a Random's option, or the
 * top level: root): where blocks are dropped. Its label says what it holds
 * and how many; empty, it's one line saying what goes in it. name: what it's
 * called when it has no label (Else's is its switch). accepts: what it
 * takes, "actions" (any block but a Case) or "cases". header: what's at its
 * top, in it (a Random option's weight).
 */
export function BlockWell({
    owner,
    container,
    label,
    name = label,
    accepts = "actions",
    empty = "Drop actions here",
    blocks = [],
    renderChildren,
    root = false,
    header,
}) {
    const id = wellId(owner, container)
    const { target } = useDragState()
    const { setNodeRef } = useDroppable({
        id,
        data: { kind: "blocks", owner, container, accepts },
    })
    const here = target?.id === id
    const reason = here ? target.reason : null
    const over = here && !reason
    const isEmpty = blocks.length === 0

    if (isEmpty && !root && !header) {
        return (
            <>
                {label && <WellLabel label={label} count={0} />}
                <Box ref={setNodeRef} data-well={id}>
                    <EmptyZone
                        text={empty}
                        over={over}
                        overText={`Drop to add to ${name}`}
                        rejected={reason}
                    />
                </Box>
            </>
        )
    }

    return (
        <>
            {label && !header && (
                <WellLabel label={label} count={blocks.length} />
            )}
            <Box
                ref={setNodeRef}
                data-well={id}
                sx={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: 1,
                    ...(!root && {
                        bgcolor: PAGE,
                        borderRadius: "6px",
                        p: 1,
                        ...wellLook({
                            over: over && !isEmpty,
                            rejected: Boolean(reason) && !isEmpty,
                        }),
                    }),
                    // The top level: room for where a block will land
                    ...(root && { minHeight: 40 }),
                }}>
                {header}
                {renderChildren(blocks)}
                {isEmpty && !root && (
                    <EmptyZone
                        text={empty}
                        over={over}
                        overText={`Drop to add to ${name}`}
                        rejected={reason}
                    />
                )}
                {over && !isEmpty && target.line !== null && (
                    <InsertionLine top={target.line} inset={root ? 0 : 8} />
                )}
                {reason && !isEmpty && <RejectedReason reason={reason} />}
            </Box>
        </>
    )
}
