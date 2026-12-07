import { Alert, IconButton, Snackbar, Tooltip } from "@mui/material"
import { Close } from "@mui/icons-material"

/**
 * A short message at the top of the main window, which goes away by itself
 * @param {"success"|"warning"|"error"} severity - Its icon
 * @param {React.ReactNode} actions - Its buttons, before the close button
 */
function Toast({
    open,
    severity = "success",
    duration,
    onClose,
    actions,
    children,
}) {
    return (
        <Snackbar
            open={open}
            autoHideDuration={duration}
            onClose={(e, reason) => {
                if (reason !== "clickaway") onClose()
            }}
            anchorOrigin={{ vertical: "top", horizontal: "center" }}
            // As wide as its text: centered, it'd wrap at half the window
            sx={{
                width: { sm: "max-content" },
                maxWidth: { sm: "min(640px, calc(100vw - 48px))" },
            }}>
            <Alert
                severity={severity}
                action={
                    <>
                        {actions}
                        <Tooltip title="Close">
                            <IconButton
                                size="small"
                                color="inherit"
                                aria-label="Close"
                                onClick={onClose}>
                                <Close fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </>
                }
                sx={{
                    alignItems: "center",
                    py: 0.5,
                    bgcolor: "background.paper",
                    color: "text.primary",
                    boxShadow: 8,
                    "& .MuiAlert-message": { py: 1 },
                    "& .MuiAlert-action": {
                        alignItems: "center",
                        gap: 0.5,
                        pt: 0,
                        mr: -0.5,
                    },
                }}>
                {children}
            </Alert>
        </Snackbar>
    )
}

export default Toast
