import { Box, Typography, List, ListItem, ListItemText } from "@mui/material"

/**
 * An older import's Random Selection block: one of its instances, at random
 * (a list of them, as BEE2's random has them)
 */
function RandomSelectionBlock({ block }) {
    return (
        <Box>
            <Typography variant="body2" sx={{ mb: 1, color: "#888" }}>
                Randomly selects one of the following:
            </Typography>
            <List dense sx={{ pl: 2 }}>
                {block.options &&
                    block.options.map((option, index) => (
                        <ListItem key={index} sx={{ py: 0.5 }}>
                            <ListItemText
                                primary={`${index + 1}. ${option}`}
                                primaryTypographyProps={{
                                    sx: {
                                        fontSize: "0.85rem",
                                        fontFamily: "monospace",
                                    },
                                }}
                            />
                        </ListItem>
                    ))}
            </List>
        </Box>
    )
}

export default RandomSelectionBlock
