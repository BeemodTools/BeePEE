import { useState } from "react"
import { Box } from "@mui/material"
import { ExpandLess, ExpandMore, LockOutlined } from "@mui/icons-material"
import { AddButton, BlockCard } from "./card"
import { DIM, EMPTY, FAINT, MONO, PAGE, TEXT } from "./look"

/**
 * A raw block's text as it reads best: without the blank lines around it, or
 * the indent all its lines share
 */
export function rawVbspText(vdf = "") {
    const lines = vdf
        .replace(/\r\n?/g, "\n")
        .replace(/^\s*\n/, "")
        .trimEnd()
        .split("\n")
    const indents = lines
        .filter((line) => line.trim())
        .map((line) => line.match(/^[ \t]*/)[0])
    const common = indents.reduce((shared, indent) => {
        let i = 0
        while (i < shared.length && shared[i] === indent[i]) i++
        return shared.slice(0, i)
    }, indents[0] ?? "")
    return lines.map((line) => line.slice(common.length)).join("\n")
}

/** How many lines of a raw block show before "Show All" */
export const RAW_VBSP_LINES = 12

/** Raw VBSP's badge: it can be moved and deleted, not edited */
function ReadOnly() {
    return (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                height: 24,
                pl: 0.75,
                pr: 1,
                border: `1px solid ${EMPTY}`,
                borderRadius: "12px",
                fontSize: 12,
                color: DIM,
            }}>
            <LockOutlined sx={{ fontSize: 14 }} />
            Read-only
        </Box>
    )
}

// A condition from the VBSP config that BeePEE has no blocks for, shown as
// the file has it (it's written back as it was)
function RawVbspBlock({ block, card }) {
    const [expanded, setExpanded] = useState(false)
    const lines = rawVbspText(block.vdf).split("\n")
    const long = lines.length > RAW_VBSP_LINES + 2
    const shown = expanded || !long ? lines : lines.slice(0, RAW_VBSP_LINES)
    return (
        <BlockCard {...card} nameWidth={0} fields={<ReadOnly />}>
            <Box
                sx={{
                    m: 0,
                    py: 1,
                    px: 1.5,
                    borderRadius: "6px",
                    bgcolor: PAGE,
                    color: TEXT,
                    fontFamily: MONO,
                    fontSize: 13,
                    lineHeight: "20px",
                    tabSize: 4,
                    whiteSpace: "pre",
                    overflowX: "auto",
                }}>
                {shown.map((line, i) => (
                    <Box
                        key={i}
                        sx={{
                            // The last line shown fades into the rest
                            opacity:
                                !expanded && long && i === shown.length - 1
                                    ? 0.35
                                    : 1,
                            minHeight: 20,
                        }}>
                        {line}
                    </Box>
                ))}
            </Box>
            {long && (
                <AddButton
                    startIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                    onClick={() => setExpanded(!expanded)}>
                    {expanded ? "Show Less" : "Show All"}
                    {!expanded && (
                        <Box
                            component="span"
                            sx={{ ml: 0.5, color: FAINT, fontWeight: 400 }}>
                            {lines.length} lines
                        </Box>
                    )}
                </AddButton>
            )}
        </BlockCard>
    )
}

export default RawVbspBlock
