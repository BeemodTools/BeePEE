import { BlockCard } from "./card"
import { MessageField, fixupOptions } from "./fields"

/** A Debug Output block: a message for the compile log, with fixups in it */
function DebugBlock({ block, card, set, availableVariables, formData }) {
    return (
        <BlockCard
            {...card}
            fields={
                <MessageField
                    value={block.message}
                    onChange={(value) => set("message", value)}
                    fixups={fixupOptions(availableVariables, formData)}
                    placeholder="Speed is $speed"
                />
            }
        />
    )
}

export default DebugBlock
