import { useState } from "react"
import { Box, Typography, Button } from "@mui/material"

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

/** How many lines of a raw block show before "Show all" */
export const RAW_VBSP_LINES = 12

// A condition from the VBSP config that BeePEE has no blocks for, shown as
// the file has it (it's written back as it was)
function RawVbspBlock({ block }) {
    const [expanded, setExpanded] = useState(false)
    const lines = rawVbspText(block.vdf).split("\n")
    const long = lines.length > RAW_VBSP_LINES + 2
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Raw VBSP{block.key ? ` (${block.key})` : ""}
            </Typography>
            <Box
                component="pre"
                sx={{
                    m: 0,
                    mt: 1,
                    p: 1.5,
                    borderRadius: 1,
                    backgroundColor: "#1e1f22",
                    color: "#d4d4d4",
                    fontFamily: "monospace",
                    fontSize: "0.8rem",
                    lineHeight: 1.5,
                    tabSize: 4,
                    whiteSpace: "pre",
                    overflowX: "auto",
                }}>
                {(expanded || !long
                    ? lines
                    : lines.slice(0, RAW_VBSP_LINES)
                ).join("\n")}
            </Box>
            {long && (
                <Button
                    size="small"
                    sx={{ mt: 1 }}
                    onClick={() => setExpanded(!expanded)}>
                    {expanded ? "Show less" : `Show all ${lines.length} lines`}
                </Button>
            )}
        </Box>
    )
}

export default RawVbspBlock
