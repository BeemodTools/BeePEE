import { Box } from "@mui/material"
import { BlockCard } from "./card"
import { Word } from "./fields"
import { MONO, PAGE } from "./look"

/**
 * An older import's Random Selection block: one of its instances, at random
 * (a list of them, as BEE2's random has them)
 */
function RandomSelectionBlock({ block, card }) {
    const options = block.options ?? []
    return (
        <BlockCard {...card} fields={<Word>One of these, at random</Word>}>
            <Box
                sx={{
                    py: 1,
                    px: 1.5,
                    borderRadius: "6px",
                    bgcolor: PAGE,
                    fontFamily: MONO,
                    fontSize: 13,
                    lineHeight: "20px",
                }}>
                {options.map((option, i) => (
                    <Box key={i}>{option}</Box>
                ))}
            </Box>
        </BlockCard>
    )
}

export default RandomSelectionBlock
