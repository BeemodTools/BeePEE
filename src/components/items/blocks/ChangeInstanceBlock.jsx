import { BlockCard } from "./card"
import { InstanceField } from "./fields"

/** A Change Instance block: the instance the item's is swapped for */
function ChangeInstanceBlock({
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

export default ChangeInstanceBlock
