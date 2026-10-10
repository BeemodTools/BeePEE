import { Box, TextField, Typography } from "@mui/material"

/**
 * A Show Error block: compiling stops, and BEE2 shows the message with the
 * item's voxel marked (BEE2's Error). The message is kept in the package's
 * info.txt, where BEE2 reads it.
 */
function ShowErrorBlock({ block, onUpdateProperty }) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Stop the Compile With an Error
            </Typography>
            <TextField
                fullWidth
                multiline
                minRows={2}
                size="small"
                label="Message"
                placeholder="This item can't go on the ceiling."
                value={block.message ?? ""}
                onChange={(e) => onUpdateProperty("message", e.target.value)}
            />
            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}>
                BEE2 shows this and marks the item, instead of compiling the
                map. Put it in an If, for when the item is set up wrong.
            </Typography>
        </Box>
    )
}

export default ShowErrorBlock
