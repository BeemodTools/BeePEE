import { BlockCard } from "./card"
import { InstanceField } from "./fields"

/** An Add Global Instance block: the instance added once, for the whole map */
function AddGlobalInstanceBlock({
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
                    value={block.instanceName}
                    onChange={(value) => set("instanceName", value)}
                    instances={availableInstances}
                    editingNames={editingNames}
                    error={errors.has("instanceName")}
                />
            }
        />
    )
}

export default AddGlobalInstanceBlock
