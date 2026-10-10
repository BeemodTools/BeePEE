import { BlockCard } from "./card"
import { InstanceField } from "./fields"

/** An Add Overlay block: the instance added on top of the item's */
function AddOverlayBlock({
    block,
    card,
    set,
    errors,
    availableInstances,
    editingNames,
}) {
    return (
        <BlockCard
            {...card}
            fields={
                <InstanceField
                    value={block.overlayName}
                    onChange={(value) => set("overlayName", value)}
                    instances={availableInstances}
                    editingNames={editingNames}
                    error={errors.has("overlayName")}
                />
            }
        />
    )
}

export default AddOverlayBlock
