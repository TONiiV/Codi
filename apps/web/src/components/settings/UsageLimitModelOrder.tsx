import type { ModelSelection } from "@t3tools/contracts";
import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { useGT } from "gt-react";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "./settingsLayout";

export function UsageLimitModelOrder({
  order,
  onChange,
  selection,
  picker,
}: {
  readonly order: readonly ModelSelection[];
  readonly onChange: (order: readonly ModelSelection[]) => void;
  readonly selection: ModelSelection | null;
  readonly picker: Pick<
    ComponentProps<typeof ProviderModelPicker>,
    "environmentId" | "instanceEntries" | "modelOptionsByInstance" | "getModelDisabledReason"
  >;
}) {
  const gt = useGT();
  return (
    <div className="flex min-w-0 flex-col items-end gap-2">
      {order.map((pick, index) => {
        const entry = picker.instanceEntries.find((item) => item.instanceId === pick.instanceId);
        const move = (to: number) => onChange(order.toSpliced(index, 1).toSpliced(to, 0, pick));
        return (
          <div
            key={JSON.stringify([pick.instanceId, pick.model])}
            className="flex min-w-0 items-center gap-1"
          >
            <span className="min-w-0 break-words text-sm">
              {index + 1}. {entry?.displayName ?? pick.instanceId} · {pick.model}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={gt("Move {name} up", { name: pick.model })}
              disabled={index === 0}
              onClick={() => move(index - 1)}
            >
              <ArrowUpIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={gt("Move {name} down", { name: pick.model })}
              disabled={index === order.length - 1}
              onClick={() => move(index + 1)}
            >
              <ArrowDownIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={gt("Remove {name}", { name: pick.model })}
              onClick={() => onChange(order.toSpliced(index, 1))}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
      {selection && (
        <ProviderModelPicker
          {...picker}
          activeInstanceId={selection.instanceId}
          model={selection.model}
          lockedProvider={null}
          triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
          triggerLabel={gt("Add model")}
          getModelDisabledReason={(id, model) =>
            order.some((pick) => pick.instanceId === id && pick.model === model)
              ? gt("Already in relay order")
              : (picker.getModelDisabledReason?.(id, model) ?? null)
          }
          onInstanceModelChange={(instanceId, model) => onChange([...order, { instanceId, model }])}
        />
      )}
    </div>
  );
}
