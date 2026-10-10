import { useState } from "react"
import { Box, Typography, TextField } from "@mui/material"

function DebugBlock({ block, onUpdateProperty, availableVariables }) {
    const [message, setMessage] = useState(block.message || "")

    const handleMessageChange = (newMessage) => {
        setMessage(newMessage)
        onUpdateProperty("message", newMessage)
    }

    // Function to replace variables in the message
    const replaceVariables = (text) => {
        if (!text) return text

        // Find all variable references like $variable_name
        return text.replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)/g, (match, varName) => {
            const variable = availableVariables.find(
                (v) => v.fixupName === `$${varName}` || v.name === varName,
            )
            if (variable) {
                return `<span style="color: #4CAF50; font-weight: bold;">${match}</span>`
            }
            return `<span style="color: #f44336; font-weight: bold;">${match}</span>`
        })
    }

    const processedMessage = replaceVariables(message)

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Debug Output
            </Typography>

            <TextField
                fullWidth
                multiline
                rows={1}
                placeholder="Enter debug message... Use $variable_name to reference variables"
                value={message}
                onChange={(e) => handleMessageChange(e.target.value)}
                sx={{ mb: 2 }}
            />

            {message && (
                <Box sx={{ mt: 2 }}>
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        gutterBottom>
                        Preview:
                    </Typography>
                    <Box
                        sx={{
                            p: 1,
                            backgroundColor: "#1a1a1a",
                            borderRadius: 1,
                            border: "1px solid #333",
                        }}
                        dangerouslySetInnerHTML={{ __html: processedMessage }}
                    />
                </Box>
            )}

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 1 }}>
                Available variables:{" "}
                {availableVariables.map((v) => v.fixupName).join(", ")}
            </Typography>
        </Box>
    )
}

export default DebugBlock
