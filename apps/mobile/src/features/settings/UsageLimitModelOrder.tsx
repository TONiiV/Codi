import { useGT } from "gt-react-native";
import type { EnvironmentId, ModelSelection } from "@t3tools/contracts";
import { View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { ControlPill } from "../../components/ui/ControlPill";
import { Menu } from "../../components/ui/Menu";
import { buildModelOptions, groupByProvider } from "../../lib/modelOptions";
import { useEnvironmentServerConfig } from "../../state/entities";
import { SettingsSection } from "./components/SettingsSection";

export function UsageLimitModelOrder(props: {
  readonly environmentId: EnvironmentId | null;
  readonly order: readonly ModelSelection[];
  readonly disabled: boolean;
  readonly onChange: (order: readonly ModelSelection[]) => void;
}) {
  const gt = useGT();
  const config = useEnvironmentServerConfig(props.environmentId);
  const options = buildModelOptions(config, null, undefined, null).filter(
    (option) => !option.isUnavailable,
  );
  const available = options.filter(
    ({ selection }) =>
      !props.order.some(
        (pick) => pick.instanceId === selection.instanceId && pick.model === selection.model,
      ),
  );
  return (
    <SettingsSection
      title={gt("Model relay order")}
      footer={
        config
          ? gt(
              "When a model runs out of usage, continue the current thread with the first available model in this list. An empty list turns relay off.",
            )
          : gt("Choose one environment to edit its relay order.")
      }
    >
      {config && (
        <View className="gap-2 p-4">
          {props.order.map((pick, index) => {
            const option = options.find(
              (entry) =>
                entry.selection.instanceId === pick.instanceId &&
                entry.selection.model === pick.model,
            );
            const move = (offset: number) => {
              const next = [...props.order];
              next.splice(index, 1);
              next.splice(index + offset, 0, pick);
              props.onChange(next);
            };
            return (
              <View
                key={JSON.stringify([pick.instanceId, pick.model])}
                className="flex-row items-center gap-1"
              >
                <Text className="flex-1 text-foreground">
                  {index + 1}. {option?.providerLabel ?? pick.instanceId} ·{" "}
                  {option?.label ?? pick.model}
                </Text>
                <ControlPill
                  icon="arrow.up"
                  accessibilityLabel={gt("Move {name} up", { name: pick.model })}
                  disabled={props.disabled || index === 0}
                  onPress={() => move(-1)}
                />
                <ControlPill
                  icon="arrow.down"
                  accessibilityLabel={gt("Move {name} down", { name: pick.model })}
                  disabled={props.disabled || index === props.order.length - 1}
                  onPress={() => move(1)}
                />
                <ControlPill
                  icon="xmark"
                  accessibilityLabel={gt("Remove {name}", { name: pick.model })}
                  disabled={props.disabled}
                  onPress={() => props.onChange(props.order.filter((_, i) => i !== index))}
                />
              </View>
            );
          })}
          {!props.disabled && available.length > 0 && (
            <Menu
              accessibilityRole="button"
              accessibilityLabel={gt("Add model")}
              actions={groupByProvider(available).map((group) => ({
                title: group.providerLabel,
                subactions: group.models.map((model) => ({ id: model.key, title: model.label })),
              }))}
              onPressAction={({ nativeEvent }) => {
                const option = available.find((entry) => entry.key === nativeEvent.event);
                if (option) props.onChange([...props.order, option.selection]);
              }}
            >
              <Text className="py-2 text-foreground">{gt("Add model")}</Text>
            </Menu>
          )}
        </View>
      )}
    </SettingsSection>
  );
}
