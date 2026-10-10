import { BlockCard } from "./card"
import { TextInput, WIDE } from "./fields"

/**
 * A Show Error block: compiling stops, and BEE2 shows the message with the
 * item's voxel marked (BEE2's Error). The message is kept in the package's
 * info.txt, where BEE2 reads it.
 */
function ShowErrorBlock({ block, card, set, errors }) {
    return (
        <BlockCard
            {...card}
            fields={
                <TextInput
                    label="Message"
                    value={block.message}
                    onChange={(value) => set("message", value)}
                    placeholder="This item can't go on the ceiling."
                    error={errors.has("message")}
                    sx={WIDE}
                />
            }
        />
    )
}

export default ShowErrorBlock
