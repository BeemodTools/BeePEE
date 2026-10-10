import { Box, Typography, TextField } from "@mui/material"

function OffsetInstanceBlock({ block, onUpdateProperty }) {
    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Offset Instance Position
            </Typography>
            <Box
                sx={{
                    mt: 2,
                    display: "flex",
                    alignItems: "center",
                    gap: 2,
                    flexWrap: "wrap",
                }}>
                {/* X Input */}
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography
                        variant="body2"
                        sx={{ fontWeight: 500, minWidth: "12px" }}>
                        X
                    </Typography>
                    <TextField
                        size="small"
                        type="number"
                        placeholder="0"
                        value={(() => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            return parts[0] || "0"
                        })()}
                        onChange={(e) => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            const newOffset = `${e.target.value} ${parts[1] || "0"} ${parts[2] || "0"}`
                            onUpdateProperty("offset", newOffset)
                        }}
                        sx={{
                            width: 80,
                            "& .MuiOutlinedInput-root": {
                                height: 32,
                                minHeight: 32,
                                maxHeight: 32,
                            },
                            "& .MuiInputBase-input": {
                                textAlign: "center",
                                fontSize: "0.875rem",
                                padding: "6px 8px",
                            },
                        }}
                    />
                </Box>

                {/* Y Input */}
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography
                        variant="body2"
                        sx={{ fontWeight: 500, minWidth: "12px" }}>
                        Y
                    </Typography>
                    <TextField
                        size="small"
                        type="number"
                        placeholder="0"
                        value={(() => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            return parts[1] || "0"
                        })()}
                        onChange={(e) => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            const newOffset = `${parts[0] || "0"} ${e.target.value} ${parts[2] || "0"}`
                            onUpdateProperty("offset", newOffset)
                        }}
                        sx={{
                            width: 80,
                            "& .MuiOutlinedInput-root": {
                                height: 32,
                                minHeight: 32,
                                maxHeight: 32,
                            },
                            "& .MuiInputBase-input": {
                                textAlign: "center",
                                fontSize: "0.875rem",
                                padding: "6px 8px",
                            },
                        }}
                    />
                </Box>

                {/* Z Input */}
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography
                        variant="body2"
                        sx={{ fontWeight: 500, minWidth: "12px" }}>
                        Z
                    </Typography>
                    <TextField
                        size="small"
                        type="number"
                        placeholder="0"
                        value={(() => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            return parts[2] || "0"
                        })()}
                        onChange={(e) => {
                            const offset = block.offset || "0 0 0"
                            const parts = offset.split(" ")
                            const newOffset = `${parts[0] || "0"} ${parts[1] || "0"} ${e.target.value}`
                            onUpdateProperty("offset", newOffset)
                        }}
                        sx={{
                            width: 80,
                            "& .MuiOutlinedInput-root": {
                                height: 32,
                                minHeight: 32,
                                maxHeight: 32,
                            },
                            "& .MuiInputBase-input": {
                                textAlign: "center",
                                fontSize: "0.875rem",
                                padding: "6px 8px",
                            },
                        }}
                    />
                </Box>
            </Box>

            {/* Axis Descriptions */}
            <Box sx={{ mt: 1, display: "flex", gap: 2, flexWrap: "wrap" }}>
                <Typography variant="caption" color="text.secondary">
                    X: Forward/Back
                </Typography>
                <Typography variant="caption" color="text.secondary">
                    Y: Left/Right
                </Typography>
                <Typography variant="caption" color="text.secondary">
                    Z: Up/Down
                </Typography>
            </Box>
        </Box>
    )
}

export default OffsetInstanceBlock
